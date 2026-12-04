'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Pager from '@/components/ui/Pager'
import Image from 'next/image'
import { blurPlaceholder } from '@/lib/blurhash'
import Button from '@/components/ui/Button'
import EmptyState, { PhotoIcon } from '@/components/ui/EmptyState'
import SectionError from '@/components/ui/SectionError'
import Badge from '@/components/ui/Badge'
import FilterPill, { AppliedFilterChip } from '@/components/ui/FilterPill'
import { fieldClass, toolbarFieldClass } from '@/components/ui/Field'
import FieldLabel, { FieldCaption } from '@/components/ui/FieldLabel'
import { ThumbGridSkeleton } from '@/components/ui/Skeleton'
import Combobox from '@/components/Combobox'
import GridToolbar from '@/components/GridToolbar'
import { useCatalog } from '@/components/useCatalog'
import SelectableTile, { TILE_GRID } from '@/components/SelectableTile'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'

export interface BrowserPhoto {
  id: string
  thumbnailPath: string
  caption: string | null
  /** The photograph's real proportions, so a tile can be its real shape. */
  width?: number | null
  height?: number | null
  blurHash?: string | null
  uploadComplete?: boolean
  visibility?: 'PUBLIC' | 'PRIVATE'
  /** The automatic nudity check (vision/worker.ts). Anything but CLEAR is hidden from everyone else. */
  screening?: 'PENDING' | 'CLEAR' | 'HELD' | 'REJECTED'
  takenDate?: string | null
  cameraId?: string | null
  filmStockId?: string | null
  /** The roll this photo is in, if any. A camera or film change can take it out. */
  rollId?: string | null
  camera?: { name: string; brand?: string | null } | null
  filmStock?: { name: string; brand?: string | null } | null
}

type Facet = { id: string; name: string; count: number }
type Facets = { cameras: Facet[]; films: Facet[]; years: { year: number; count: number }[] }

/**
 * A catalog row as the shared picker wants it, pictures and aliases included.
 *
 * The facets say which camera and film this account has shot; the catalog
 * says what each one looks like. A filter offers only what somebody has used,
 * and looks like every other place on the site where one is chosen.
 */
type GearOption = {
  id: string
  name: string
  brand?: string | null
  manufacturer?: string | null
  imageUrl?: string | null
  aliases?: string[]
}

/** The row that puts a filter back to "everything". Combobox cannot clear itself. */
const anyOf = (label: string): GearOption => ({ id: '', name: label })

const PAGE_SIZE = 60

/** The states only the owner sees. One at a time, and pressing a lit one puts it back. */
const STATES = [
  { value: 'untagged', label: 'No camera or film' },
  { value: 'drafts', label: 'Not finished' },
  { value: 'private', label: 'Private' },
] as const

const SORTS = [
  { value: 'uploaded', label: 'Newest' },
  { value: 'taken', label: 'Date taken' },
  { value: 'oldest', label: 'Oldest' },
] as const

/** Everything that decides which photos are on screen. */
interface Query {
  search: string
  state: string
  cameraId: string
  filmStockId: string
  year: string
  sort: string
}

const EMPTY: Query = { search: '', state: '', cameraId: '', filmStockId: '', year: '', sort: 'uploaded' }

/**
 * The view as Your photos writes it into the address. Short names, and the
 * defaults left out, so the plain /manage is the plain view.
 */
const URL_KEYS = { search: 'q', state: 'show', cameraId: 'camera', filmStockId: 'film', year: 'year', sort: 'sort' } as const

function readView(params: URLSearchParams): { query: Query; page: number } {
  const query = { ...EMPTY }
  for (const [field, key] of Object.entries(URL_KEYS) as [keyof Query, string][]) {
    const value = params.get(key)?.trim()
    if (value) query[field] = value
  }
  if (!SORTS.some(sort => sort.value === query.sort)) query.sort = EMPTY.sort
  if (!STATES.some(state => state.value === query.state)) query.state = ''
  const page = Number(params.get('page'))
  return { query, page: Number.isInteger(page) && page > 1 ? page : 1 }
}

