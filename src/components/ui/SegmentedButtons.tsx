import type { ReactNode } from 'react'
import { focusRingInset } from './focus'

/**
 * SegmentedLinks for a choice that stays on the page: the same row inside one
 * border, as buttons.
 *
 * The profile sort, the community notes sort, the feedback kind and the export
 * dialog's toggles were each drawn by hand. One was a copy of SegmentedLinks,
 * one an underlined uppercase row, one a set of brand red fills (red is for the
 * action a screen wants from you, not for which option is on) and one 11px text
 * in a 24px row. They pick one of a few things, so they now look like the sort
 * on the catalog pages.
 *
 * `aria-pressed` on each button says which one is on; the fill only says it to
 * people who can see it.
 *
 * Two sizes. `sm` is the toolbar height, beside the Filters button, the chips
 * and the toolbar search. `md` is the field height, for a choice that sits in
 * a form beside inputs and a medium Button. Both are 44px under a finger.
 */
/** The line around a segmented row, shared with SegmentedLinks. */
export const SEGMENT_FRAME = 'outline outline-1 -outline-offset-1 outline-line-control'

const SIZES = {
  sm: 'h-9 pointer-coarse:h-11 text-[13px]',
  md: 'h-10 pointer-coarse:h-11 text-sm',
} as const

export default function SegmentedButtons<T extends string | number | boolean>({
  label,
  labelledBy,
  options,
  active,
  onChange,
  fullWidth = false,
  size = 'sm',
  disabled = false,
  className = '',
}: {
  /** Names the group to assistive technology. Use labelledBy for a visible heading. */
  label?: string
  labelledBy?: string
  options: readonly { value: T; label: ReactNode; ariaLabel?: string }[]
  active: T
  onChange: (value: T) => void
  /** Spread the options across the row, as in a dialog's narrow column. */
  fullWidth?: boolean
  size?: keyof typeof SIZES
  /** Every option, as when the form around it is saving. */
  disabled?: boolean
  className?: string
}) {
  return (
    // The frame is an inset outline, not a border. A border sat inside the
    // group's height, so each button was two pixels short of it: 42px under a
    // finger. The outline takes no room, so the buttons are the full height (44
    // under a finger) and the control still lines up with whatever shares its
    // row.
    <div
      role="group"
      aria-label={label}
      aria-labelledby={labelledBy}
      className={`${fullWidth ? 'flex w-full' : 'inline-flex'} ${SIZES[size]} ${SEGMENT_FRAME} ${className}`.trim()}
    >
      {options.map(option => {
        const isActive = option.value === active
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={isActive}
            aria-label={option.ariaLabel}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`inline-flex h-full items-center justify-center gap-2 whitespace-nowrap px-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRingInset} ${
              fullWidth ? 'flex-1' : ''
            } ${isActive ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white active:bg-neutral-900 active:text-white'}`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
