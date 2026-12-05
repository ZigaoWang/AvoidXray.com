import Link from 'next/link'
import type { ReactNode } from 'react'
import { AppliedFilterChip } from '@/components/ui/FilterPill'
import { touchHeight } from '@/components/ui/touch'
import { FilterGroups } from '@/components/FilterDisclosure'
import GridToolbar from '@/components/GridToolbar'
import { focusRing } from '@/components/ui/focus'

/**
 * Browse filters for a catalog index.
 *
 * Links rather than a client component: the filter state belongs in the URL so
 * a filtered view can be shared, revisited and returned to with the back
 * button. It also keeps the page it sits on server-rendered.
 *
 * Filters and the sort are separate controls. The sort used to be the first
 * row of chips, styled and labeled like a filter, so the bar read as four ways
 * to narrow the list when one of them narrowed nothing. It now sits with the
 * result count above the grid, where the order of what follows is decided.
 *
 * The chip rows are folded behind a Filters button. Open, they took four rows
 * above the first card on every visit, for a control most visits never touch.
 * What is applied stays visible under the toolbar either way. The row itself
 * is GridToolbar, the one every grid uses.
 */

export interface FilterGroup {
  /** Query parameter this group writes, e.g. "process" or "type". */
  key: string
  /** Shown before the chips, e.g. "Process". */
  label: string
  /** Every value that may appear, in the order they should be shown. */
  values: readonly string[]
  /**
   * What pressing each value would show, with the other filters applied.
   *
   * A value counted at zero is shown, dimmed with its 0, but cannot be
   * pressed: hiding it would move every chip after it each time a filter
   * changed.
   */
  counts: Record<string, number>
  /**
   * Reader-facing text for each value, where the stored value is not it.
   *
   * The camera group filters on enum members, so without this the chips read
   * COMPACT and RANGEFINDER. Values with no entry fall back to themselves.
   */
  labels?: Record<string, string>
}

export interface SortControl {
  key: string
  values: readonly string[]
  labels: Record<string, string>
  /** The order in force when the parameter is absent. */
  defaultValue: string
}

export default function BrowseFilters({
  basePath,
  groups,
  sort,
  active,
  shown,
  total,
  noun,
  keep = {},
  search,
}: {
  /** Where the links point, e.g. "/films". */
  basePath: string
  groups: FilterGroup[]
  sort: SortControl
  /** The currently applied value per parameter, filters and sort alike. */
  active: Record<string, string | undefined>
  /** Records on the page after filtering, and in the catalog before it. */
  shown: number
  total: number
  noun: { one: string; other: string }
  /** Parameters every link carries unchanged, such as a search's query. */
  keep?: Record<string, string>
  /** A search box over the same records, first in the toolbar. */
  search?: ReactNode
}) {
  const keys = [...groups.map(g => g.key), sort.key]
  const href = (changes: Record<string, string>) => {
    const params = new URLSearchParams(keep)
    for (const key of keys) {
      const next = key in changes ? changes[key] : active[key]
      if (next) params.set(key, next)
    }
    const query = params.toString()
    return query ? `${basePath}?${query}` : basePath
  }

  // A group with one option narrows nothing, so it is not a choice worth
  // showing, unless it is applied: every camera is 35mm, and /cameras?format=35mm
  // otherwise kept a filter in force with no chip to show it or take it off.
  const usable = groups.filter(group => group.values.length > 1 || active[group.key])
  const filtered = usable.some(group => active[group.key])
  const currentSort = active[sort.key] ?? sort.defaultValue

  // An applied chip is a state, not an invitation, lit the way every other
  // selected control here is lit rather than in brand red.
  const appliedGroups = usable.filter(group => active[group.key])

  const chips = appliedGroups.length > 0 && (
    <>
      {appliedGroups.map(group => {
        const value = active[group.key]!
        const label = group.labels?.[value] ?? value
        return (
          <AppliedFilterChip
            key={group.key}
            group={group.label}
            label={label}
            href={href({ [group.key]: '' })}
            inset
          />
        )
      })}
      {/* Only for two or more: a single filter is taken off by its own chip. */}
      {appliedGroups.length > 1 && (
        <Link
          href={href(Object.fromEntries(usable.map(g => [g.key, ''])))}
          className={`inline-flex h-9 items-center text-[13px] text-neutral-400 underline underline-offset-4 hover:text-white ${touchHeight} ${focusRing}`}
        >
          Clear filters
        </Link>
      )}
    </>
  )

  return (
    <GridToolbar
      search={search}
      count={{ shown: filtered ? shown : undefined, total, noun }}
      // The default order is the absence of the parameter, so the plain URL
      // stays the canonical one.
      sort={{
        label: 'Sort',
        active: currentSort,
        options: sort.values.map(value => ({
          value,
          label: sort.labels[value] ?? value,
          href: href({ [sort.key]: value === sort.defaultValue ? '' : value }),
        })),
      }}
      // Nothing to choose between: no button that opens an empty panel.
      filters={usable.length > 0 ? {
        applied: appliedGroups.length,
        panel: (
          <FilterGroups
            groups={usable.map(group => ({
              key: group.key,
              label: group.label,
              choices: group.values.map(value => {
                const isActive = active[group.key] === value
                return {
                  value,
                  label: group.labels?.[value] ?? value,
                  active: isActive,
                  count: group.counts[value] ?? 0,
                  // Pressing the applied chip clears it.
                  href: href({ [group.key]: isActive ? '' : value }),
                }
              }),
            }))}
          />
        ),
      } : undefined}
      chips={chips || undefined}
    />
  )
}
