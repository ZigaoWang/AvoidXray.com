'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { textLinkClass } from '@/components/ui/TextLink'
import { apiErrorMessage } from '@/lib/apiError'
import { formatDate } from '@/lib/formatDate'

type Action = 'approve' | 'reject' | 'delete'

/** What each decision is called once it has landed, since the card then leaves the list. */
const DONE: Record<Action, string> = {
  approve: 'Approved',
  reject: 'Kept hidden',
  delete: 'Photo deleted',
}

/**
 * One photo the nudity check flagged. Blurred until asked, since the point of
 * the queue is that some of these are what the check thinks they are.
 */
export default function ScreenedPhoto({ photo }: {
  photo: { id: string; thumbnailPath: string; nudityScore: number | null; screening: 'HELD' | 'REJECTED'; username: string; createdAt: string }
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  /** Resolves true when the decision landed. Busy stays on then, while the list refreshes. */
  async function decide(action: Action): Promise<boolean> {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/screening/${photo.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not save that decision'), 'error')
        setBusy(false)
        return false
      }
      toast(DONE[action], 'success')
      router.refresh()
      return true
    } catch {
      toast('Could not reach the server', 'error')
      setBusy(false)
      return false
    }
  }

  return (
    <li className="border border-neutral-800 bg-neutral-900">
      <button
        type="button"
        onClick={() => setRevealed(r => !r)}
        className="relative block aspect-square w-full overflow-hidden bg-neutral-950"
        aria-label={revealed ? 'Blur photo' : 'Show photo'}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.thumbnailPath}
          alt=""
          className={`h-full w-full object-contain transition ${revealed ? '' : 'scale-110 blur-2xl'}`}
        />
        {!revealed && (
          <span className="absolute inset-0 flex items-center justify-center text-sm text-white">Show photo</span>
        )}
      </button>
      <div className="space-y-3 p-3">
        <p className="text-xs text-neutral-400">
          <Link href={`/${photo.username}`} className={textLinkClass}>@{photo.username}</Link>
          {' · '}{photo.nudityScore === null ? 'Could not be checked' : `Score ${photo.nudityScore.toFixed(2)}`}
          {' · '}{formatDate(photo.createdAt)}
          {' · '}<Link href={`/photos/${photo.id}`} className={textLinkClass}>Open</Link>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => decide('approve')}>
            {photo.screening === 'HELD' ? 'Approve' : 'Restore'}
          </Button>
          {photo.screening === 'HELD' && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => decide('reject')}>
              Keep hidden
            </Button>
          )}
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => setConfirmingDelete(true)}>
            Delete
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmingDelete}
        title={`Delete this photo by @${photo.username}?`}
        confirmLabel="Delete photo"
        busyLabel="Deleting…"
        onConfirm={async () => {
          if (await decide('delete')) setConfirmingDelete(false)
        }}
        onClose={() => setConfirmingDelete(false)}
      >
        The photo and its files are deleted, and the owner is told it was removed. This cannot be undone.
      </ConfirmDialog>
    </li>
  )
}
