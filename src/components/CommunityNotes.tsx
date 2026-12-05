'use client'

import { useState, useEffect, useMemo, useRef, useId } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useToast } from './ui/Toast'
import { linkify } from '@/lib/linkify'
import ItemActions from './ItemActions'
import ConfirmDialog from './ui/ConfirmDialog'
import Modal, { ModalFooter } from './ui/Modal'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldHint, FieldTextarea } from '@/components/ui/Field'
import Button, { ButtonLink } from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import { plural } from '@/lib/plural'
import { formatDate, formatDateTime } from '@/lib/formatDate'
import { apiErrorMessage } from '@/lib/apiError'
import { ThreadSkeleton } from './ui/Skeleton'
import SectionError from './ui/SectionError'
import EmptyState from './ui/EmptyState'
import type { NoteList } from '@/lib/communityNotes'
import { sectionHeadingClass } from '@/components/ui/PageHeader'
import SegmentedButtons from '@/components/ui/SegmentedButtons'
import { focusRing } from '@/components/ui/focus'
import { loginHrefHere } from '@/lib/loginHref'
import Avatar from '@/components/ui/Avatar'

type TargetType = 'camera' | 'filmstock'

interface Note {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  edited: boolean
  user: { username: string; name: string | null; avatar: string | null }
  isAuthor: boolean
  helpfulCount: number
  votedHelpful: boolean
}

interface ListResponse {
  notes: Note[]
  canPost: boolean
  hasShotWith: boolean
  authenticated: boolean
}

interface Props {
  targetType: TargetType
  targetId: string
  targetLabel: string
  /**
   * The list, rendered by the server with the page. It used to be fetched
   * after hydration, so every film and camera page drew a placeholder and
   * then shifted, and the notes were not in its HTML.
   */
  initial?: NoteList
}

/** The bounds /api/community-notes enforces. */
const MIN_LEN = 3
const MAX_LEN = 2000
const TOO_SHORT = `Write at least ${MIN_LEN} characters`
type Sort = 'helpful' | 'newest'

