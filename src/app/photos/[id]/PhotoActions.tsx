'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import ItemActions from '@/components/ItemActions'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import type { MenuItem } from '@/components/ui/OverflowMenu'
import { apiErrorMessage } from '@/lib/apiError'

/**
 * Everything you can do to one photo, in one menu.
 *
 * The owner's Delete and "Remove from album" were text links under the
 * visibility switch, while Report was a bordered row further down the page, so
 * the actions for a single photo were in two places depending on who was
 * looking. Visibility stays a visible switch because it is a state you need to
 * see, not an action you go looking for.
 */
export default function PhotoActions({
  photoId,
  ownerUsername,
  isOwner,
  isPrivate,
  canBlock,
  initiallyBlocked,
}: {
  photoId: string
  ownerUsername: string
  isOwner: boolean
  isPrivate: boolean
  /** Signed in and looking at someone else's photo. */
  canBlock: boolean
  initiallyBlocked: boolean
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  async function deletePhoto() {
    // A throw here propagated into ConfirmDialog, which resets its own busy
    // flag in a finally and says nothing, so a failed delete looked like a
    // dialog that had simply ignored the button.
    try {
      const res = await fetch(`/api/photos/${photoId}`, { method: 'DELETE' })
      if (res.ok) {
        // To the owner's own grid, where the photo is visibly gone, and said
        // in words. The homepage it used to land on showed neither.
        toast('Photo deleted', 'success')
        router.push(`/${ownerUsername}`)
        return
      }
      toast(await apiErrorMessage(res, 'Could not delete the photo'), 'error')
    } catch {
      toast('Could not reach the server', 'error')
    }
    setConfirmingDelete(false)
  }

  // Album membership is managed on the Albums card, beside the albums it
  // names, rather than from here.
  const ownerItems: MenuItem[] = isOwner
    ? [
        {
          label: 'Delete photo',
          onSelect: () => setConfirmingDelete(true),
          destructive: true,
          startsGroup: true,
        },
      ]
    : []

  return (
    <>
      <ItemActions
        label="Photo actions"
        copyLink={`/photos/${photoId}`}
        copyLinkPrivate={isPrivate}
        items={ownerItems}
        // You cannot report or block yourself, and neither is offered on your
        // own photo.
        report={isOwner ? undefined : { targetType: 'photo', targetId: photoId }}
        block={canBlock ? { username: ownerUsername, initiallyBlocked } : undefined}
      />

      {/* Deleting is permanent, with no trash to restore from. Says so, and
          offers Private instead, because people reached for delete wanting
          "hide this" and lost the photo. */}
      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this photo for good?"
        confirmLabel="Delete photo"
        busyLabel="Deleting…"
        onConfirm={deletePhoto}
        onClose={() => setConfirmingDelete(false)}
      >
        <p className="mb-3">
          The photo and its file are deleted permanently, from your profile, every album and the
          rest of the site. You cannot get it back.
        </p>
        <p>To hide it instead, set it to Private.</p>
      </ConfirmDialog>
    </>
  )
}
