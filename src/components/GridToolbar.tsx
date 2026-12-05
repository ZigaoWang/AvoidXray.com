'use client'

import { useId, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import SegmentedLinks from '@/components/ui/SegmentedLinks'
import SegmentedButtons from '@/components/ui/SegmentedButtons'
import { toolbarFieldClass } from '@/components/ui/toolbarField'
import { Chevron, FiltersButton } from '@/components/FilterDisclosure'

export interface ToolbarSortOption {
  value: string
  label: string
  /** Where the order lives in the address. Omit for a sort held in state, with `onChange`. */
  href?: string
}

/**
 * A count the toolbar can shorten. "5 of 950 photos" on a desktop is "5 of
 * 950" on a phone, with the noun kept for screen readers: on the profile the
 * longer form took a row of its own above the sort and Filters.
 */
export interface ToolbarTally {
  /** How many the filters leave, when any are applied. */
  shown?: number
  total: number
  noun: { one: string; other: string }
}

function Tally({ shown, total, noun }: ToolbarTally) {
  const word = total === 1 ? noun.one : noun.other
  if (shown === undefined) return <>{total.toLocaleString('en-US')} {word}</>
  return (
    <>
      {shown.toLocaleString('en-US')} of {total.toLocaleString('en-US')}
      <span className="max-sm:sr-only"> {word}</span>
    </>
  )
}

export interface ToolbarSort {
  /** Names the control to assistive technology: "Sort", "Sort photos". */
  label: string
  options: readonly ToolbarSortOption[]
  active: string
  /** For a sort held in state. A sort in the address gives each option an `href`. */
  onChange?: (value: string) => void
  /** Off where the grid sits partway down a page, so choosing an order does not jump to the top. */
  scroll?: boolean
  /**
   * Shown but not changeable, for a view that has one order. `note` says why,
   * in words under the row; a control that only greys out says nothing.
   */
  disabled?: { note: string }
}

/**
 * The one row above every photo and card grid: the search, the result count,
 * the sort and the Filters button, always in that order.
 *
 * Your photos, a profile, the film, camera and lab photos, an album, Explore,
 * search and the catalog indexes each laid these out in their own order, and
 * on a phone films and cameras spent three rows on them.
 *
 * Desktop, from `sm`: one row. The search grows to fill it, then the count,
 * the sort and Filters. With no search the count sits on the left and the
 * controls on the right.
 *
 * Phone: at most two rows. The search takes the first, full width, with
 * `trailing` beside it. The count, the sort and Filters share the second. The
 * page column is 342px at 390, and Filters (about 115px, in the select's
 * 16px type) plus a count plus three sort labels in one border (216 to 236px)
 * do not fit, so under `sm` the sort is a native select: about 130px whatever the labels say, and the phone's own
 * picker when opened. A sort that scrolled sideways inside its box would have
 * hidden its third option behind an edge nobody knows to swipe.
 *
 * The same order at both sizes, so the tab order is the reading order. The one
 * exception is `trailing` (Your photos' Select all), which sits beside the
 * search on a phone, where the second row has no room, and at the end of the
 * row on a desktop.
 *
 * `chips` are the filters in force with their Clear filters, on a line of
 * their own under the row, and the Filters panel opens under that.
 */
export default function GridToolbar({
  search,
  count,
  sort,
  filters,
  chips,
  trailing,
  className = 'mb-8',
}: {
  search?: ReactNode
  /**
   * "120 photos", or a tally, which shortens on a phone ("3 of 25 films" to
   * "3 of 25"). Announced when it changes.
   */
  count?: string | ToolbarTally
  sort?: ToolbarSort
  /** The Filters button and what its panel holds. Omit where there is nothing to filter by. */
  filters?: { applied: number; panel: ReactNode }
  chips?: ReactNode
  trailing?: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const hasControls = count !== undefined || sort || filters

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-3">
        {(search || trailing) && (
          // Its own row on a phone; on a desktop its children join the one
          // row (`contents`), the search growing and trailing moved last.
          <div className="flex w-full items-center gap-3 sm:contents">
            {search && <div className="min-w-0 flex-1 sm:min-w-48">{search}</div>}
            {trailing && <div className="ml-auto shrink-0 sm:order-last sm:ml-0">{trailing}</div>}
          </div>
        )}
        {hasControls && (
          // Under a search this is the second and last row on a phone, so it
          // never wraps: the count gives way (shortened, then truncated if it
          // must) and the controls keep their size. Without a search it may
          // wrap, which is still two rows.
          <div className={`flex w-full items-center gap-3 sm:contents ${search ? 'flex-nowrap' : 'flex-wrap'}`}>
            {count !== undefined && (
              <p
                className={`text-sm tabular-nums text-neutral-400 ${search ? 'min-w-0 truncate' : 'whitespace-nowrap'}`}
                aria-live="polite"
              >
                {typeof count === 'string' ? count : <Tally {...count} />}
              </p>
            )}
            {(sort || filters) && (
              <div className="ml-auto flex shrink-0 items-center gap-3">
                {sort && <SortControl sort={sort} />}
                {filters && (
                  <FiltersButton
                    open={open}
                    applied={filters.applied}
                    panelId={panelId}
                    onToggle={() => setOpen(o => !o)}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {sort?.disabled && <p className="mt-2 text-sm text-neutral-500">{sort.disabled.note}</p>}

      {chips && <div className="mt-3 flex flex-wrap items-center gap-2">{chips}</div>}

      {filters && (
        <div id={panelId} hidden={!open} className="mt-4 border border-neutral-900 p-4">
          {filters.panel}
        </div>
      )}
    </div>
  )
}

/**
 * The sort: the shared segmented row from `sm` up, a select below it. Only
 * one of the two is displayed at a time, so only one is in the accessibility
 * tree; the links of the row stay in the markup for crawlers either way.
 */
function SortControl({ sort }: { sort: ToolbarSort }) {
  const router = useRouter()
  const selectId = useId()
  const disabled = Boolean(sort.disabled)
  // Links cannot be disabled, so a fixed order is drawn as the buttons.
  const linked = !disabled && sort.options.every(option => option.href !== undefined)

  const choose = (value: string) => {
    const option = sort.options.find(o => o.value === value)
    if (!option) return
    if (option.href !== undefined) router.push(option.href, { scroll: sort.scroll ?? true })
    else sort.onChange?.(value)
  }

  return (
    <>
      <div className="hidden sm:block">
        {linked ? (
          <SegmentedLinks
            label={sort.label}
            options={sort.options}
            active={sort.active}
            hrefFor={value => sort.options.find(o => o.value === value)!.href!}
            scroll={sort.scroll}
          />
        ) : (
          <SegmentedButtons label={sort.label} options={sort.options} active={sort.active} onChange={choose} disabled={disabled} />
        )}
      </div>
      {/* The OS chevron is dropped for the one the Filters button beside it
          draws, so the two read as a pair. */}
      <div className="relative sm:hidden">
        <label htmlFor={selectId} className="sr-only">{sort.label}</label>
        <select
          id={selectId}
          value={sort.active}
          disabled={disabled}
          onChange={e => choose(e.target.value)}
          className={`${toolbarFieldClass('pl-3 pr-8')} appearance-none`}
        >
          {sort.options.map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <Chevron className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
    </>
  )
}