export default function CommunityNotes({ targetType, targetId, targetLabel, initial }: Props) {
  const { data: session, status: authStatus } = useSession()
  const router = useRouter()
  const { toast } = useToast()
  const [notes, setNotes] = useState<Note[] | null>(initial?.notes ?? null)
  /** The note awaiting delete confirmation, if any. */
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [canPost, setCanPost] = useState(initial?.canPost ?? false)
  const [hasShotWith, setHasShotWith] = useState(initial?.hasShotWith ?? false)
  const [loaded, setLoaded] = useState(Boolean(initial))
  // A failed load used to read as an empty section, and as "Shoot it first"
  // to someone who already had.
  const [failed, setFailed] = useState(false)
  /** Bumped by Try again, to run the fetch once more. */
  const [attempt, setAttempt] = useState(0)
  const [showComposer, setShowComposer] = useState(false)
  const [content, setContent] = useState('')
  const [posting, setPosting] = useState(false)
  /** Said under the box on Post, rather than a Post button that will not press. */
  const [composerError, setComposerError] = useState<string | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('helpful')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [voting, setVoting] = useState<Set<string>>(new Set())
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const composerId = useId()
  const editId = useId()

  // Fetched only when the server did not send the list.
  const hasInitial = Boolean(initial)
  useEffect(() => {
    if (hasInitial) return
    let canceled = false
    fetch(`/api/community-notes?targetType=${targetType}&targetId=${targetId}`, { cache: 'no-store' })
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((data: ListResponse) => {
        if (canceled) return
        setNotes(data.notes ?? [])
        setCanPost(!!data.canPost)
        setHasShotWith(!!data.hasShotWith)
        setLoaded(true)
      })
      .catch(() => {
        if (!canceled) {
          setNotes([])
          setFailed(true)
          setLoaded(true)
        }
      })
    return () => { canceled = true }
  }, [targetType, targetId, hasInitial, attempt])

  const sorted = useMemo(() => {
    if (!notes) return []
    const arr = [...notes]
    if (sort === 'helpful') {
      arr.sort((a, b) => (b.helpfulCount - a.helpfulCount) || (new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()))
    } else {
      arr.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    }
    return arr
  }, [notes, sort])

  const topNote = useMemo(() => {
    if (!notes || notes.length === 0) return null
    const withVotes = notes.filter(n => n.helpfulCount >= 3)
    if (withVotes.length === 0) return null
    return withVotes.reduce((a, b) => (a.helpfulCount >= b.helpfulCount ? a : b))
  }, [notes])

  const targetKind = targetType === 'camera' ? 'camera' : 'film'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (posting) return
    if (content.trim().length < MIN_LEN) {
      setComposerError(TOO_SHORT)
      composerRef.current?.focus()
      return
    }
    setComposerError(null)
    setPosting(true)
    try {
      const res = await fetch('/api/community-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, content: content.trim() }),
      })
      if (res.ok) {
        const created = await res.json() as Note
        setNotes(prev => [created, ...(prev ?? [])])
        setContent('')
        setShowComposer(false)
        toast('Note posted', 'success')
      } else {
        // In the dialog, where the note is, rather than in a toast behind it.
        setComposerError(await apiErrorMessage(res, 'Could not post that note'))
      }
    } catch {
      // `posting` guards re-entry, so without this a dropped request left the
      // composer permanently unable to submit what it was still holding.
      setComposerError('Could not reach the server. Your note is still here.')
    } finally {
      setPosting(false)
    }
  }

  const startEdit = (n: Note) => {
    setEditingId(n.id)
    setEditContent(n.content)
    setEditError(null)
  }

  const saveEdit = async (id: string) => {
    const trimmed = editContent.trim()
    if (savingEdit) return
    if (trimmed.length < MIN_LEN) {
      setEditError(TOO_SHORT)
      return
    }
    setEditError(null)
    setSavingEdit(true)
    try {
      const res = await fetch(`/api/community-notes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmed }),
      })
      if (res.ok) {
        const updated = await res.json() as Note
        setNotes(prev => (prev ?? []).map(n => n.id === id ? updated : n))
        setEditingId(null)
        toast('Note updated', 'success')
      } else {
        setEditError(await apiErrorMessage(res, 'Could not update that note'))
      }
    } catch {
      setEditError('Could not reach the server. Your edit is still here.')
    } finally {
      setSavingEdit(false)
    }
  }

  const del = async (id: string) => {
    try {
      const res = await fetch(`/api/community-notes/${id}`, { method: 'DELETE' })
      if (res.ok) {
        setNotes(prev => (prev ?? []).filter(n => n.id !== id))
        toast('Note deleted', 'success')
      } else {
        toast(await apiErrorMessage(res, 'Could not delete that note'), 'error')
      }
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setDeletingId(null)
    }
  }

  const toggleVote = async (n: Note) => {
    if (!session) {
      router.push(loginHrefHere())
      return
    }
    if (n.isAuthor) return
    if (voting.has(n.id)) return

    setVoting(prev => new Set(prev).add(n.id))
    setNotes(prev => (prev ?? []).map(x => x.id === n.id
      ? { ...x, votedHelpful: !x.votedHelpful, helpfulCount: x.helpfulCount + (x.votedHelpful ? -1 : 1) }
      : x))
    // The optimistic flip above is undone on a throw as well as on a refusal,
    // or a dropped request leaves the note showing a vote nobody recorded.
    // Undo runs against the already-flipped note, so repeating the same
    // expression is the revert — negating the sign instead moved the count one
    // further the wrong way.
    const undo = () =>
      setNotes(prev => (prev ?? []).map(x => x.id === n.id
        ? { ...x, votedHelpful: !x.votedHelpful, helpfulCount: x.helpfulCount + (x.votedHelpful ? -1 : 1) }
        : x))
    try {
      const res = await fetch(`/api/community-notes/${n.id}/vote`, { method: 'POST' })
      if (res.ok) {
        const data = await res.json() as { votedHelpful: boolean; helpfulCount: number }
        setNotes(prev => (prev ?? []).map(x => x.id === n.id
          ? { ...x, votedHelpful: data.votedHelpful, helpfulCount: data.helpfulCount }
          : x))
      } else {
        undo()
        toast(await apiErrorMessage(res, 'Could not record that vote'), 'error')
      }
    } catch {
      undo()
      toast('Could not reach the server', 'error')
    }
    setVoting(prev => {
      const next = new Set(prev)
      next.delete(n.id)
      return next
    })
  }

  const openComposer = () => {
    if (authStatus !== 'authenticated') {
      router.push(loginHrefHere())
      return
    }
    if (!canPost) {
      toast(`Upload a photo shot with this ${targetKind} before posting a note`, 'info')
      return
    }
    setShowComposer(true)
  }

  const count = notes?.length ?? 0

  // Post-note CTA. One label for three states: post it, sign in first, or go
  // shoot the thing first. The label says it all, so there is no tooltip.
  let ctaLabel = 'Add note'
  if (authStatus === 'unauthenticated') {
    ctaLabel = 'Sign in to post'
  } else if (authStatus === 'authenticated' && !hasShotWith) {
    ctaLabel = 'Upload a photo to post'
  }
  const ctaLocked = authStatus === 'authenticated' && !hasShotWith

  // The locked state is a route, not a dead end: it drops the reader on the
  // upload page with this film or camera already selected, which is exactly
  // the thing they have to do to unlock notes.
  const unlockHref = `/upload?${targetType === 'camera' ? 'camera' : 'film'}=${encodeURIComponent(targetId)}`

  const ctaIcon = ctaLocked ? (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    </svg>
  ) : (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
    </svg>
  )

  return (
    <section>
      {/* On a phone the button always takes the row under the heading: the
          heading and "Sign in to post" alone are wider than 342px, and when
          it wrapped only as needed it sat beside the heading on a film with
          no notes and under it on a camera with "1 note". From sm it sits at
          the end of the heading's row. */}
      <div className="mb-6 flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="flex items-baseline gap-3 whitespace-nowrap">
          <h2 className={sectionHeadingClass}>Community notes</h2>
          {loaded && count > 0 && (
            <span className="text-neutral-500 text-sm">{plural(count, 'note')}</span>
          )}
        </div>
        {/* Posting is the ask, so it is the section's primary. The locked
            state leads to the upload page instead — a detour on the way here,
            not the thing this section wants — so it stays outlined. The
            tighter gap keeps the small glyph against its label. */}
        {failed ? null : ctaLocked ? (
          <ButtonLink href={unlockHref} variant="outline" size="sm" className="gap-1.5 whitespace-nowrap">
            {ctaIcon}
            {ctaLabel}
          </ButtonLink>
        ) : (
          // Signing in is a detour too, not what this page is for, so it is
          // not drawn in the red the page keeps for its main action.
          <Button
            type="button"
            onClick={openComposer}
            variant={authStatus === 'unauthenticated' ? 'outline' : 'primary'}
            size="sm"
            className="gap-1.5 whitespace-nowrap"
          >
            {ctaIcon}
            {ctaLabel}
          </Button>
        )}
      </div>

      {/* Sort */}
      {loaded && notes && notes.length > 1 && (
        <div className="mb-4">
          <SegmentedButtons
            label="Sort notes"
            options={[
              { value: 'helpful', label: 'Most helpful' },
              { value: 'newest', label: 'Newest' },
            ]}
            active={sort}
            onChange={setSort}
          />
        </div>
      )}

      {/* List */}
      {!loaded ? (
        <ThreadSkeleton label="Loading notes" />
      ) : failed ? (
        <SectionError
          className="py-8"
          message="Could not load notes."
          onRetry={() => { setFailed(false); setLoaded(false); setAttempt(n => n + 1) }}
        />
      ) : sorted.length === 0 ? (
        // One line. As a box with an icon, an empty section was the
        // tallest thing between a phone and the sample photos.
        <EmptyState
          size="inline"
          message={canPost
            ? `No notes yet. Be the first to share what you learned shooting ${targetLabel}.`
            : `No notes yet on ${targetLabel}.`}
        />
      ) : (
        <ul className="divide-y divide-neutral-900">
          {sorted.map(n => {
            const isTop = topNote?.id === n.id && sort === 'helpful'
            const isEditing = editingId === n.id
            return (
              <li
                key={n.id}
                className={`flex gap-3 py-4 first:pt-0 animate-fade-in ${isTop ? 'border-l-2 border-brand pl-4 -ml-4' : ''}`}
              >
                {/* The name beside it is the same link, so this one stays out
                    of the tab order and away from screen readers. */}
                <Link href={`/${n.user.username}`} tabIndex={-1} aria-hidden className="flex-shrink-0 hover:opacity-80 transition-opacity">
                  <Avatar src={n.user.avatar} name={n.user.name || n.user.username} size={36} alt={`${n.user.name || n.user.username} avatar`} />
                </Link>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <Link href={`/${n.user.username}`} className={`text-sm font-medium text-white hover:underline truncate ${focusRing}`}>
                      {n.user.name || n.user.username}
                    </Link>
                    <span className="text-xs text-neutral-600" aria-hidden="true">·</span>
                    <span className="text-xs text-neutral-500" title={formatDateTime(n.createdAt)}>
                      {/* The date the comments and notifications give, rather
                          than "3d ago" here and "Oct 15, 2026" one section
                          down the same page. */}
                      {formatDate(n.createdAt)}
                    </span>
                    {n.edited && <span className="text-xs text-neutral-500 italic">(edited)</span>}
                    {isTop && <Badge tone="info">Most helpful</Badge>}
                  </div>

                  {isEditing ? (
                    <div>
                      <FieldLabel htmlFor={editId}>Edit note</FieldLabel>
                      <FieldTextarea
                        id={editId}
                        value={editContent}
                        onChange={e => { setEditContent(e.target.value); setEditError(null) }}
                        rows={3}
                        maxLength={MAX_LEN}
                        counter
                        disabled={savingEdit}
                        aria-invalid={editError ? true : undefined}
                        aria-describedby={editError ? `${editId}-error` : undefined}
                      />
                      {editError && <FieldError id={`${editId}-error`}>{editError}</FieldError>}
                      <div className="flex items-center gap-2 mt-2">
                        {/* Both on the shared scale, so the pair stays level. */}
                        <Button variant="ghost" size="sm" onClick={() => setEditingId(null)} disabled={savingEdit}>
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => saveEdit(n.id)} disabled={savingEdit}>
                          {savingEdit ? 'Saving…' : 'Save'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-200 whitespace-pre-wrap break-words leading-relaxed">
                      {linkify(n.content)}
                    </p>
                  )}

                  {!isEditing && (
                    <div className="flex items-center gap-3 mt-2">
                      {n.isAuthor ? (
                        // Nobody votes on their own note, so it is a count
                        // rather than a control that will not press.
                        n.helpfulCount > 0 && (
                          <span className="text-xs text-neutral-500">
                            {n.helpfulCount === 1 ? '1 person' : `${n.helpfulCount} people`} found this helpful
                          </span>
                        )
                      ) : (
                        // A ghost Button, as Report note beside it and Edit
                        // and Delete on your own note are, so the row reads
                        // as one set of actions. It was a filter chip, which
                        // on this site only ever narrows a list, and in
                        // sentence case beside the buttons' uppercase. Every
                        // Button is uppercase by brand, so the row is too.
                        // Pressed once it is yours: the thumb fills in, the
                        // way the heart does on a photo, so the state is not
                        // color alone. -ml-4 lines its label up with the note.
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-pressed={n.votedHelpful}
                          onClick={() => toggleVote(n)}
                          disabled={voting.has(n.id)}
                          className={`-ml-4 gap-1.5 ${n.votedHelpful ? 'text-white!' : ''}`}
                        >
                          <svg
                            viewBox="0 0 20 20"
                            className="w-3.5 h-3.5"
                            fill={n.votedHelpful ? 'currentColor' : 'none'}
                            stroke="currentColor"
                            strokeWidth={1.5}
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M2 10a2 2 0 012-2h1v9H4a2 2 0 01-2-2v-5zM7 17V8l3.5-5a1.5 1.5 0 012.5 1.66L11.5 8H16a2 2 0 012 2v1.5a2 2 0 01-.3 1L15 17H7z" />
                          </svg>
                          Helpful
                          {n.helpfulCount > 0 && <span className="tabular-nums text-neutral-500">{n.helpfulCount}</span>}
                        </Button>
                      )}

                      {n.isAuthor ? (
                        <>
                          {/* The shared button, so these have a focus ring and
                              a 44px target on touch. They were bare 12px words. */}
                          <Button variant="ghost" size="sm" onClick={() => startEdit(n)} className={n.helpfulCount > 0 ? '' : '-ml-4'}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeletingId(n.id)}>
                            Delete
                          </Button>
                        </>
                      ) : (
                        <ItemActions label="Note actions" report={{ targetType: 'note', targetId: n.id }} />
                      )}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* The shared dialog, so the composer has the same title, close button,
          height ceiling and focus return as every other dialog. It was built
          by hand and opened at its own 24px title. */}
      <Modal
        open={showComposer}
        onClose={() => setShowComposer(false)}
        title="Post a note"
        description={targetLabel}
        size="lg"
        busy={posting}
        initialFocus={composerRef}
      >
        <form onSubmit={submit} noValidate>
          <div className="p-4 md:p-6">
            <FieldLabel htmlFor={composerId}>Note</FieldLabel>
            <FieldTextarea
              id={composerId}
              ref={composerRef}
              value={content}
              onChange={e => { setContent(e.target.value); setComposerError(null) }}
              placeholder={targetType === 'camera'
                ? 'e.g. The meter overexposes by half a stop.'
                : 'e.g. Shoot it at ISO 100 for shadow detail.'}
              rows={6}
              maxLength={MAX_LEN}
              counter
              disabled={posting}
              aria-invalid={composerError ? true : undefined}
              aria-describedby={`${composerId}-note`}
              className="min-h-[140px]"
            />
            {composerError
              ? <FieldError id={`${composerId}-note`}>{composerError}</FieldError>
              : <FieldHint id={`${composerId}-note`}>Plain text. Line breaks are kept.</FieldHint>}
          </div>
          <ModalFooter>
            <Button variant="secondary" type="button" onClick={() => setShowComposer(false)} disabled={posting}>
              Cancel
            </Button>
            <Button type="submit" disabled={posting}>
              {posting ? 'Posting…' : 'Post note'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingId !== null}
        title="Delete this note?"
        confirmLabel="Delete note"
        busyLabel="Deleting…"
        onConfirm={() => (deletingId ? del(deletingId) : undefined)}
        onClose={() => setDeletingId(null)}
      >
        The note is removed for everyone. This cannot be undone.
      </ConfirmDialog>
    </section>
  )
}
