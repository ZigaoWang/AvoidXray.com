'use client'

import Link from 'next/link'
import { filterPillClass } from '@/components/ui/FilterPill'
import { eyebrowClass } from '@/components/ui/PageHeader'

/**
 * The Filters button and the groups inside the panel it opens, on every grid
 * that has filters: the catalog indexes, search, Explore, a profile and Your
 * photos.
 *
 * `GridToolbar` holds the open state and places the button in the row above
 * the grid; the panel opens under that row. The panel is hidden and not
 * unmounted, which keeps its links in the page for crawlers and keeps whatever
 * a picker inside it was showing.
 */
export function FiltersButton({
  open,
  applied,
  panelId,
  onToggle,
}: {
  open: boolean
  /** How many filters are in force, shown on the button. */
  applied: number
  panelId: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
      className={filterPillClass(open || applied > 0, { toolbar: true })}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
        <path d="M2 4h12M4.5 8h7M7 12h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      Filters
      {applied > 0 && (
        <span className="inline-flex h-4 min-w-4 items-center justify-center bg-white px-1 text-[10px] font-medium text-black">
          {applied}
        </span>
      )}
      <Chevron className={`transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
  )
}

/** The Filters button's chevron, shared with the phone sort select beside it. */
export function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={`h-2.5 w-2.5 text-neutral-500 ${className}`.trim()}>
      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
    </svg>
  )
}

/** One choice in a filter group: a link where the filter lives in the address, a button where it lives in state. */
export interface FilterChoice {
  value: string
  label: string
  active: boolean
  /** Shown after the label. A choice counted at zero is dimmed and cannot be pressed. */
  count?: number
  href?: string
  onSelect?: () => void
}

export interface FilterChoiceGroup {
  key: string
  label: string
  choices: FilterChoice[]
}

/**
 * The groups inside the Filters panel: labels in one column, each group's
 * chips in a row beside it.
 *
 * The catalog, the profile and Explore each had this layout, two of them
 * copied from the first. One grid rather than a stack of rows, so every
 * group's chips start at the same place. `auto` makes the first column as wide
 * as the longest label; min-w-0 lets the second shrink below its content, so a
 * row scrolls instead of pushing the page wider than the screen.
 */
export function FilterGroups({ groups }: { groups: FilterChoiceGroup[] }) {
  return (
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-3">
      {groups.map(group => (
        <div key={group.key} className="contents">
          <span
            id={`filter-${group.key}`}
            className={`flex items-center pt-2 sm:h-9 sm:pt-0 sm:pointer-coarse:h-11 ${eyebrowClass}`}
          >
            {group.label}
          </span>
          {/* On a phone a row scrolls sideways rather than wrapping, so each
              group stays one line. The negative margin lets it run to the
              edge of the panel. */}
          <div
            className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
            role="group"
            aria-labelledby={`filter-${group.key}`}
          >
            {group.choices.map(choice => <Choice key={choice.value} choice={choice} />)}
          </div>
        </div>
      ))}
    </div>
  )
}

function Choice({ choice }: { choice: FilterChoice }) {
  const { label, active, count } = choice

  // The 0 is the reason it cannot be pressed, on screen rather than in a
  // tooltip a touch screen never shows. Shown rather than hidden: hiding it
  // would move every chip after it each time a filter changed.
  if (!active && count === 0) {
    return (
      <span
        aria-disabled="true"
        // Dimmed but legible. At neutral-700 on neutral-900 the chip read as
        // an empty box rather than an option that has nothing right now.
        className={`${filterPillClass(false, { inset: true })} pointer-events-none text-neutral-600!`}
      >
        {label}
        <span>0</span>
      </span>
    )
  }

  const content = (
    <>
      {label}
      {active ? (
        <svg aria-hidden="true" viewBox="0 0 12 12" className="h-2.5 w-2.5 text-neutral-400">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      ) : count !== undefined ? (
        <span className="text-neutral-500">{count.toLocaleString('en-US')}</span>
      ) : null}
    </>
  )

  // Pressing the applied chip clears it, so a filter is undone where it was
  // set. The focus ring is drawn inside: an outside ring is clipped by the
  // row's scroller on a phone down to two short lines.
  return choice.href !== undefined ? (
    <Link
      href={choice.href}
      aria-current={active ? 'true' : undefined}
      aria-label={active ? `${label}, applied. Remove filter` : undefined}
      className={filterPillClass(active, { inset: true })}
    >
      {content}
    </Link>
  ) : (
    // FilterPill's look with the inside focus ring this scrolling row needs.
    <button
      type="button"
      aria-pressed={active}
      onClick={choice.onSelect}
      className={filterPillClass(active, { inset: true })}
    >
      {content}
    </button>
  )
}