function writeView(query: Query, page: number): string {
  const params = new URLSearchParams()
  for (const [field, key] of Object.entries(URL_KEYS) as [keyof Query, string][]) {
    if (query[field] && query[field] !== EMPTY[field]) params.set(key, query[field])
  }
  if (page > 1) params.set('page', String(page))
  const search = params.toString()
  return search ? `?${search}` : ''
}

/** What the footer of the grid is told about the selection. */
export interface BrowserContext {
  selected: Set<string>
  photoOf: (id: string) => BrowserPhoto | undefined
}

/**
 * Browsing and selecting your own photos. One surface with two uses, chosen
 * by `mode`:
 *
 * - `manage` is Your photos. A tap opens the photo, the checkbox in a tile's
 *   corner selects it, and once anything is selected a tap toggles. Tiles
 *   mark what only the owner can see (Private, Not finished, Waiting for
 *   review), and the filters include those states.
 * - `pick` is the album form. Opening a photo would leave the form, so the
 *   whole tile selects and nothing on it links anywhere, the empty state
 *   included.
 *
 * Three things hold in both:
 *
 * A selection outlives the view. It is held by id and the photos behind it
 * are remembered, so a selection gathered across four pages and two searches
 * still resolves to tiles.
 *
 * Camera, film and year filters come from what this account has shot.
 *
 * Select all means all. It asks the server for every id the current view
 * matches, not only the page on screen.
 */
