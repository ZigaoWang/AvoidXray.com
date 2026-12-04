'use client'

import { Suspense, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { REPORT_TARGET_NOUNS, type ReportTarget } from '@/lib/reportTypes'
import { apiErrorMessage } from '@/lib/apiError'
import OverflowMenu, { type MenuItem } from './ui/OverflowMenu'
import BlockDialog from './BlockDialog'
import { useToast } from './ui/Toast'
import dynamic from 'next/dynamic'

// Loaded when first opened. Most visitors never do, and it was in every page's first download.
// Rendered inside its own Suspense boundary so loading it never suspends the page around it.
const ReportDialog = dynamic(() => import('./ReportDialog'))

/**
 * Every action that belongs to one item, behind one three-dot menu, or as a
 * plain button when there is only one.
 *
 * These used to be loose text links placed by whichever component happened to
 * own them: Report and Block sitting beside a name on a profile, Report on
 * every comment, "Report this photo" in its own bordered row. The set differed
 * per surface, the wording differed per surface, and each one competed with
 * the content it belonged to.
 *
 * One component means the menu looks and behaves the same everywhere, and a
 * new action is added in one place rather than four.
 */
const subscribeNever = () => () => {}

/**
 * Shown only when an action is the menu's only one and stands as a button
 * (see OverflowMenu), so a lone "Copy link" or "Report" reads at a glance.
 */
function LinkGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" />
      <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
    </svg>
  )
}

function FlagGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 21V4" />
      <path d="M4 4h12l-2 4 2 4H4" />
    </svg>
  )
}

export default function ItemActions({
  label,
  copyLink,
  copyLinkPrivate = false,
  report,
  block,
  items = [],
  align,
}: {
  /** What the menu acts on, announced to screen readers: "Comment actions". */
  label: string
  /** Site-relative path to copy, e.g. "/photos/abc". */
  copyLink?: string
  /**
   * The link leads somewhere only its owner can open. Said when it is copied,
   * since anyone the owner sends it to gets a page that does not exist.
   */
  copyLinkPrivate?: boolean
  report?: { targetType: ReportTarget; targetId: string }
  block?: { username: string; initiallyBlocked: boolean }
  /** Surface-specific extras, e.g. Delete on your own photo. */
  items?: MenuItem[]
  align?: 'left' | 'right'
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [reporting, setReporting] = useState(false)
  const [confirmingBlock, setConfirmingBlock] = useState(false)
  const [blocked, setBlocked] = useState(block?.initiallyBlocked ?? false)
  const [busy, setBusy] = useState(false)
  // A touch screen with a share sheet. Read after hydration, so the server
  // and the first client render agree on "Copy link".
  const hasShareSheet = useSyncExternalStore(
    subscribeNever,
    () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches,
    () => false
  )

  // Unblocking takes nothing away, so it happens straight from the menu.
  // Blocking goes through BlockDialog, which explains what it also removes.
  async function unblock() {
    if (!block || busy) return
    setBusy(true)
    try {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: block.username }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not update'), 'error')
        return
      }
      setBlocked(false)
      toast(`Unblocked @${block.username}`, 'success')
      // Their photos become visible again, so the page behind has to catch up.
      router.refresh()
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Sharing a link is the thing people most often want from a menu like this,
   * and it was previously only possible by copying the address bar.
   *
   * Falls back to a prompt rather than failing silently: the clipboard API
   * needs a secure context and permission, and neither is guaranteed.
   */
  async function copy() {
    if (!copyLink) return
    const url = `${window.location.origin}${copyLink}`
    // The phone's own share sheet where there is one. Copying meant copy,
    // switch apps, paste, to send a photo to a friend. A private item keeps
    // the clipboard and its warning, since sharing it sends a dead link.
    if (hasShareSheet && !copyLinkPrivate) {
      try {
        await navigator.share({ url })
      } catch {
        // Dismissed, which is not a failure worth reporting.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      toast(copyLinkPrivate ? 'Link copied. It only works for you while this is private.' : 'Link copied', 'success')
    } catch {
      window.prompt('Copy this link', url)
    }
  }

  const menuItems: MenuItem[] = [
    ...(copyLink ? [{ label: hasShareSheet && !copyLinkPrivate ? 'Share' : 'Copy link', onSelect: copy, icon: <LinkGlyph /> }] : []),
    ...items,
    // Report and Block open the group of actions aimed at someone rather than
    // at the thing, so they sit below a divider.
    ...(report
      ? [
          {
            label: `Report ${REPORT_TARGET_NOUNS[report.targetType]}`,
            onSelect: () => setReporting(true),
            startsGroup: true,
            icon: <FlagGlyph />,
          },
        ]
      : []),
    ...(block
      ? [
          blocked
            ? {
                label: `Unblock @${block.username}`,
                onSelect: unblock,
                disabled: busy,
                startsGroup: !report,
              }
            : {
                label: `Block @${block.username}`,
                onSelect: () => setConfirmingBlock(true),
                destructive: true,
                startsGroup: !report,
              },
        ]
      : []),
  ]

  return (
    <>
      <OverflowMenu items={menuItems} label={label} align={align} />

      {report && reporting && (
        <Suspense fallback={null}>
          <ReportDialog
            targetType={report.targetType}
            targetId={report.targetId}
            open={reporting}
            onClose={() => setReporting(false)}
          />
        </Suspense>
      )}

      {block && (
        <BlockDialog
          username={block.username}
          open={confirmingBlock}
          onClose={() => setConfirmingBlock(false)}
          onBlocked={() => {
            setBlocked(true)
            router.refresh()
          }}
        />
      )}
    </>
  )
}
