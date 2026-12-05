'use client'

import { useState, useMemo, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import MasonryGrid, { type TileBadge } from './MasonryGrid'
import { GearBrowseCard } from '@/components/GearCard'
import type { PhotoDay } from '@/lib/profileFeed'
import {
  DEFAULT_PROFILE_VIEW, isFilteredView, parseProfileView, profileViewToQuery,
  type ProfileSort, type ProfileTab, type ProfileView,
} from '@/lib/profileView'
import { formatDate, formatLongDate } from '@/lib/formatDate'
import { BRAND_RED } from '@/lib/constants'
import { canonicalCameraPath, canonicalFilmPath } from '@/lib/seo/slug'
import { plural } from '@/lib/plural'
import UnderlineTabs from './ui/UnderlineTabs'
import EmptyState, { PhotoIcon } from '@/components/ui/EmptyState'
import Button from '@/components/ui/Button'
import ScopedSearch from '@/components/ScopedSearch'
import SectionHeader from '@/components/ui/SectionHeader'
import { AppliedFilterChip } from '@/components/ui/FilterPill'
import GridToolbar from '@/components/GridToolbar'
import { FilterGroups } from '@/components/FilterDisclosure'
import { sectionHeadingClass } from '@/components/ui/PageHeader'
import { pageColumnClass } from '@/components/PageMain'

interface PhotoThumb {
  id: string
  thumbnailPath: string
  blurHash: string | null
}

interface GearItem {
  id: string
  slug: string | null
  name: string
  brand: string | null
  count: number
  imageUrl: string | null
  imageStatus: string
  photos: PhotoThumb[]
  iso?: number | null // films only; the browse card leads a stock's line with it
}

interface Photo {
  id: string
  thumbnailPath: string
  /** Preferred grid source; see MasonryGrid. Gear cards stay on the thumb. */
  mediumPath?: string | null
  width: number
  height: number
  blurHash?: string | null
  liked?: boolean
  _count?: { likes: number }
  createdAt?: string
  cameraId?: string | null
  filmStockId?: string | null
  // Declared because they are forwarded, not because this component reads
  // them: the grid turns these into the tiles' alt text, and a props list that
  // did not mention them is how the server's first page came to be handed over
  // without them.
  caption?: string | null
  filmStock?: { name: string; brand?: string | null; manufacturer?: string | null } | null
  camera?: { name: string; brand?: string | null } | null
  user?: { name?: string | null; username: string } | null
}

interface Props {
  /** First page only; the grid pages the rest through /api/photos. */
  photos: Photo[]
  initialOffset: number | null
  username: string
  /** The photos this viewer can see: public ones, plus private ones for the owner. */
  totalPhotos: number
  /** Per-day counts for the heatmap, aggregated in UTC by the server. */
  photoDays: PhotoDay[]
  /** Daily seed from the server; keeps the featured order stable across renders. */
  featuredSeed: number
  cameraStats: GearItem[]
  filmStats: GearItem[]
  joinedDate?: string
  /** Parsed from the query string by the server, so a shared link opens on it. */
  initialView?: ProfileView
  /** Whether the viewer is looking at their own profile: their empty states offer the next step. */
  isOwn?: boolean
  /** The owner's private and held photos, marked on their tiles. Owner only. */
  tileBadges?: Record<string, TileBadge>
  /** The Albums tab, rendered on the server. */
  albumsPanel: React.ReactNode
  /** Their rolls, each linking to its page. */
  rollsPanel: React.ReactNode
  /** Whether the Rolls and Albums tabs are offered: a visitor is not shown an empty one. */
  showRolls: boolean
  showAlbums: boolean
}

type Sort = ProfileSort

/** Named as every sort on the site names these orders. */
const PROFILE_SORTS: readonly { value: Sort; label: string }[] = [
  { value: 'featured', label: 'Random' },
  { value: 'recent', label: 'Newest' },
  { value: 'popular', label: 'Most liked' },
]

/** The profile's bands share the page column and one vertical rhythm. */
const bandClass = `${pageColumnClass('wide')} py-8 md:py-10`

export default function ProfileTabs({ photos, initialOffset, username, totalPhotos, photoDays, featuredSeed, cameraStats, filmStats, joinedDate, initialView, isOwn = false, tileBadges, albumsPanel, rollsPanel, showRolls, showAlbums }: Props) {
  // The whole view lives in the URL, so it can be linked, reloaded and
  // reversed with the back button. The server hands over the parsed starting
  // point; from then on this is the source of truth and the URL follows it.
  const [view, setView] = useState<ProfileView>(initialView ?? DEFAULT_PROFILE_VIEW)
  const { sort } = view
  // A link to a tab this visitor is not offered opens on Photos.
  const activeTab: ProfileTab =
    (view.tab === 'rolls' && !showRolls) || (view.tab === 'albums' && !showAlbums) ? 'photos' : view.tab

  const applyView = useCallback((next: ProfileView, { replace = false } = {}) => {
    setView(next)
    // Native history rather than router.push: everything here is applied by
    // the client, and a router navigation would additionally re-render the
    // whole profile on the server for a filter it has already handled.
    const url = `${window.location.pathname}${profileViewToQuery(next)}`
    if (replace) window.history.replaceState(null, '', url)
    else window.history.pushState(null, '', url)
  }, [])

  // Back and forward move between views instead of leaving the profile.
  useEffect(() => {
    const onPopState = () => {
      setView(parseProfileView(new URLSearchParams(window.location.search)))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const setActiveTab = useCallback((tab: ProfileTab) => {
    applyView({ ...view, tab })
  }, [applyView, view])

  const setSort = useCallback((next: Sort) => {
    // Replaces rather than pushes: re-sorting the same list is a change of
    // presentation, and stacking it in history makes Back feel broken.
    applyView({ ...view, sort: next }, { replace: true })
  }, [applyView, view])

  // The URL carries ids; the readable name comes from the stats already loaded.
  const gearFilter = useMemo(() => {
    if (view.cameraId) {
      const match = cameraStats.find(c => c.id === view.cameraId)
      return { type: 'camera' as const, id: view.cameraId, name: match?.name ?? 'Camera' }
    }
    if (view.filmStockId) {
      const match = filmStats.find(f => f.id === view.filmStockId)
      return { type: 'film' as const, id: view.filmStockId, name: match?.name ?? 'Film' }
    }
    return null
  }, [view.cameraId, view.filmStockId, cameraStats, filmStats])

  const dayFilter = view.day

  // Sort and filters are query parameters rather than array operations, so
  // the page does not have to hold every photo in order to narrow them. The
  // sorts map onto feed tabs the API already implements: featured is a seeded
  // shuffle, recent is by date, popular by likes.
  const feedTab = sort === 'featured' ? 'random' : sort
  // What the server actually rendered the first page for: this profile, with
  // no gear or day filter applied. Handed to the grid so it can tell whether
  // the page it was given already matches the filter on screen.
  const baseScopeQuery = useMemo(() => `&${new URLSearchParams({ username })}`, [username])
  const scopeQuery = useMemo(() => {
    const params = new URLSearchParams({ username })
    if (gearFilter?.type === 'camera') params.set('cameraId', gearFilter.id)
    if (gearFilter?.type === 'film') params.set('filmStockId', gearFilter.id)
    if (dayFilter) params.set('day', dayFilter)
    return `&${params.toString()}`
  }, [username, gearFilter, dayFilter])

  const [filteredTotal, setFilteredTotal] = useState<number | null>(null)
  const isFiltered = isFilteredView(view)

  function handleGearClick(type: 'camera' | 'film', id: string) {
    const alreadyOn = gearFilter?.type === type && gearFilter.id === id
    applyView({
      ...view,
      tab: 'photos',
      day: null,
      cameraId: alreadyOn || type !== 'camera' ? null : id,
      filmStockId: alreadyOn || type !== 'film' ? null : id,
    })
  }

  function handleDayClick(date: string, count: number) {
    if (count === 0) return
    applyView({
      ...view,
      tab: 'photos',
      day: dayFilter === date ? null : date,
      cameraId: null,
      filmStockId: null,
    })
  }

  const clearFilter = () => applyView({ ...view, day: null, cameraId: null, filmStockId: null })

  const activeFilterLabel = dayFilter
    ? formatLongDate(dayFilter)
    : gearFilter
    ? gearFilter.name
    : null

  const activeFilterType = dayFilter ? 'Day' : gearFilter ? (gearFilter.type === 'camera' ? 'Camera' : 'Film') : undefined

  // The gear this profile can be narrowed to, in the Filters panel. A group
  // that would narrow nothing (one camera on every photo) is left out unless
  // it is the filter in force.
  const gearGroups = [
    { type: 'camera' as const, label: 'Camera', items: cameraStats },
    { type: 'film' as const, label: 'Film', items: filmStats },
  ].filter(group =>
    group.items.length > 1 ||
    group.items.some(item => item.count < totalPhotos) ||
    gearFilter?.type === group.type
  )

  const photoCount = {
    shown: isFiltered && filteredTotal !== null ? filteredTotal : undefined,
    total: totalPhotos,
    noun: { one: 'photo', other: 'photos' },
  }

  // The toolbar every grid has: search, the count, the sort and Filters, with
  // the applied filter as a chip under it.
  const toolbar = (
    <GridToolbar
      search={<ScopedSearch scope={{ user: username }} placeholder="Search photos" />}
      count={photoCount}
      sort={{ label: 'Sort photos', options: PROFILE_SORTS, active: sort, onChange: value => setSort(value as Sort) }}
      chips={activeFilterLabel ? (
        <AppliedFilterChip group={activeFilterType} label={activeFilterLabel} onRemove={clearFilter} />
      ) : undefined}
      filters={gearGroups.length > 0 ? {
        applied: activeFilterLabel ? 1 : 0,
        panel: (
          <FilterGroups
            groups={gearGroups.map(group => ({
              key: `profile-${group.type}`,
              label: group.label,
              choices: group.items.map(item => ({
                value: item.id,
                label: item.name,
                active: gearFilter?.type === group.type && gearFilter.id === item.id,
                count: item.count,
                onSelect: () => handleGearClick(group.type, item.id),
              })),
            }))}
          />
        ),
      } : undefined}
    />
  )

  const tabs = [
    { key: 'photos' as const, label: 'Photos' },
    ...(showRolls ? [{ key: 'rolls' as const, label: 'Rolls' }] : []),
    ...(showAlbums ? [{ key: 'albums' as const, label: 'Albums' }] : []),
    { key: 'stats' as const, label: 'Stats' },
  ]

  return (
    <>
      {/* Stuck under the header, whose bar is 4rem below the safe area. */}
      <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 bg-page">
        <div className={pageColumnClass('wide')}>
          <UnderlineTabs
            label="Profile sections"
            className=""
            tabs={tabs.map(tab => ({
              key: tab.key,
              label: tab.label,
              current: activeTab === tab.key,
              onSelect: () => setActiveTab(tab.key),
            }))}
          />
        </div>
      </div>

      {activeTab === 'photos' && (
        <div className={bandClass}>
          {totalPhotos > 0 && toolbar}
          <MasonryGrid
            initialPhotos={photos}
            initialOffset={initialOffset}
            tab={feedTab}
            seed={sort === 'featured' ? featuredSeed : undefined}
            scopeQuery={scopeQuery}
            initialScopeQuery={baseScopeQuery}
            onTotalChange={setFilteredTotal}
            tileBadges={tileBadges}
            emptyMessage={
              isFiltered
                ? 'Nothing matches'
                : isOwn
                  ? 'You have not uploaded any photos yet'
                  : `No photos from @${username} yet`
            }
            emptyLink={!isFiltered && isOwn ? { href: '/upload', text: 'Upload photos' } : undefined}
            emptyActions={isFiltered ? (
              <Button variant="outline" size="sm" onClick={clearFilter}>Clear filters</Button>
            ) : undefined}
          />
        </div>
      )}

      {activeTab === 'rolls' && <div className={bandClass}>{rollsPanel}</div>}

      {activeTab === 'albums' && <div className={bandClass}>{albumsPanel}</div>}

      {activeTab === 'stats' && (
        <StatsPanel
          totalPhotos={totalPhotos}
          photoDays={photoDays}
          cameraStats={cameraStats}
          filmStats={filmStats}
          onDayClick={handleDayClick}
          joinedDate={joinedDate}
          isOwn={isOwn}
        />
      )}
    </>
  )
}

// ─── Heatmap ──────────────────────────────────────────────────────────────────

/**
 * Built from server-side per-day counts.
 *
 * The counts used to be derived here from every photo, keyed by the viewer's
 * local date while the squares were labeled with UTC dates — so the same
 * profile drew differently in different timezones and, near midnight, a square
 * disagreed with its own tooltip. Both sides are UTC now.
 */
function buildHeatmap(photoDays: PhotoDay[]) {
  const counts = new Map<string, number>(photoDays.map(d => [d.date, d.count]))

  // Every step is UTC, because every key is.
  //
  // The comment above says both sides are UTC, and the counts are: getPhotoDays
  // buckets by UTC day and walks back to the preceding Sunday with getUTCDay.
  // This function then walked the grid with the *local* getters while labeling
  // each square with toISOString, which is UTC. Two things fell out of that.
  //
  // Anywhere but UTC the Sunday alignment was computed against a different day
  // from the one being written into the square, so the weekday rows could sit
  // one day out and a photo taken on a Monday appeared under Sunday.
  //
  // And because the grid depended on the renderer's timezone, the server's
  // markup and the browser's first render disagreed for every reader outside
  // the server's zone, which is a hydration mismatch across the whole heatmap.
  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  start.setUTCFullYear(start.getUTCFullYear() - 1)
  start.setUTCDate(start.getUTCDate() - start.getUTCDay()) // align to Sunday

  const weeks: Array<Array<{ date: string; count: number }>> = []
  const cur = new Date(start)
  for (let w = 0; w < 53; w++) {
    const week: Array<{ date: string; count: number }> = []
    for (let d = 0; d < 7; d++) {
      const iso = cur.toISOString().split('T')[0]
      week.push({ date: iso, count: counts.get(iso) ?? 0 })
      cur.setUTCDate(cur.getUTCDate() + 1)
    }
    weeks.push(week)
  }
  const max = Math.max(...Array.from(counts.values()), 1)
  return { weeks, max, counts }
}

const GAP = 3
const MIN_CELL = 14

function heatStyle(count: number, max: number): React.CSSProperties {
  if (count === 0) return { backgroundColor: '#1a1a1a' }
  const r = count / max
  if (r <= 0.25) return { backgroundColor: '#4a0e0e' }
  if (r <= 0.5)  return { backgroundColor: '#7a1a1a' }
  if (r <= 0.75) return { backgroundColor: '#b02525' }
  return { backgroundColor: BRAND_RED }
}

/** `date` is a UTC day ("2026-09-03"), the shape buildHeatmap keys its squares by. */
function formatTooltip(date: string, count: number): string {
  if (count === 0) return formatDate(date)
  return `${plural(count, 'photo')} on ${formatLongDate(date)}`
}

/**
 * A label for each month, at the column where it starts.
 *
 * The first month is usually only a week or two of the grid, and its label
 * ran into the next one ("Nov" over "Dec"). A label that would sit closer
 * than `minCols` to the next is dropped, so the partial month gives way to
 * the whole one after it.
 */
function getMonthLabels(weeks: ReturnType<typeof buildHeatmap>['weeks'], minCols: number) {
  const labels: Array<{ label: string; col: number; isYear: boolean }> = []
  let lastMonth = -1
  weeks.forEach((week, i) => {
    // A UTC day, read in UTC like every other date on the site.
    const d = new Date(week[0].date)
    const m = d.getUTCMonth()
    if (m !== lastMonth) {
      const isJan = m === 0
      const previous = labels[labels.length - 1]
      if (previous && i - previous.col < minCols) labels.pop()
      labels.push({
        label: isJan
          ? String(d.getUTCFullYear())
          : ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m],
        col: i,
        isYear: isJan
      })
      lastMonth = m
    }
  })
  return labels
}

/** The widest month label ("2026") at text-xs, with a gap after it. */
const MONTH_LABEL_WIDTH = 32

function ActivityHeatmap({ photoDays, onDayClick, joinedDate }: {
  photoDays: PhotoDay[]
  onDayClick?: (date: string, count: number) => void
  joinedDate?: string
}) {
  const { weeks, max, counts } = useMemo(() => buildHeatmap(photoDays), [photoDays])
  const containerRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  // Null until measured. Rendering at a guessed size and correcting afterwards
  // is what made the grid visibly jump when the stats tab opened.
  const [cellSize, setCellSize] = useState<number | null>(null)
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const compute = () => {
      const w = el.clientWidth
      // Zero while the panel is still being laid out — this section mounts when
      // the stats tab is opened. Measuring then would clamp to MIN_CELL, paint,
      // and jump once ResizeObserver reported the real width, so wait instead.
      if (w === 0) return
      // 32px day-labels + 4px gap = 36px offset; 52 internal gaps between 53 columns
      const computed = Math.floor((w - 36 - 52 * GAP) / 53)
      const next = Math.max(MIN_CELL, computed)
      setCellSize(prev => (prev === next ? prev : next))
    }
    compute()
    const obs = new ResizeObserver(compute)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const colW = (cellSize ?? MIN_CELL) + GAP
  const needsScroll = cellSize === MIN_CELL
  const monthLabels = useMemo(() => getMonthLabels(weeks, Math.ceil(MONTH_LABEL_WIDTH / colW)), [weeks, colW])

  // On a phone the year is wider than the screen. It opens on the newest
  // weeks, which are the ones anybody looks for, rather than on last year's;
  // the faded left edge says there is more before them.
  useEffect(() => {
    const scroller = gridRef.current?.parentElement
    if (needsScroll && scroller) scroller.scrollLeft = scroller.scrollWidth
  }, [needsScroll, cellSize])
  // Seven rows plus their gaps, so the panel does not resize under the reader
  // in the rare frame before a width is available.
  const reservedHeight = 7 * (MIN_CELL + GAP)

  // Summed from the same aggregate the squares are drawn from, so the caption
  // and the grid can never disagree.
  const yearCount = useMemo(
    () => photoDays.reduce((sum, day) => sum + day.count, 0),
    [photoDays]
  )

  const totalDaysActive = useMemo(() => counts.size, [counts])

  return (
    <section ref={containerRef}>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-y-2">
        <div>
          <h2 className={sectionHeadingClass}>Upload activity</h2>
          <p className="text-neutral-500 text-sm mt-1">
            {plural(yearCount, 'photo')} across {plural(totalDaysActive, 'day')} in the last 12 months
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-neutral-500">Less</span>
          {[0, 0.25, 0.5, 0.75, 1].map(r => (
            <div
              key={r}
              style={{
                width: cellSize ?? MIN_CELL,
                height: cellSize ?? MIN_CELL,
                visibility: cellSize === null ? 'hidden' : 'visible',
                ...heatStyle(r === 0 ? 0 : r, 1),
              }}
            />
          ))}
          <span className="text-xs text-neutral-500">More</span>
        </div>
      </div>

      {/* grid, scrollable only when cells are at minimum size (small screens).
          The weekday column stays put and the edge fades where there is more.
          Held back until the container has been measured; the height is
          reserved meanwhile so the panel does not resize under the reader. */}
      {cellSize === null ? (
        <div style={{ minHeight: reservedHeight }} />
      ) : (
        <HeatmapScroller scroll={needsScroll}>
        <div ref={gridRef} style={{ display: 'inline-block', minWidth: needsScroll ? 53 * colW + 36 : undefined }}>
          {/* Month labels */}
          <div className="relative mb-1" style={{ height: 16, marginLeft: 36 }}>
            {monthLabels.map(({ label, col, isYear }) => (
              <span
                key={col}
                className={`absolute whitespace-nowrap text-xs font-medium ${isYear ? 'text-neutral-400' : 'text-neutral-500'}`}
                style={{ left: col * colW }}
              >
                {label}
              </span>
            ))}
          </div>

          <div className="flex" style={{ gap: GAP }}>
            {/* Day labels */}
            {/* Sticky on a phone, so the rows keep their names while the
                months scroll under them. */}
            <div className="sticky left-0 z-10 flex shrink-0 flex-col bg-page" style={{ gap: GAP, width: 32 }}>
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d, i) => (
                <div
                  key={d}
                  className="text-xs text-neutral-500 flex items-center justify-end pr-1"
                  style={{ height: cellSize ?? MIN_CELL, visibility: i % 2 === 0 ? 'hidden' : 'visible' }}
                >
                  {d}
                </div>
              ))}
            </div>

            {/* Week columns */}
            <div className="flex" style={{ gap: GAP }}>
              {weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col" style={{ gap: GAP }}>
                  {week.map(({ date, count }) => {
                    const isJoinDay = joinedDate === date
                    const tooltipText = isJoinDay
                      ? (count > 0 ? `${formatTooltip(date, count)} · Joined AvoidXray` : 'Joined AvoidXray')
                      : formatTooltip(date, count)
                    const cellStyle = isJoinDay && count === 0
                      ? { backgroundColor: BRAND_RED }
                      : heatStyle(count, max)
                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => onDayClick?.(date, count)}
                        disabled={count === 0 && !isJoinDay}
                        // The cell is a colored square and nothing else, so
                        // without this the heatmap was several hundred buttons
                        // a screen reader could only announce as "button". The
                        // label is the same sentence the tooltip shows.
                        aria-label={tooltipText}
                        onMouseEnter={e => setTooltip({ text: tooltipText, x: e.clientX, y: e.clientY })}
                        onMouseMove={e => setTooltip(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null)}
                        onMouseLeave={() => setTooltip(null)}
                        // The tooltip was mouse-only, so tabbing across the
                        // heatmap told you nothing about the cell you were on.
                        // Positioned from the element rather than the pointer,
                        // since a keyboard has no coordinates.
                        onFocus={e => {
                          const box = e.currentTarget.getBoundingClientRect()
                          setTooltip({ text: tooltipText, x: box.left + box.width / 2, y: box.top })
                        }}
                        onBlur={() => setTooltip(null)}
                        className={`relative transition-all disabled:cursor-default
                                    focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1
                                    focus-visible:outline-white ${
                          count > 0 ? 'hover:brightness-125 cursor-pointer' : 'cursor-default'
                        }`}
                        style={{ width: cellSize, height: cellSize, ...cellStyle }}
                      >
                        {isJoinDay && (
                          <svg viewBox="0 0 24 24" fill="white" className="absolute inset-0 w-full h-full p-[2px] opacity-90" aria-hidden>
                            <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
                          </svg>
                        )}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
        </HeatmapScroller>
      )}

      {/* fixed-position tooltip — never clipped by overflow containers */}
      {tooltip && (
        <div
          className="fixed z-[9999] pointer-events-none px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 text-xs text-white whitespace-nowrap shadow-xl"
          style={{ left: tooltip.x + 14, top: tooltip.y - 42 }}
        >
          {tooltip.text}
        </div>
      )}
    </section>
  )
}

/**
 * A scroller where the grid is wider than its column, a plain box where it
 * fits. Not TabScroller: its fade is a mask over the whole row, which would
 * also fade the sticky weekday column. Here the fades are drawn in the page
 * color beside that column, and the strip above it is covered so the month
 * names do not slide over the empty corner.
 */
function HeatmapScroller({ scroll, children }: { scroll: boolean; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  useEffect(() => {
    const el = row.current
    if (!scroll || !el) return
    const measure = () => setEdges({
      start: el.scrollLeft > 1,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    })
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    return () => { el.removeEventListener('scroll', measure); resize.disconnect() }
  }, [scroll])

  if (!scroll) return <div>{children}</div>
  return (
    <div className="relative">
      <div ref={row} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
      {/* 36px: the weekday column and its gap. */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-9 bg-page" />
      {edges.start && (
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-9 z-[5] w-6 bg-gradient-to-r from-page to-transparent" />
      )}
      {edges.end && (
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-6 bg-gradient-to-l from-page to-transparent" />
      )}
    </div>
  )
}

// ─── Stats Panel ──────────────────────────────────────────────────────────────

function StatsPanel({ totalPhotos, photoDays, cameraStats, filmStats, onDayClick, joinedDate, isOwn }: {
  totalPhotos: number
  photoDays: PhotoDay[]
  cameraStats: GearItem[]
  filmStats: GearItem[]
  onDayClick: (date: string, count: number) => void
  joinedDate?: string
  isOwn: boolean
}) {
  // Every number in this panel is derived from photographs, so with none the
  // whole thing draws itself as evidence of nothing: zeros in the largest
  // type on the page, over 371 dead squares. That reads as a panel that failed
  // to load rather than an account that has not uploaded yet.
  if (totalPhotos === 0) {
    return (
      <div className={bandClass}>
        <EmptyState
          icon={<PhotoIcon />}
          message="No stats yet"
          action={isOwn ? { href: '/upload', label: 'Upload photos' } : undefined}
        />
      </div>
    )
  }

  return (
    <div className={`${bandClass} space-y-14`}>
      {/* No row of totals: the photo and like counts are in the header above,
          and a Cameras and a Films tile half filled a row only to repeat the
          two sections below, whose cards are the count. */}
      <ActivityHeatmap photoDays={photoDays} onDayClick={onDayClick} joinedDate={joinedDate} />

      {/* Links to each camera's and film's own page, as these cards are
          everywhere else. Narrowing this profile's photos by them is in the
          Photos tab's Filters. */}
      {cameraStats.length > 0 && (
        <section>
          <SectionHeader title="Cameras" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cameraStats.map((cam, cardIndex) => (
              <GearBrowseCard
                key={cam.id}
                kind="camera"
                gear={cam}
                href={canonicalCameraPath(cam)}
                previews={cam.photos}
                photoCount={cam.count}
                cardIndex={cardIndex}
                // h3: these sit under the section heading above them.
                as="h3"
              />
            ))}
          </div>
        </section>
      )}

      {filmStats.length > 0 && (
        <section>
          <SectionHeader title="Films" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filmStats.map((film, cardIndex) => (
              <GearBrowseCard
                key={film.id}
                kind="film"
                gear={film}
                href={canonicalFilmPath(film)}
                previews={film.photos}
                photoCount={film.count}
                cardIndex={cardIndex}
                as="h3"
              />
            ))}
          </div>
        </section>
      )}

      {/* Advice for the owner; a visitor is shown nothing in its place. */}
      {isOwn && cameraStats.length === 0 && filmStats.length === 0 && (
        <EmptyState size="compact" message="Add a camera and film to your photos to see them here" />
      )}
    </div>
  )
}
