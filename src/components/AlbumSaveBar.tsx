'use client'

import Alert from './ui/Alert'
import Button, { ButtonLink } from './ui/Button'
import { useBottomBar } from './ui/bottomBar'
import { plural } from '@/lib/plural'

/**
 * The album form's Save, pinned to the bottom of the screen below lg.
 *
 * There the form stacks above the photos, so a button in the form would sit
 * at the top of the page while the photos being chosen ran on far below it.
 * From lg the form's own button stays in view beside the photos and this bar
 * is not drawn, so a screen has one Save at any width.
 */
export default function AlbumSaveBar({
  photoCount,
  label,
  busyLabel,
  busy,
  disabled = false,
  error,
  cancelHref,
  onSave,
}: {
  photoCount: number
  label: string
  busyLabel: string
  busy: boolean
  /** Nothing has changed yet, so there is nothing to save. */
  disabled?: boolean
  /** A failed save, shown above the button it belongs to. */
  error?: string | null
  cancelHref: string
  onSave: () => void
}) {
  // Published so toasts rise above the bar. Hidden from lg, where it measures
  // zero and nothing moves.
  const barRef = useBottomBar()
  return (
    <>
      {/* Room at the end of the page, so the bar never covers the last row. */}
      <div className="h-[max(6rem,calc(var(--bottom-bar-h,0px)_+_1.5rem))] lg:hidden" aria-hidden />
      <div ref={barRef} className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-800 bg-page/95 backdrop-blur
                      pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="mx-auto max-w-7xl px-6">
          {error && <Alert className="mb-3">{error}</Alert>}
          <div className="flex items-center gap-2">
            <p className="mr-auto text-sm tabular-nums text-neutral-400">{plural(photoCount, 'photo')}</p>
            <ButtonLink href={cancelHref} variant="ghost" size="sm">Cancel</ButtonLink>
            <Button onClick={onSave} disabled={busy || disabled} size="sm">
              {busy ? busyLabel : label}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
