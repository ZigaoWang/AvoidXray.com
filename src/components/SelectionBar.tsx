'use client'

import { useEffect, type ReactNode } from 'react'
import { focusRing } from '@/components/ui/focus'
import { useBottomBar } from '@/components/ui/bottomBar'
import { isDialogOpen } from '@/components/ui/dialog'

/**
 * Room under a grid for the bar, so the last row can scroll out from under
 * it. Never less than it was (160px on a phone, 96px from sm), and more when
 * the bar measures taller: with 44px buttons two by two and the home
 * indicator, a phone's bar passes 160px.
 */
export const SELECTION_BAR_ROOM =
  'pb-[max(10rem,calc(var(--bottom-bar-h,0px)_+_1.5rem))] sm:pb-[max(6rem,calc(var(--bottom-bar-h,0px)_+_1.5rem))]'

/**
 * One line of actions on whatever is selected: Your photos and the admin
 * tables.
 *
 * It names the selection and offers what can be done with it. Editing fields
 * open in a dialog rather than living here, which made the bar taller than a
 * phone's screen. Actions sit two by two on a phone and in one row from sm.
 * A caller with more than two keeps the bar to two rows on a phone by
 * passing the rest as `more`, a menu that sits on the count's line.
 *
 * Escape clears the selection, unless a dialog or a menu is open or the key
 * was typed into a field, where it already means something else.
 */
interface SelectionBarProps {
  count: number
  /** How many of the selected the current filters hide: still selected, and still acted on. */
  hidden?: number
  /** A limit the selection has reached, said after the count. */
  note?: string
  onClear: () => void
  /** Sits at the end of the count's line: an OverflowMenu of the less-used actions. */
  more?: ReactNode
  children: ReactNode
}

export default function SelectionBar(props: SelectionBarProps) {
  if (props.count === 0) return null
  return <Bar {...props} />
}

/** Mounted only while something is selected, so its height is published only then. */
function Bar({ count, hidden = 0, note, onClear, more, children }: SelectionBarProps) {
  const barRef = useBottomBar()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (isDialogOpen() || document.querySelector('[role="menu"], [role="listbox"]')) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      onClear()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClear])

  return (
    <div ref={barRef} className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-800 bg-page/95 backdrop-blur
                    pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-6">
        <p className="flex items-center gap-2 text-sm" role="status" aria-live="polite">
          <span className="font-bold tabular-nums text-white">{count.toLocaleString()}</span>
          <span className="text-neutral-400">selected{hidden > 0 && `, ${hidden.toLocaleString()} hidden by filters`}{note && `. ${note}`}</span>
          <button
            type="button"
            onClick={onClear}
            className={`-my-2 px-2 py-2 pointer-coarse:-my-3.5 pointer-coarse:py-3.5 text-xs text-neutral-400 underline underline-offset-4 hover:text-white ${focusRing}`}
          >
            Clear
          </button>
        </p>
        {more && <div className="ml-auto">{more}</div>}
        <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto sm:items-center">
          {children}
        </div>
      </div>
    </div>
  )
}
