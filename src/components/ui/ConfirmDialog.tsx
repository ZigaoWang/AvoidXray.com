'use client'

import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'
import Modal, { ModalFooter } from './Modal'

/**
 * Confirmation before something that cannot be undone.
 *
 * Destructive actions were split between styled dialogs and the browser's own
 * `confirm()`, so deleting a photo or an album threw up an OS box with the
 * site's domain in the title, no styling, and text that cannot be formatted.
 * It also blocks the main thread and cannot show progress, so a slow delete
 * looked frozen.
 *
 * Focus starts on Cancel rather than the confirm button: a stray Enter on a
 * dialog that just appeared should not delete anything.
 *
 * There is no non-destructive mode, and the confirm button is the site's
 * primary either way. Most callers are a delete, a block or a bulk job that
 * cannot be taken back; the exception is the export that will only take the
 * first sixty of a larger selection, which is worth asking about for the same
 * reason — pressing it and finding out afterwards is the bad outcome.
 *
 * Drawn by Modal, so the site has one dialog frame: the same heading, close
 * button, focus trap and ceiling as every other dialog. The body is the
 * dialog's description, so a screen reader hears what is being asked and not
 * only the title. Cancel on the left, the action on the right; on a phone the
 * two stack full width.
 */
export default function ConfirmDialog({
  open,
  title,
  confirmLabel,
  busyLabel,
  confirmDisabled = false,
  initialFocus,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean
  title: string
  confirmLabel: string
  /** Shown while onConfirm is in flight. Defaults to the confirm label. */
  busyLabel?: string
  /**
   * Holds the confirm button closed until the body says it may open, for the
   * dialogs that ask for something to be typed back before they will act.
   */
  confirmDisabled?: boolean
  /**
   * What to focus instead of Cancel. Only for a dialog whose body asks for
   * input: putting the cursor in the box is the point, and there is nothing
   * to fire a stray Enter at until it matches.
   */
  initialFocus?: React.RefObject<HTMLElement | null>
  onConfirm: () => void | Promise<void>
  onClose: () => void
  children: React.ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const bodyId = useId()

  if (!open || typeof document === 'undefined') return null

  async function confirm() {
    if (busy) return
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      // The caller usually navigates away; guard anyway so a failed action
      // leaves a usable dialog rather than a permanently spinning one.
      setBusy(false)
    }
  }

  // Rendered on the body rather than where it was opened from. A fixed overlay
  // measures from the nearest ancestor with a transform or a filter rather than
  // from the window, and this is mounted inside the photo manager's selection
  // bar, which is fixed to the bottom with a backdrop blur on it. Without this
  // the confirmation would open down in that strip, half off the screen.
  return createPortal(
    // `busy` holds Escape, the backdrop and the close button shut while the
    // action is in flight: the dialog is the only thing reporting that
    // something is still happening.
    <Modal
      open
      onClose={onClose}
      title={title}
      size="md"
      busy={busy}
      initialFocus={initialFocus ?? cancelRef}
      describedBy={bodyId}
    >
      <div id={bodyId} className="p-4 text-sm leading-relaxed text-neutral-400">{children}</div>
      <ModalFooter stack>
        <Button ref={cancelRef} type="button" variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" onClick={confirm} disabled={busy || confirmDisabled}>
          {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
        </Button>
      </ModalFooter>
    </Modal>,
    document.body
  )
}
