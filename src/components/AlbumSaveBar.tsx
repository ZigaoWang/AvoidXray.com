'use client'

import Button from './ui/Button'
import { useBottomBar } from './ui/bottomBar'

/**
 * The album form's save button, pinned to the bottom of a phone screen.
 *
 * Below the lg breakpoint the form stacks above the photo picker, so the save
 * button sat at the top of the page while the photos being chosen ran on far
 * below it: tick photos down the page, then scroll all the way back up to
 * save. The panel's own button still serves wide screens, where it stays in
 * view beside the picker.
 */
export default function AlbumSaveBar({
  selected,
  label,
  busyLabel,
  busy,
  disabled,
  onSave,
}: {
  selected: number
  label: string
  busyLabel: string
  busy: boolean
  disabled: boolean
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6">
          <p className="text-sm text-neutral-400">
            <span className="font-bold tabular-nums text-white">{selected}</span> selected
          </p>
          <Button onClick={onSave} disabled={disabled} size="sm">
            {busy ? busyLabel : label}
          </Button>
        </div>
      </div>
    </>
  )
}