export default function PhotoBrowser({
  mode,
  selected,
  onSelectedChange,
  pinned = [],
  refreshToken = 0,
  onSeen,
  footer,
}: {
  mode: 'manage' | 'pick'
  selected: Set<string>
  onSelectedChange: (next: Set<string>) => void
  /**
   * Photos that must stay reachable however the browsing is paged or searched:
   * an album's current members, which the album's own response carries.
   */
  pinned?: BrowserPhoto[]
  /**
   * Bumped by the parent when it has changed the photos underneath. A token
   * and not a remount, which would throw away the filters, the page and the
   * search along with the stale list.
   */
  refreshToken?: number
  /**
   * Every photo this has put on screen, for a parent that renders its own view
   * of the selection, such as the album's own grid.
   */
  onSeen?: (seen: Record<string, BrowserPhoto>) => void
  /** Rendered under the grid, given what is selected and what is known about it. */
  footer?: (context: BrowserContext) => React.ReactNode
}) {
  const { toast } = useToast()
  const managing = mode === 'manage'
  const fid = useId()

  const [query, setQuery] = useState<Query>(EMPTY)
  const [searchInput, setSearchInput] = useState('')
  const [page, setPage] = useState(1)
  /**
   * Your photos keeps its view in the address, so Back from a photo and a
   * reload come back to the same page, order, search and filters. Read once
   * after mount, since the server render cannot see it, and nothing loads
   * until it has been read. The album form has an address of its own to keep.
   */
  const [ready, setReady] = useState(!managing)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!managing) return
    const fromUrl = readView(new URLSearchParams(window.location.search))
    setQuery(fromUrl.query)
    setSearchInput(fromUrl.query.search)
    setPage(fromUrl.page)
    setReady(true)
  }, [managing])

  useEffect(() => {
    if (!managing || !ready) return
    const search = writeView(query, page)
    const url = `${window.location.pathname}${search}${window.location.hash}`
    // Replaced, not pushed: Back leaves Your photos rather than stepping
    // through every filter tried. No scroll, no server round trip.
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', url)
    }
  }, [managing, ready, query, page])

  const [photos, setPhotos] = useState<BrowserPhoto[]>([])
  const [total, setTotal] = useState(0)
  const [facets, setFacets] = useState<Facets | null>(null)
  const [loadedCatalog, , catalogFailed, retryCatalog] = useCatalog()
  const catalog: { cameras: GearOption[]; films: GearOption[] } = useMemo(
    () => ({ cameras: loadedCatalog?.cameras ?? [], films: loadedCatalog?.films ?? [] }),
    [loadedCatalog],
  )
  const [loading, setLoading] = useState(true)
  /** False until one page has arrived, which is when the skeleton gives way. */
  const [loaded, setLoaded] = useState(false)
  /** Why the last load failed. Shown in place of the grid, never as an empty account. */
  const [error, setError] = useState<string | null>(null)
  const [selectingAll, setSelectingAll] = useState(false)

  /**
   * Every photo this browser has put on screen, by id. A selection is a set of
   * ids, and whatever acts on it has to be able to show what is in it. It
   * only grows.
   */
  const [seen, setSeen] = useState<Record<string, BrowserPhoto>>({})

  const requestId = useRef(0)
  /** The id last clicked, so a shift-click can extend from it after a re-order. */
  const anchor = useRef<string | null>(null)

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort: query.sort })
    if (query.search) p.set('search', query.search)
    if (query.state) p.set('filter', query.state)
    if (query.cameraId) p.set('cameraId', query.cameraId)
    if (query.filmStockId) p.set('filmStockId', query.filmStockId)
    if (query.year) p.set('year', query.year)
    return p
  }, [page, query])

  const load = useCallback(async () => {
    if (!ready) return
    const id = ++requestId.current
    setLoading(true)
    try {
      const wantFacets = !facets
      const res = await fetch(`/api/photos/mine?${params}${wantFacets ? '&facets=1' : ''}`)
      if (id !== requestId.current) return
      if (!res.ok) {
        const message = await apiErrorMessage(res, 'Could not load your photos')
        if (id === requestId.current) setError(message)
        return
      }
      const data = await res.json()
      // Reading the body is another await, so the check is repeated: a page
      // that arrived first but parsed slowly could otherwise overwrite the
      // newer one that had already been applied.
      if (id !== requestId.current) return
      const list: BrowserPhoto[] = Array.isArray(data?.photos) ? data.photos : []
      setPhotos(list)
      setTotal(data?.total ?? 0)
      setError(null)
      setLoaded(true)
      if (data?.facets) setFacets(data.facets)
      setSeen(prev => {
        const next = { ...prev }
        for (const p of list) next[p.id] = p
        return next
      })
    } catch {
      if (id === requestId.current) setError('Could not reach the server. Your photos are still there.')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
    // `facets` is read to decide whether to ask for them and must not re-run
    // this when they arrive; everything else that decides the request is in
    // `params`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, refreshToken, ready])

  useEffect(() => { load() }, [load])

  /** Only what this account has used, described the way the catalog describes it. */
  const owned = useMemo(() => {
    const pick = (facet: Facet[], rows: GearOption[], anyLabel: string) => {
      const options = facet.flatMap(f => {
        const found = rows.find(r => r.id === f.id)
        return found ? [found] : []
      })
      return options.length > 1 ? [anyOf(anyLabel), ...options] : []
    }
    return {
      cameras: pick(facets?.cameras ?? [], catalog.cameras, 'Any camera'),
      films: pick(facets?.films ?? [], catalog.films, 'Any film'),
    }
  }, [facets, catalog])
  const years = (facets?.years.length ?? 0) > 1 ? facets!.years : []
  /**
   * The camera and film filters are drawn from the catalog. When it could not
   * load they would vanish without a word, so the panel says so instead.
   */
  const catalogMissing = catalogFailed && ((facets?.cameras.length ?? 0) > 1 || (facets?.films.length ?? 0) > 1)

  // Only a change to the words goes back to page one. This ran on mount too,
  // which would have thrown away a page restored from the address.
  useEffect(() => {
    if (searchInput === query.search) return
    const t = setTimeout(() => {
      setQuery(q => ({ ...q, search: searchInput }))
      setPage(1)
    }, 350)
    return () => clearTimeout(t)
  }, [searchInput, query.search])

  // The pinned photos are resolvable from the first render, before any page has
  // been fetched, so an album's own members always have a tile.
  useEffect(() => {
    if (!pinned.length) return
    setSeen(prev => {
      const next = { ...prev }
      for (const p of pinned) if (!next[p.id]) next[p.id] = p
      return next
    })
  }, [pinned])

  const change = (part: Partial<Query>) => {
    setQuery(q => ({ ...q, ...part }))
    setPage(1)
  }

  const photoOf = useCallback((id: string) => seen[id], [seen])

  // Handed up after the render that set it, not during one.
  useEffect(() => { onSeen?.(seen) }, [seen, onSeen])

  const toggle = (index: number, shiftKey: boolean) => {
    const photo = photos[index]
    const next = new Set(selected)

    // Shift extends from the last click. Anchored by id and not by position,
    // so re-sorting or filtering between two clicks cannot make it extend from
    // whatever occupies that slot now.
    const from = anchor.current === null ? -1 : photos.findIndex(p => p.id === anchor.current)
    if (shiftKey && from !== -1) {
      const [a, b] = [from, index].sort((x, y) => x - y)
      const selecting = !selected.has(photo.id)
      for (let i = a; i <= b; i++) {
        if (selecting) next.add(photos[i].id)
        else next.delete(photos[i].id)
      }
    } else if (next.has(photo.id)) {
      next.delete(photo.id)
    } else {
      next.add(photo.id)
    }

    anchor.current = photo.id
    onSelectedChange(next)
  }

  /**
   * Every photo this view matches, not every photo on this page. The server
   * answers with the ids because the browser cannot: the view is paged.
   */
  const selectAllMatching = async () => {
    setSelectingAll(true)
    try {
      // The album form draws every selected photo, so it asks for the
      // thumbnails of the ones on pages it has not fetched.
      const res = await fetch(`/api/photos/mine?${params}&idsOnly=1${managing ? '' : '&thumbs=1'}`)
      if (!res.ok) { toast(await apiErrorMessage(res, 'Could not select them all'), 'error'); return }
      const data = await res.json()
      const ids: string[] = Array.isArray(data?.ids) ? data.ids : []
      if (Array.isArray(data?.photos)) {
        const more: BrowserPhoto[] = data.photos
        setSeen(prev => {
          const next = { ...prev }
          for (const p of more) if (!next[p.id]) next[p.id] = p
          return next
        })
      }
      onSelectedChange(new Set([...selected, ...ids]))
      if (data?.truncated) {
        toast(`Selected the first ${ids.length.toLocaleString('en-US')}. Use the filters to reach the rest.`, 'info')
      }
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setSelectingAll(false)
    }
  }

  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))

  /** The filters in force, each with the words on its chip and how to take it off. */
  const applied = [
    query.cameraId && {
      key: 'camera', group: 'Camera',
      label: owned.cameras.find(c => c.id === query.cameraId)?.name ?? 'Chosen',
      remove: () => change({ cameraId: '' }),
    },
    query.filmStockId && {
      key: 'film', group: 'Film',
      label: owned.films.find(f => f.id === query.filmStockId)?.name ?? 'Chosen',
      remove: () => change({ filmStockId: '' }),
    },
    query.year && { key: 'year', group: 'Year', label: query.year, remove: () => change({ year: '' }) },
    query.state && {
      key: 'state', group: undefined,
      label: STATES.find(s => s.value === query.state)?.label ?? query.state,
      remove: () => change({ state: '' }),
    },
  ].filter((chip): chip is { key: string; group: string | undefined; label: string; remove: () => void } => Boolean(chip))

  const narrowed = applied.length > 0 || Boolean(query.search)
  const clearFilters = () => change({ state: '', cameraId: '', filmStockId: '', year: '' })
  const clearEverything = () => { setSearchInput(''); setQuery({ ...EMPTY, sort: query.sort }); setPage(1) }

  const hasFilters = managing || catalogMissing || owned.cameras.length > 0 || owned.films.length > 0 || years.length > 0
  const selecting = selected.size > 0

  const goToPage = (next: number) => {
    setPage(next)
    // The pager is under the grid, so the next page would otherwise open at
    // its bottom. Back to the toolbar, unless it is already in view below
    // the sticky header.
    const el = rootRef.current
    if (el && el.getBoundingClientRect().top < 80) el.scrollIntoView({ block: 'start' })
  }

  return (
    // scroll-mt clears the sticky header when a page change scrolls here.
    <div ref={rootRef} className="scroll-mt-[calc(5rem+env(safe-area-inset-top))]">
      <GridToolbar
        search={
          <input
            type="search"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            placeholder="Search your photos"
            aria-label="Search your photos by caption, camera or film"
            enterKeyHint="search"
            className={toolbarFieldClass()}
          />
        }
        count={loaded ? plural(total, 'photo') : ''}
        sort={{ label: 'Sort', options: SORTS, active: query.sort, onChange: sort => change({ sort }) }}
        // The one selection control that has to exist before a selection
        // does: shift-click takes a run and a checkbox takes one, and neither
        // reaches everything the filters found.
        trailing={photos.length > 0 && !error ? (
          <Button variant="ghost" size="sm" onClick={selectAllMatching} disabled={selectingAll || loading}>
            {selectingAll ? 'Selecting…' : 'Select all'}
          </Button>
        ) : undefined}
        chips={applied.length > 0 ? (
          <>
            {applied.map(chip => (
              <AppliedFilterChip key={chip.key} group={chip.group} label={chip.label} onRemove={chip.remove} />
            ))}
            {applied.length > 1 && (
              <Button variant="ghost" size="sm" className="px-2" onClick={clearFilters}>Clear filters</Button>
            )}
          </>
        ) : undefined}
        filters={hasFilters ? {
          applied: applied.length,
          panel: (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {catalogMissing && (
              <SectionError
                message="Could not load the camera and film filters."
                onRetry={retryCatalog}
                className="border border-dashed border-neutral-800 px-4 py-6 text-center sm:col-span-2 lg:col-span-3"
              />
            )}
            {owned.cameras.length > 0 && (
              <Combobox
                label="Camera"
                options={owned.cameras}
                value={query.cameraId}
                onChange={v => change({ cameraId: v })}
                placeholder="Any camera"
              />
            )}
            {owned.films.length > 0 && (
              <Combobox
                label="Film"
                options={owned.films}
                value={query.filmStockId}
                onChange={v => change({ filmStockId: v })}
                placeholder="Any film"
              />
            )}
            {years.length > 0 && (
              <div>
                <FieldLabel htmlFor={`${fid}-year`}>Year taken</FieldLabel>
                <select
                  id={`${fid}-year`}
                  value={query.year}
                  onChange={e => change({ year: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">Any year</option>
                  {years.map(y => <option key={y.year} value={y.year}>{y.year}</option>)}
                </select>
              </div>
            )}
            {managing && (
              <div className="sm:col-span-2 lg:col-span-3">
                <FieldCaption>Show only</FieldCaption>
                <div className="flex flex-wrap gap-2">
                  {STATES.map(s => (
                    <FilterPill
                      key={s.value}
                      pressed={query.state === s.value}
                      onClick={() => change({ state: query.state === s.value ? '' : s.value })}
                    >
                      {s.label}
                    </FilterPill>
                  ))}
                </div>
              </div>
            )}
          </div>
          ),
        } : undefined}
      />

      {error ? (
        <SectionError
          message={error}
          onRetry={load}
          className="border border-dashed border-neutral-800 px-4 py-16 text-center"
        />
      ) : !loaded ? (
        <ThumbGridSkeleton />
      ) : photos.length === 0 ? (
        narrowed ? (
          <EmptyState
            size="compact"
            message="Nothing matches"
            actions={<Button variant="outline" size="sm" onClick={clearEverything}>Clear filters</Button>}
          />
        ) : managing ? (
          <EmptyState
            icon={<PhotoIcon />}
            message="No photos yet"
            action={{ href: '/upload', label: 'Upload photos' }}
          />
        ) : (
          // No link here: it would leave the album form and what was typed in it.
          <EmptyState icon={<PhotoIcon />} size="compact" message="No photos yet" hint="Upload photos first, then add them to an album." />
        )
      ) : (
        <div className={`${TILE_GRID} ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          {photos.map((photo, index) => (
            <SelectableTile
              key={photo.id}
              selected={selected.has(photo.id)}
              onSelect={e => toggle(index, e.shiftKey)}
              // Your photos opens on a tap and selects by the checkbox. The
              // album form has nowhere to open to without leaving the form.
              href={managing ? `/photos/${photo.id}` : undefined}
              selecting={selecting}
              label={tileLabel(photo, index, managing)}
              // Contained, not cropped: the whole photo is what somebody is
              // identifying when they pick one.
              image={
                <Image unoptimized
                  src={photo.thumbnailPath}
                  alt={photo.caption ?? ''}
                  fill
                  className="object-contain"
                  sizes="(max-width: 640px) 33vw, (max-width: 768px) 25vw, (max-width: 1280px) 17vw, 200px"
                  {...blurPlaceholder(photo.blurHash, index, PAGE_SIZE)}
                />
              }
              // Only the exception is marked, and only here, where the owner
              // can act on it. max-w-full lets the longer ones wrap inside a
              // phone's narrow tile.
              badges={managing && stateOf(photo).length > 0 ? (
                stateOf(photo).map(state => (
                  <Badge key={state.label} tone={state.tone} className="max-w-full">{state.label}</Badge>
                ))
              ) : undefined}
              below={managing && (!photo.cameraId || !photo.filmStockId) && (
                <p className="mt-1 truncate text-xs leading-tight text-warning-light/80">
                  {!photo.cameraId && !photo.filmStockId
                    ? 'No camera or film'
                    : !photo.cameraId ? 'No camera' : 'No film'}
                </p>
              )}
            />
          ))}
        </div>
      )}

      {!error && <Pager className="mt-6" page={page} lastPage={lastPage} busy={loading} onPage={goToPage} />}

      {footer?.({ selected, photoOf })}
    </div>
  )
}

/** What only the owner can see about a photo, in the words the rest of the site uses. */
function stateOf(photo: BrowserPhoto): { label: string; tone: 'neutral' | 'warningSolid' }[] {
  const states: { label: string; tone: 'neutral' | 'warningSolid' }[] = []
  if (photo.uploadComplete === false) states.push({ label: 'Not finished', tone: 'warningSolid' })
  if (photo.visibility === 'PRIVATE') states.push({ label: 'Private', tone: 'neutral' })
  if (photo.screening === 'PENDING' || photo.screening === 'HELD') states.push({ label: 'Waiting for review', tone: 'neutral' })
  if (photo.screening === 'REJECTED') states.push({ label: 'Hidden after review', tone: 'warningSolid' })
  return states
}

/**
 * What a screen reader hears on a tile: the photo, its camera and film, and
 * the state the badges show. In Your photos the tile's checkbox and link put
 * "Select" and "Open" in front of it; in the album form the whole tile is the
 * select control, so the word is part of the name.
 */
function tileLabel(photo: BrowserPhoto, index: number, managing: boolean) {
  const subject = photo.caption?.trim() || `photo ${index + 1}`

  const gear =
    photo.camera && photo.filmStock ? `${photo.camera.name} on ${photo.filmStock.name}`
    : photo.camera ? `${photo.camera.name}, no film`
    : photo.filmStock ? `${photo.filmStock.name}, no camera`
    : 'No camera or film'

  const states = managing ? stateOf(photo).map(state => state.label.toLowerCase()) : []
  const name = `${subject}. ${gear}.${states.length ? ` ${states.join(', ')}.` : ''}`
  return managing ? name : `Select ${name}`
}
