import Link from 'next/link'
import { focusRing, focusRingInset } from './focus'

/**
 * One choice in a row of narrowing controls: a view, a preset, a saved query.
 *
 * Three screens had written this out by hand — the admin table's presets, the
 * photo manager's filters, the album picker's two views — down to the same
 * `px-3 py-1.5`, the same uppercase tracking and the same lit and unlit colors.
 * Two of the three had no focus indicator at all, so the rows could be tabbed
 * onto and not seen.
 *
 * A button and not a link: every one of these swaps what a client component is
 * showing without changing the address, so there is nothing to navigate to.
 * `pressed` is required rather than optional because that is the whole state a
 * pill carries, and `aria-pressed` is what tells a screen reader which of the
 * row is the one currently in force — a color change says nothing.
 *
 * Drawn as the catalog filter chips are, h-9 inside a border. It was a 28px
 * borderless word, so on Your photos it sat in a row of 40px pickers and
 * looked like a label rather than something to press.
 *
 * What the row filters and where it keeps that choice stays with the caller.
 * This knows only whether this pill is the one that is on.
 */
/**
 * The pill's look, for a chip that has to be a link because its choice lives
 * in the address: an applied catalog filter, a related gear link, "Search
 * everywhere instead". `inset` draws the focus ring inside, for chips in a row
 * that scrolls, where an outside ring is clipped.
 */
export function filterPillClass(
  pressed: boolean,
  { inset = false, toolbar = false }: {
    inset?: boolean
    /**
     * Sits in GridToolbar's row beside the sort, which is a select on a phone
     * and so 16px there (see toolbarFieldClass). At a smaller size beside it
     * the Filters button read as a lesser control in the same row.
     */
    toolbar?: boolean
  } = {},
) {
  return [
    `inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-1.5 border px-3 transition-colors ${toolbar ? 'text-base sm:text-[13px]' : 'text-[13px]'}`,
    inset ? focusRingInset : focusRing,
    // The active fills answer a tap on a phone, where there is no hover.
    pressed
      ? 'border-neutral-500 bg-neutral-800 text-white active:bg-neutral-700'
      : 'border-line-control text-neutral-300 hover:border-neutral-500 hover:text-white active:bg-neutral-900 active:text-white',
  ].join(' ')
}

export default function FilterPill({
  pressed,
  className = '',
  ...props
}: { pressed: boolean } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`${filterPillClass(pressed)} ${className}`.trim()}
      {...props}
    />
  )
}

/**
 * A filter that is in force, as a chip that removes it: the group in gray,
 * the value in white, and a cross.
 *
 * The one look for an applied filter on every grid. A link where the filter
 * lives in the address (`href` is the same view without it), a button where
 * it lives in a client component's state (`onRemove`).
 */
export function AppliedFilterChip({
  group,
  label,
  inset = false,
  ...action
}: {
  /** What kind of filter this is: "Format", "Camera". Omit when the value says it. */
  group?: string
  label: string
  /** Draws the focus ring inside, for a chip in a row that scrolls. */
  inset?: boolean
} & ({ href: string; onRemove?: never } | { onRemove: () => void; href?: never })) {
  const name = `Remove filter ${group ? `${group} ${label}` : label}`
  const className = filterPillClass(true, { inset })
  const content = (
    <>
      {group && <span className="text-neutral-500">{group}</span>}
      {label}
      <svg aria-hidden="true" viewBox="0 0 12 12" className="h-2.5 w-2.5 text-neutral-400">
        <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </>
  )
  return action.href !== undefined ? (
    <Link href={action.href} aria-label={name} className={className}>{content}</Link>
  ) : (
    <button type="button" onClick={action.onRemove} aria-label={name} className={className}>{content}</button>
  )
}
