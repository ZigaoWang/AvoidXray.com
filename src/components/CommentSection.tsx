'use client'

import { useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useToast } from './ui/Toast'
import ItemActions from './ItemActions'
import ConfirmDialog from './ui/ConfirmDialog'
import { apiErrorMessage } from '@/lib/apiError'
import Button from '@/components/ui/Button'
import { fieldClass, FieldCounter, FieldError } from '@/components/ui/Field'
import { focusRing } from '@/components/ui/focus'
import { VALIDATION_LIMITS } from '@/lib/validation'
import { textLinkClass } from './ui/TextLink'
import { formatDate } from '@/lib/formatDate'
import { loginHref } from '@/lib/loginHref'
import { usePathname } from 'next/navigation'
import type { CommentPage } from '@/lib/comments'
import Avatar from '@/components/ui/Avatar'
import { ThreadSkeleton } from '@/components/ui/Skeleton'
import SectionError from '@/components/ui/SectionError'
import { eyebrowClass } from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import Spinner from '@/components/ui/Spinner'
import { plural } from '@/lib/plural'

interface Comment {
  id: string
  content: string
  createdAt: string
  user: { username: string; name: string | null; avatar: string | null }
}

export default function CommentSection({
  photoId,
  isPhotoOwner = false,
  initial,
}: {
  photoId: string
  isPhotoOwner?: boolean
  /**
   * The first page, rendered by the server with the photo. It used to be
   * fetched after hydration, so every photo page showed "Loading comments"
   * and then shifted as they arrived, and the comments were not in its HTML.
   */
  initial?: CommentPage
}) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const [comments, setComments] = useState<Comment[]>(initial?.comments ?? [])
  const [content, setContent] = useState('')
  const [contentError, setContentError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  /** The comment awaiting delete confirmation, if any. */
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(initial ? 'ready' : 'loading')
  /** Bumped by Try again, to run the fetch once more. */
  const [attempt, setAttempt] = useState(0)
  // Where the next page resumes from, and null once the thread has run out.
  const [cursor, setCursor] = useState<string | null>(initial?.nextCursor ?? null)
  const [loadingMore, setLoadingMore] = useState(false)
  // The photo's whole comment count, which the heading names. It is no longer
  // the length of the list on screen now that the list arrives a page at a
  // time, so the server sends it with the first page and this tracks the
  // reader's own posts and deletions against it.
  const [total, setTotal] = useState(initial?.total ?? 0)
  // Appending to the bottom of a list is silent to anyone not looking at it.
  const [announcement, setAnnouncement] = useState('')
  /**
   * Whether paging has reached the oldest comment.
   *
   * Set only by a press of Load more, because it is that press this answers:
   * the button unmounts with the last page, and the reader who pressed it was
   * standing on it, so focus fell to the document body with nothing between
   * them and the top of the page but a tab through the whole thread. The line
   * that replaces the button takes the focus instead.
   */
  const [atEnd, setAtEnd] = useState(false)
  const endRef = useRef<HTMLParagraphElement>(null)
  // The comment a notification linked to, marked so it can be found among the
  // others. When it is older than the first page, the thread is shown instead.
  const [linkedId, setLinkedId] = useState<string | null>(null)
  useEffect(() => {
    const match = window.location.hash.match(/^#comment-(.+)$/)
    if (!match) return
    const target = document.getElementById(`comment-${match[1]}`)
    if (target) {
      target.scrollIntoView({ block: 'center' })
      setLinkedId(match[1])
    } else {
      document.getElementById('comments')?.scrollIntoView()
    }
  }, [])
  // Which photo the list on screen belongs to, readable after an await.
  // Moving from one photo page to the next updates this component in place
  // rather than remounting it, so `photoId` can change under a request that is
  // already in flight and the closure that started it still holds the old one.
  const thread = useRef(photoId)
  const { toast } = useToast()

  // The response was piped straight into setComments with no check at all, so
  // a 500 or a rate limit put `{ error: '…' }` into a variable the render
  // then calls .map on — taking the whole photo page down with it. It also
  // could not tell "no comments" from "the list never arrived", and showed the
  // empty state for both.
  // The page the server sent is used as it stands, and replaces the list when
  // the reader moves to the next photo, whose page arrives with it.
  const initialRef = useRef(initial)
  useEffect(() => {
    let canceled = false
    const first = initialRef.current
    const fresh = thread.current !== photoId
    thread.current = photoId
    // A retry always fetches, even on the photo the server sent a page for.
    if (first && !fresh && attempt === 0) return
    setStatus('loading')
    // All four belong to the thread being left behind: a cursor held over
    // from it would page this photo from the wrong place, a count held over
    // would be this photo's heading stating another photo's total, the
    // announcement would describe a list that is no longer on screen, and the
    // end of that thread is not the end of this one.
    setCursor(null)
    setTotal(0)
    setAnnouncement('')
    setAtEnd(false)

    fetch(`/api/comments/${photoId}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error())))
      .then(data => {
        if (canceled) return
        if (!Array.isArray(data?.comments)) throw new Error()
        setComments(data.comments)
        setCursor(data.nextCursor ?? null)
        setTotal(typeof data.total === 'number' ? data.total : data.comments.length)
        setStatus('ready')
      })
      .catch(() => { if (!canceled) setStatus('failed') })

    return () => { canceled = true }
  }, [photoId, attempt])

  // Older comments are asked for from the timestamp of the oldest one on
  // screen rather than by offset, so a comment posted while someone is reading
  // cannot push a row across the page boundary and have it arrive twice.
  const loadMore = async () => {
    if (!cursor || loadingMore) return
    const requested = photoId
    setLoadingMore(true)
    try {
      const res = await fetch(`/api/comments/${requested}?before=${encodeURIComponent(cursor)}`)
      if (!res.ok) throw new Error()
      const data = await res.json()
      // The same guard the first page has, for the same reason: a reader can
      // reach the next photo while this page is in flight. Appending it then
      // would file one photo's comments under another, and the cursor that
      // came with it would page the new thread from a position inside the old.
      if (thread.current !== requested) return
      if (!Array.isArray(data.comments)) throw new Error()
      const added: Comment[] = data.comments
      setComments(prev => [...prev, ...added])
      setCursor(data.nextCursor ?? null)
      if (!data.nextCursor) setAtEnd(true)
      // Carries the running position as well as the page size, for two
      // reasons: it tells a reader who cannot see the list grow where they now
      // are, and it makes each announcement different from the last, which a
      // live region needs in order to speak again.
      setAnnouncement(
        `${plural(added.length, 'more comment', 'more comments')} loaded, ` +
          `${comments.length + added.length} of ${total} shown`
      )
    } catch {
      // The button stays, so this is a retry rather than a dead end — but only
      // for the reader still on that thread. A failure belonging to a photo
      // left behind is not news on the one now showing.
      if (thread.current === requested) toast('Could not load more comments', 'error')
    } finally {
      setLoadingMore(false)
    }
  }

  // Only when the button taking itself away is what dropped focus: a reader
  // who moved on while the page was loading stays where they went.
  useEffect(() => {
    if (!atEnd) return
    const active = document.activeElement
    if (active && active !== document.body) return
    endRef.current?.focus()
  }, [atEnd])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    // Post stays enabled and an empty comment is refused here, with the reason
    // beside the field, rather than a disabled button nobody can explain.
    if (!content.trim()) {
      setContentError('Write a comment first.')
      document.getElementById(`comment-${photoId}`)?.focus()
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId, content })
      })

      if (res.ok) {
        const comment = await res.json()
        setComments(prev => [comment, ...prev])
        setTotal(prev => prev + 1)
        setContent('')
        toast('Comment added', 'success')
      } else {
        toast(await apiErrorMessage(res, 'Could not post that comment'), 'error')
      }
    } catch {
      // Left unhandled this rejected with loading still true, so the Post
      // button stayed disabled and the typed comment could not be sent again.
      toast('Could not reach the server. Your comment is still here.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/comments?id=${id}`, { method: 'DELETE' })
      if (res.ok) {
        setComments(prev => prev.filter(c => c.id !== id))
        setTotal(prev => Math.max(0, prev - 1))
        toast('Comment deleted', 'success')
      } else {
        // Silent failure left the comment on screen as though it had gone.
        toast(await apiErrorMessage(res, 'Could not delete that comment'), 'error')
      }
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setDeletingId(null)
    }
  }

  const currentUserId = (session?.user as { username?: string })?.username

  return (
    // The anchor a comment notification links to, so it opens on the thread
    // rather than at the top of the photo.
    <div id="comments" className="space-y-4 scroll-mt-24">
      {/* h2. On a photo page this sat under the h1 as an h3, and directly
          above "More like this" which is an h2, so the order went 1, 3, 2. */}
      <h2 className={eyebrowClass}>
        {/* No count until there is one to give. It read "Comments (0)" while
            the list was still on its way, which is a statement about the
            photo, and it was wrong. */}
        Comments{status === 'ready' && ` (${total})`}
      </h2>

      {session ? (
        <form onSubmit={handleSubmit} noValidate>
          <div className="flex gap-2">
            <label htmlFor={`comment-${photoId}`} className="sr-only">Add a comment</label>
            <input
              id={`comment-${photoId}`}
              type="text"
              value={content}
              onChange={e => { setContent(e.target.value); setContentError(null) }}
              // The server refuses anything longer, and did so only after the
              // comment had been written and sent.
              maxLength={VALIDATION_LIMITS.MAX_COMMENT_LENGTH}
              placeholder="Add a comment…"
              autoCapitalize="sentences"
              enterKeyHint="send"
              // The shared field style. This input had its own border color and
              // padding, so the one place on a photo page you type sat a shade
              // off every other control on the site.
              className={`${fieldClass} flex-1`}
              aria-invalid={contentError ? true : undefined}
              aria-describedby={contentError ? `comment-${photoId}-error` : undefined}
            />
            <Button type="submit" disabled={loading} size="md">
              {loading ? 'Posting…' : 'Post'}
            </Button>
          </div>
          {contentError && <FieldError id={`comment-${photoId}-error`}>{contentError}</FieldError>}
          <FieldCounter length={content.length} max={VALIDATION_LIMITS.MAX_COMMENT_LENGTH} />
        </form>
      ) : (
        // Signed out, the form simply was not rendered and nothing explained
        // why, so the section read as though comments were closed.
        <p className="text-sm text-neutral-500">
          <Link href={loginHref(pathname)} className={textLinkClass}>
            Sign in
          </Link>{' '}
          to leave a comment.
        </p>
      )}

      <div className="space-y-3">
        {status === 'loading' && <ThreadSkeleton label="Loading comments" />}
        {status === 'failed' && (
          <SectionError className="py-4" message="Could not load comments." onRetry={() => setAttempt(n => n + 1)} />
        )}
        {comments.map(comment => (
          <div
            key={comment.id}
            id={`comment-${comment.id}`}
            className={`flex gap-3 animate-fade-in scroll-mt-24 ${linkedId === comment.id ? '-mx-3 bg-neutral-900 px-3 py-2 border-l-2 border-brand' : ''}`}
          >
            <Link href={`/${comment.user.username}`} className="hover:opacity-80 transition-opacity flex-shrink-0">
              <Avatar src={comment.user.avatar} name={comment.user.name || comment.user.username} size={36} alt={`${comment.user.name || comment.user.username} avatar`} />
            </Link>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Link href={`/${comment.user.username}`} className="text-sm font-medium text-white hover:underline">
                  {comment.user.name || comment.user.username}
                </Link>
                <span className="text-xs text-neutral-500">
                  {formatDate(comment.createdAt)}
                </span>
                {/* Your own comment offers Delete; someone else's offers
                    Report. Only one of the two is ever useful, so only one is
                    ever shown, and both sit in the same place either way. */}
                <span className="ml-auto -mr-2">
                  {currentUserId === comment.user.username ? (
                    <ItemActions
                      label="Your comment"
                      copyLink={`/photos/${photoId}#comment-${comment.id}`}
                      items={[
                        {
                          label: 'Delete',
                          destructive: true,
                          startsGroup: true,
                          // Asks first, the way deleting a photo, an album or
                          // a community note does. Firing straight from the
                          // menu meant one stray tap took the comment with no
                          // way back.
                          onSelect: () => setDeletingId(comment.id),
                        },
                      ]}
                    />
                  ) : (
                    <ItemActions
                      label="Comment actions"
                      copyLink={`/photos/${photoId}#comment-${comment.id}`}
                      report={{ targetType: 'comment', targetId: comment.id }}
                      // Someone else's comment under your own photo is yours
                      // to remove as well as to report.
                      items={isPhotoOwner ? [{
                        label: 'Delete',
                        destructive: true,
                        startsGroup: true,
                        onSelect: () => setDeletingId(comment.id),
                      }] : []}
                    />
                  )}
                </span>
              </div>
              <p className="text-sm text-neutral-300 mt-1 [overflow-wrap:anywhere]">{comment.content}</p>
            </div>
          </div>
        ))}
        {status === 'ready' && comments.length === 0 && (
          <EmptyState size="compact" message="No comments yet" />
        )}
        {/* A real button rather than the grid's scroll sentinel: this list
            sits at the bottom of the photo page above "More like this", and a
            section that keeps growing as you scroll past it puts the rest of
            the page out of reach. */}
        {cursor ? (
          <div className="pt-2 text-center">
            <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? <><Spinner size="sm" />Loading…</> : 'Load more comments'}
            </Button>
          </div>
        ) : atEnd ? (
          /* What stands in the button's place once the last page has landed,
             so the press that loaded it has somewhere to leave focus and the
             button's disappearance is accounted for on screen too. */
          <p ref={endRef} tabIndex={-1} className={`pt-2 text-center text-xs text-neutral-500 ${focusRing}`}>
            No more comments
          </p>
        ) : null}
        {/* Rendered even when empty, so the live region exists before it has
            anything to say — one added afterwards is not announced. */}
        <p aria-live="polite" className="sr-only">{announcement}</p>
      </div>

      <ConfirmDialog
        open={deletingId !== null}
        title="Delete this comment?"
        confirmLabel="Delete comment"
        busyLabel="Deleting…"
        onConfirm={() => (deletingId ? handleDelete(deletingId) : undefined)}
        onClose={() => setDeletingId(null)}
      >
        The comment is removed for everyone. This cannot be undone.
      </ConfirmDialog>
    </div>
  )
}
