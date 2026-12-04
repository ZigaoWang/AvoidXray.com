'use client'

import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { touchLink } from '@/components/ui/touch'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ADMIN_RESOURCES, VALUE_LABELS, displayValue, type BulkAction, type ResourceName, type ResourceSpec } from '@/lib/admin/resources'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'
import { useToast } from '@/components/ui/Toast'
import PageHeader from '@/components/ui/PageHeader'
import Pager from '@/components/ui/Pager'
import SelectionBar, { SELECTION_BAR_ROOM } from '@/components/SelectionBar'
import SegmentedButtons from '@/components/ui/SegmentedButtons'
import Button, { ButtonLink } from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import OverflowMenu, { type MenuItem } from '@/components/ui/OverflowMenu'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import EmptyState from '@/components/ui/EmptyState'
import SectionError from '@/components/ui/SectionError'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldInput, checkboxClass } from '@/components/ui/Field'
import { toolbarFieldClass } from '@/components/ui/toolbarField'
import { Bar } from '@/components/ui/Skeleton'
import EditRecordModal from './EditRecordModal'
import BulkEditModal from './BulkEditModal'
import { textLinkClass } from '@/components/ui/TextLink'
import { formatDate, formatDateTime } from '@/lib/formatDate'
import ManufacturerValue from '@/components/ManufacturerValue'
import type { ManufacturerStatus } from '@prisma/client'

type Row = Record<string, unknown>

interface Props<F extends string = string> {
  resource: ResourceName
  /** Optional preset narrowing, offered as tabs above the table. */
  filters?: readonly { value: F; label: string }[]
  /**
   * Which preset the table opens on. Defaults to All.
   *
   * Typed against the presets themselves: a value that matches none of them
   * leaves every tab unlit and the server quietly returning everything, which
   * is indistinguishable from having no default at all.
   */
  defaultFilter?: NoInfer<F>
}

/**
 * How many rows a page shows.
 *
 * Adjustable because the selection is the point: working through a few hundred
 * photos twenty-five at a time is most of the tedium the batch actions exist to
 * remove. Capped at what the list endpoint accepts.
 */
const PAGE_SIZES = [25, 50, 100] as const
/** The ghost button, kept narrow so a row's actions stay on one line. */
const ROW_ACTION = 'px-2!'
const DEFAULT_PAGE_SIZE = 25

/**
 * The actions column from md, held at the right edge of the table while the
 * other columns scroll under it. Films has eight columns, and at 1440px Edit
 * and Delete sat past the edge of the scroller where nobody would look.
 */
const STICKY_ACTIONS = 'sticky right-0 z-10 border-l border-neutral-900'

/**
 * How wide a cell may grow, set on a box inside the cell because a table
 * ignores max-width on the cell itself.
 */
const CELL_WIDTH = 'max-w-56'
/**
 * The first column says whose row it is. Narrower on a phone, so the actions
 * menu after it is on screen without scrolling sideways.
 */
const FIRST_CELL_WIDTH = 'max-w-44 md:max-w-64'

/**
 * Words in a cell: a name, a caption, a comment. Every cell is one line (a
 * date, Yes, Not set, a status), except these, which wrap to two lines and are
 * cut there, so a wide table gives way in its text rather than in its short
 * cells. As a single truncated line they kept their full length as the
 * column's minimum, and the photos table was wider than 1440px could show
 * beside the pinned actions; laid out this way every section's table fits
 * there with realistic rows. Below md, where the table scrolls anyway, never
 * narrower than 8rem, or a phone squeezed them to a word a line.
 */
const CELL_TEXT = 'max-md:min-w-32 whitespace-normal wrap-anywhere line-clamp-2'

/** The most rows one batch request may carry, matching the server's own cap. */
const MAX_BULK_IDS = 200

/** Long enough that a fast typist sends one request, not one per keystroke. */
const SEARCH_DEBOUNCE_MS = 350

/**
 * `?filter=all` names the unfiltered view outright, so a section that opens on
 * a preset (Reports opens on Open) can still be linked to as a whole.
 */
const ALL = 'all'

/** How many failed records a result names before it says "and N more". */
const NAMED_FAILURES = 5

/** The words for a batch that did not fully land: how many did, and which did not. */
function partialResult(
  done: number,
  requested: number,
  verb: string,
  failed: { name: string; reason: string }[] = []
): string {
  const head = `${done.toLocaleString('en-US')} of ${requested.toLocaleString('en-US')} ${verb}.`
  if (failed.length > 0) {
    const named = failed.slice(0, NAMED_FAILURES).map(f => `${f.name} (${f.reason})`).join('; ')
    const more = failed.length > NAMED_FAILURES ? ` and ${failed.length - NAMED_FAILURES} more` : ''
    return `${head} Not changed: ${named}${more}.`
  }
  const missing = requested - done
  return `${head} ${missing === 1 ? '1 no longer exists' : `${missing.toLocaleString('en-US')} no longer exist`}.`
}

export default function ResourceTable<F extends string>({ resource, filters, defaultFilter }: Props<F>) {
  // Widened from the const-asserted literal: the table treats every resource
  // the same way, and optional members like quickActions are only visible
  // through the interface.
  const spec: ResourceSpec = ADMIN_RESOURCES[resource]
  const noun = (count: number) => plural(count, spec.label.toLowerCase(), spec.plural.toLowerCase())
  const { toast } = useToast()
  const router = useRouter()
  const pathname = usePathname() ?? ''
  const params = useSearchParams()

  // The search, the preset and the page live in the URL, so the overview and
  // Find can link straight to a filtered table, and a reload keeps your place.
  const search = params?.get('q') ?? ''
  const rawFilter = params?.get('filter') ?? null
  const filter =
    rawFilter === ALL ? ''
    : rawFilter && filters?.some(f => f.value === rawFilter) ? rawFilter
    // A search is for one record wherever it is, so it does not inherit the
    // preset: Find's link to a resolved report used to land on Open and say
    // nothing matched.
    : search ? ''
    : (defaultFilter ?? '')
  const page = Math.max(1, Number.parseInt(params?.get('page') ?? '', 10) || 1)

  /** This page's URL with some parameters changed; null removes one. */
  const hrefWith = useCallback((changes: Record<string, string | number | null>) => {
    const next = new URLSearchParams(params?.toString() ?? '')
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    const query = next.toString()
    return query ? `${pathname}?${query}` : pathname
  }, [params, pathname])

  /** The filter as the URL should carry it once something else changes. */
  const filterParam = (value: string) => (value ? value : defaultFilter ? ALL : null)
  const currentFilterParam = filterParam(filter)

  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Row | null>(null)
  const [creating, setCreating] = useState(false)
  const [confirming, setConfirming] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  // Bumped after every change, so the table and the tab counts read again.
  const [version, setVersion] = useState(0)

  /**
   * Which rows the batch actions apply to.
   *
   * Held as ids rather than rows, and deliberately kept across paging and
   * searching: gathering a set that spans pages (a roll shot over two days,
   * everything by one person that a search turns up) is the case the one-row-
   * at-a-time table could not do at all. The count and its Clear button stay on
   * screen the whole time, so a selection is never acted on unseen.
   */
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkEditing, setBulkEditing] = useState(false)
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false)
  const [confirmingBulkAction, setConfirmingBulkAction] = useState<BulkAction | null>(null)

  // Guards against an out-of-order response overwriting a newer one: typing
  // quickly starts several requests and they do not necessarily return in the
  // order they were sent.
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    // Set when the response shows this page no longer exists, so the table
    // keeps saying it is loading instead of flashing an empty state that the
    // immediate refetch replaces.
    let clamping = false
    try {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        search,
        ...(filter ? { filter } : {}),
      })
      const res = await fetch(`/api/admin/resources/${resource}?${query}`)
      if (id !== requestId.current) return
      if (!res.ok) {
        setError(await apiErrorMessage(res, `Could not load ${spec.plural.toLowerCase()}`))
        return
      }
      const data = await res.json()
      // Checked again after parsing, not only after the response arrives.
      // Reading the body is itself an await, so a large page that arrives
      // first but parses slowly could still land on top of a newer one that
      // had already been applied.
      if (id !== requestId.current) return
      setRows(data.rows ?? [])
      setTotal(data.total ?? 0)
      setError(null)
      // Deleting rows shrinks the count under the page being read: clearing
      // the last matches on page 2 of a filtered queue leaves "Page 2 of 1"
      // and an empty table, which reads as nothing left to do while page 1
      // still holds rows. Clamping on the response covers every path that can
      // shrink the total, rather than each of the handlers separately.
      const last = Math.max(1, Math.ceil((data.total ?? 0) / pageSize))
      if (page > last) {
        clamping = true
        router.replace(hrefWith({ page: last === 1 ? null : last }), { scroll: false })
      }
    } catch {
      if (id === requestId.current) setError('Could not reach the server')
    } finally {
      if (id === requestId.current && !clamping) setLoading(false)
    }
    // `version` is read so a change made here reloads the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource, page, pageSize, search, filter, version, router, hrefWith, spec.plural])

  useEffect(() => { load() }, [load])

  // The count on each preset tab, for the same search. A failed count leaves
  // the tab without a number rather than showing a wrong one.
  const filterKey = filters?.map(f => f.value).join(',') ?? ''
  useEffect(() => {
    if (!filterKey) return
    let canceled = false
    const values = ['', ...filterKey.split(',')]
    Promise.all(values.map(async value => {
      const query = new URLSearchParams({ page: '1', pageSize: '1', search, ...(value ? { filter: value } : {}) })
      const res = await fetch(`/api/admin/resources/${resource}?${query}`).catch(() => null)
      if (!res?.ok) return null
      const data = await res.json().catch(() => null)
      return typeof data?.total === 'number' ? [value, data.total] as const : null
    })).then(entries => {
      if (!canceled) setCounts(Object.fromEntries(entries.filter(e => e !== null)))
    })
    return () => { canceled = true }
  }, [resource, filterKey, search, version])

  // The box holds what is being typed; the URL holds what was searched. A
  // search changed from outside (Back, a link) is copied into the box. One
  // this box sent is not, or letters typed while it was on its way would be
  // overwritten by the shorter search arriving.
  const [searchInput, setSearchInput] = useState(search)
  const [searchSeen, setSearchSeen] = useState(search)
  const [searchSent, setSearchSent] = useState<string | null>(null)
  if (search !== searchSeen) {
    setSearchSeen(search)
    if (search !== searchSent) setSearchInput(search)
  }
  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return
    const timer = setTimeout(() => {
      setSearchSent(next)
      router.replace(
        hrefWith({ q: next || null, page: null, filter: currentFilterParam }),
        { scroll: false }
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // The address is read again when it changes, so a tab clicked while a
    // search is on its way is kept rather than replaced by the address the
    // search started from. Once the search lands, `next === search` stops it.
  }, [searchInput, search, hrefWith, currentFilterParam, router])

  /** Writes one record. Returns the server's reason when it refuses, or null. */
  const save = async (id: string, changes: Record<string, unknown>): Promise<string | null> => {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/resources/${resource}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...changes }),
      })
      if (!res.ok) return await apiErrorMessage(res, 'Could not save')
      toast(`${spec.label} updated`, 'success')
      setEditing(null)
      setVersion(v => v + 1)
      return null
    } catch {
      return 'Could not reach the server'
    } finally {
      setBusy(false)
    }
  }

  /** A row's one-tap action, which has no form to show a refusal in. */
  const quickSave = async (id: string, changes: Record<string, unknown>) => {
    const failure = await save(id, changes)
    if (failure) toast(failure, 'error')
  }

  const create = async (fields: Record<string, unknown>): Promise<string | null> => {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/resources/${resource}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      })
      if (!res.ok) return await apiErrorMessage(res, 'Could not create that')
      toast(`${spec.label} created`, 'success')
      setCreating(false)
      setVersion(v => v + 1)
      return null
    } catch {
      return 'Could not reach the server'
    } finally {
      setBusy(false)
    }
  }

  const remove = async (row: Row) => {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/resources/${resource}?id=${encodeURIComponent(String(row.id))}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not delete'), 'error')
        return
      }
      toast(`${spec.label} deleted`, 'success')
      setConfirming(null)
      setVersion(v => v + 1)
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Applies one change to the whole selection.
   *
   * The server reports how many rows it actually changed and which it did not,
   * and that is what gets shown: a selection can outlive the records in it,
   * and a catalog edit can be refused per record. "3 updated" over 197
   * refusals is how a batch used to report.
   */
  const bulkSave = async (changes: Record<string, unknown>): Promise<string | null> => {
    const ids = [...selected]
    if (ids.length === 0) return null
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/resources/${resource}/bulk`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, changes }),
      })
      if (!res.ok) return await apiErrorMessage(res, 'Could not apply that change')
      const { updated, requested = ids.length, failed = [] } = await res.json()
      if (updated === requested && failed.length === 0) toast(`${noun(updated)} updated`, 'success')
      else toast(partialResult(updated, requested, 'updated', failed), 'error')
      setBulkEditing(false)
      setSelected(new Set())
      setVersion(v => v + 1)
      return null
    } catch {
      return 'Could not reach the server'
    } finally {
      setBusy(false)
    }
  }

  const bulkRemove = async () => {
    const ids = [...selected]
    if (ids.length === 0) return
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/resources/${resource}/bulk`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not delete those'), 'error')
        return
      }
      const { deleted, requested = ids.length } = await res.json()
      if (deleted === requested) toast(`${noun(deleted)} deleted`, 'success')
      else toast(partialResult(deleted, requested, 'deleted'), 'error')
      setConfirmingBulkDelete(false)
      setSelected(new Set())
      setVersion(v => v + 1)
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(false)
    }
  }

  const runBulkAction = async (action: BulkAction) => {
    if (action.confirm) {
      setConfirmingBulkAction(action)
      return
    }
    const failure = await bulkSave(action.patch)
    if (failure) toast(failure, 'error')
  }

  const toggleRow = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else if (next.size < MAX_BULK_IDS) next.add(id)
      return next
    })
  }

  const pageIds = rows.map(r => String(r.id))
  const allOnPageSelected = pageIds.length > 0 && pageIds.every(id => selected.has(id))
  const someOnPageSelected = pageIds.some(id => selected.has(id))

  const togglePage = () => {
    setSelected(prev => {
      const next = new Set(prev)
      if (allOnPageSelected) pageIds.forEach(id => next.delete(id))
      // Stops at the cap rather than silently keeping the first N of an
      // arbitrary order, so what is ticked on screen is what would be sent.
      else for (const id of pageIds) { if (next.size >= MAX_BULK_IDS) break; next.add(id) }
      return next
    })
  }

  // Indeterminate is a property, not an attribute, so React cannot set it in
  // JSX; without it a partly-selected page reads as an empty one.
  const headerCheckbox = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (headerCheckbox.current) {
      headerCheckbox.current.indeterminate = someOnPageSelected && !allOnPageSelected
    }
  }, [someOnPageSelected, allOnPageSelected])

  /**
   * The pinned actions column's width from md, zero below it where the
   * column is not drawn. It differs per section (Reports has four buttons,
   * Comments two), so it is measured rather than assumed.
   */
  const [pinnedWidth, setPinnedWidth] = useState(0)
  const pinnedHeader = useCallback((th: HTMLTableCellElement | null) => {
    if (!th) return
    const observer = new ResizeObserver(() => setPinnedWidth(th.offsetWidth))
    observer.observe(th)
    return () => observer.disconnect()
  }, [])

  const atCap = selected.size >= MAX_BULK_IDS
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  // The checkbox and the actions' two cells (the menu below md, the buttons
  // from md) besides the data columns.
  const columnCount = spec.columns.length + 3
  /**
   * Nothing in the section at all, as opposed to nothing in this view. The
   * All tab's count says so when there are tabs; a queue that opens on a
   * preset (Reports on Open) would otherwise say "Nothing matches this
   * filter" with nothing anywhere for it to match.
   */
  const sectionEmpty = !search && (filter === '' || counts[''] === 0)
  const empty = !loading && !error && rows.length === 0

  /**
   * A row's actions from md, as buttons in the pinned last column. One line,
   * never wrapped: wrapped, they stacked and made every row three buttons
   * tall.
   */
  const rowActions = (row: Row) => (
    <div className="flex flex-nowrap justify-end gap-1">
      {/* Navigations, before the field-changing actions. */}
      {spec.rowLinks?.map(link => (
        <ButtonLink
          key={link.label}
          href={link.href(row)}
          title={link.title}
          aria-label={link.title}
          variant="ghost"
          size="sm"
          className={ROW_ACTION}
        >
          {link.label}
        </ButtonLink>
      ))}
      {spec.quickActions
        ?.filter(a => !a.when || a.when(row))
        .map(a => (
          <Button
            key={a.label}
            onClick={() => quickSave(String(row.id), a.patch)}
            disabled={busy}
            variant="ghost"
            size="sm"
            className={`${ROW_ACTION} ${a.tone === 'primary' ? 'text-success-light!' : ''}`}
          >
            {a.label}
          </Button>
        ))}
      <Button variant="ghost" size="sm" className={ROW_ACTION} onClick={() => setEditing(row)}>
        Edit
      </Button>
      {spec.deletable && (
        <Button variant="ghost" size="sm" className={`${ROW_ACTION} hover:text-brand!`} onClick={() => setConfirming(row)}>
          Delete
        </Button>
      )}
    </div>
  )

  /**
   * The same actions below md, behind one three-dot menu right after the
   * column that says whose row it is. As buttons in the first column they
   * took about 230px, so at 390px the account or photo the row is about was
   * pushed off screen and Delete could not be matched to anyone. The panel is
   * drawn outside the scroller, which would otherwise cut it off.
   */
  const rowMenu = (row: Row) => (
    <OverflowMenu
      floating
      label={`Actions for this ${spec.label.toLowerCase()}`}
      items={[
        ...(spec.rowLinks ?? []).map((link): MenuItem => ({ label: link.title, href: link.href(row) })),
        ...(spec.quickActions ?? [])
          .filter(a => !a.when || a.when(row))
          .map((a): MenuItem => ({
            label: a.label,
            // Kept in the menu while a save runs, rather than disappearing
            // from under the finger, and ignored until it has finished.
            onSelect: () => { if (!busy) void quickSave(String(row.id), a.patch) },
          })),
        { label: 'Edit', onSelect: () => setEditing(row) },
        ...(spec.deletable
          ? [{ label: 'Delete', destructive: true, startsGroup: true, onSelect: () => setConfirming(row) }]
          : []),
      ]}
    />
  )

  return (
    <div className={selected.size > 0 ? SELECTION_BAR_ROOM : undefined}>
      <PageHeader
        title={spec.plural}
        description={spec.description}
        action={spec.creatable && (
          <Button onClick={() => setCreating(true)}>New {spec.label.toLowerCase()}</Button>
        )}
      />

      {filters && (
        <UnderlineTabs
          label={`Filter ${spec.plural.toLowerCase()}`}
          tabs={[{ value: '', label: 'All' }, ...filters].map(f => ({
            href: hrefWith({ filter: filterParam(f.value), page: null }),
            label: counts[f.value] === undefined ? f.label : `${f.label} ${counts[f.value].toLocaleString('en-US')}`,
            current: filter === f.value,
          }))}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={searchInput}
          onChange={e => setSearchInput(e.target.value)}
          placeholder={`Search ${spec.plural.toLowerCase()}`}
          aria-label={`Search ${spec.plural.toLowerCase()}`}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className={`${toolbarFieldClass()} min-w-[200px] flex-1`}
        />
        <span className="flex items-center gap-2 text-xs text-neutral-500">
          <span id="rows-per-page">Per page</span>
          <SegmentedButtons
            labelledBy="rows-per-page"
            options={PAGE_SIZES.map(n => ({ value: n, label: n }))}
            active={pageSize}
            onChange={n => { setPageSize(n); router.replace(hrefWith({ page: null }), { scroll: false }) }}
          />
        </span>
        <span className="text-xs tabular-nums text-neutral-500">
          {loading && rows.length === 0 ? <Bar className="h-4 w-16" /> : noun(total)}
        </span>
      </div>

      <SelectionBar
        count={selected.size}
        note={atCap ? `${MAX_BULK_IDS} is the most that can be changed at once` : undefined}
        onClear={() => setSelected(new Set())}
      >
        {spec.bulkActions?.map(action => (
          <Button
            key={action.label}
            variant={action.tone === 'primary' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => runBulkAction(action)}
            disabled={busy}
          >
            {action.label}
          </Button>
        ))}
        <Button variant="outline" size="sm" onClick={() => setBulkEditing(true)} disabled={busy}>Edit fields</Button>
        {spec.deletable && (
          <Button variant="destructive" size="sm" onClick={() => setConfirmingBulkDelete(true)} disabled={busy}>Delete</Button>
        )}
      </SelectionBar>

      {error ? (
        <SectionError className="border border-neutral-800 py-12" message={error} onRetry={load} />
      ) : empty ? (
        // In place of the table rather than in a row of it: a row spans the
        // full scrolling width, so on a phone its message sat off to the right.
        <EmptyState
          size="compact"
          message={search
            ? `No ${spec.plural.toLowerCase()} match “${search}”`
            : sectionEmpty
              ? `No ${spec.plural.toLowerCase()} yet`
              : 'Nothing matches this filter'}
        />
      ) : (
        // Scrolls sideways inside its own border, so the page itself never does.
        // Its scroll padding is the pinned column's width, so a cell reached by
        // Tab or scrolled into view stops beside the actions, not under them.
        <div
          className="overflow-x-auto overscroll-x-contain border border-neutral-800"
          style={{ scrollPaddingRight: pinnedWidth }}
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-neutral-900 text-left">
                <th className="w-px px-3 py-2">
                  {/* The label is the 44px target around the 20px box. */}
                  <label className="-m-3 flex cursor-pointer p-3">
                    <input
                      ref={headerCheckbox}
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={togglePage}
                      disabled={rows.length === 0}
                      aria-label={allOnPageSelected ? 'Clear this page' : 'Select this page'}
                      className={checkboxClass}
                    />
                  </label>
                </th>
                {spec.columns.map((col, i) => (
                  <Fragment key={col.key}>
                    <th className="whitespace-nowrap px-3 py-2 text-xs font-medium text-neutral-400">
                      {col.label}
                    </th>
                    {i === 0 && (
                      <th className="w-px px-1 py-2 md:hidden">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </Fragment>
                ))}
                <th ref={pinnedHeader} className={`hidden w-px px-3 py-2 md:table-cell ${STICKY_ACTIONS} bg-neutral-900`}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-t border-neutral-900" aria-hidden>
                  <td colSpan={columnCount} className="px-3 py-3">
                    <Bar className="h-5 w-full" delay={i * 120} />
                  </td>
                </tr>
              ))}
              {rows.map(row => {
                const id = String(row.id)
                const isSelected = selected.has(id)
                return (
                  <tr
                    key={id}
                    className={`group border-t border-neutral-900 ${isSelected ? 'bg-neutral-800/40' : 'hover:bg-neutral-900/50'}`}
                  >
                    <td className="px-3 py-2 align-middle">
                      <label className="-m-3 flex cursor-pointer p-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(id)}
                          // Only the ticked box is disabled at the cap; an already
                          // selected row can always be unticked to make room.
                          disabled={atCap && !isSelected}
                          aria-label={`Select ${spec.label.toLowerCase()}`}
                          className={checkboxClass}
                        />
                      </label>
                    </td>
                    {spec.columns.map((col, i) => (
                      <Fragment key={col.key}>
                        {/* One line: "Not set" and "3 days ago" wrapped to two
                            when a wide table was squeezed. Text wraps on its
                            own terms (see CELL_TEXT). */}
                        <td className="whitespace-nowrap px-3 py-2 align-middle text-neutral-300">
                          <div className={i === 0 ? FIRST_CELL_WIDTH : CELL_WIDTH}>
                            <Cell column={col.key} row={row} />
                          </div>
                        </td>
                        {i === 0 && <td className="w-px px-1 py-1 align-middle md:hidden">{rowMenu(row)}</td>}
                      </Fragment>
                    ))}
                    <td
                      className={`hidden whitespace-nowrap px-3 py-2 text-right md:table-cell ${STICKY_ACTIONS} bg-page ${
                        // The row's tint, drawn over the opaque page color as a
                        // gradient layer, so the cell matches its row and the
                        // columns scrolling beneath it stay hidden.
                        isSelected
                          ? 'bg-linear-to-r from-neutral-800/40 to-neutral-800/40'
                          : 'group-hover:bg-linear-to-r group-hover:from-neutral-900/50 group-hover:to-neutral-900/50'
                      }`}
                    >
                      {rowActions(row)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!error && (
        <Pager className="mt-4" page={page} lastPage={lastPage} hrefFor={p => hrefWith({ page: p === 1 ? null : p })} />
      )}

      {editing && (
        <EditRecordModal
          resource={resource}
          row={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={changes => save(String(editing.id), changes)}
        />
      )}

      {creating && (
        <EditRecordModal
          resource={resource}
          row={null}
          busy={busy}
          onClose={() => setCreating(false)}
          onSave={create}
        />
      )}

      {bulkEditing && (
        <BulkEditModal
          resource={resource}
          count={selected.size}
          busy={busy}
          onClose={() => setBulkEditing(false)}
          onSave={bulkSave}
        />
      )}

      {confirmingBulkAction && (
        <ConfirmDialog
          open
          title={`${confirmingBulkAction.label}: ${noun(selected.size)}?`}
          confirmLabel={`${confirmingBulkAction.label} ${selected.size}`}
          busyLabel="Applying…"
          // Left open when the request fails, so the toast explaining why sits
          // next to the action that produced it.
          onConfirm={async () => {
            const failure = await bulkSave(confirmingBulkAction.patch)
            if (failure) toast(failure, 'error')
            else setConfirmingBulkAction(null)
          }}
          onClose={() => setConfirmingBulkAction(null)}
        >
          {confirmingBulkAction.confirm}
        </ConfirmDialog>
      )}

      {confirmingBulkDelete && (
        <ConfirmBulkDelete
          resource={resource}
          count={selected.size}
          onCancel={() => setConfirmingBulkDelete(false)}
          onConfirm={bulkRemove}
        />
      )}

      {confirming && (
        <ConfirmDelete
          resource={resource}
          row={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={() => remove(confirming)}
        />
      )}
    </div>
  )
}

/** What deleting a record of this section takes with it, said before it goes. */
function deleteConsequence(resource: ResourceName): string | null {
  switch (resource) {
    case 'photos': return 'The original, medium and thumbnail files are deleted from storage too.'
    case 'users': return 'This also removes their photos, albums, comments and likes, and the image files behind them.'
    case 'cameras':
    case 'films':
    case 'labs': return 'Photos that name it keep their other details but lose the link.'
    default: return null
  }
}

/**
 * Confirms a batch deletion by asking for the count to be typed back.
 *
 * The single-row dialog only does this for users, because the row itself is on
 * screen and names what is about to go. A selection does not: it is a number,
 * possibly gathered across several pages, and every one of these takes storage
 * with it. Typing the count is the one thing that cannot be done by reflex.
 */
function ConfirmBulkDelete({
  resource, count, onCancel, onConfirm,
}: {
  resource: ResourceName
  count: number
  onCancel: () => void
  onConfirm: () => void | Promise<void>
}) {
  const spec: ResourceSpec = ADMIN_RESOURCES[resource]
  const noun = plural(count, spec.label.toLowerCase(), spec.plural.toLowerCase())
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const expected = String(count)
  const consequence = deleteConsequence(resource)

  return (
    <ConfirmDialog
      open
      title={`Delete ${noun}?`}
      confirmLabel={`Delete ${noun}`}
      busyLabel="Deleting…"
      confirmDisabled={typed.trim() !== expected}
      initialFocus={inputRef}
      onConfirm={onConfirm}
      onClose={onCancel}
    >
      <p className="mb-4">
        {consequence && `${consequence} `}This cannot be undone.
      </p>

      <FieldLabel htmlFor="bulk-delete-count">
        Type <span className="font-mono text-white">{expected}</span> to confirm
      </FieldLabel>
      <FieldInput
        id="bulk-delete-count"
        ref={inputRef}
        value={typed}
        onChange={e => setTyped(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
      />
    </ConfirmDialog>
  )
}

/** Compact age, falling back to a date once "days ago" stops being useful. */
function relativeDate(date: Date): string {
  const seconds = Math.round((Date.now() - date.getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d ago`
  return formatDate(date)
}

/** A report's status, in its tone. Words carry it; the color only repeats them. */
const STATUS_TONE: Record<string, string> = {
  OPEN: 'text-brand-light',
  RESOLVED: 'text-success-light',
  DISMISSED: 'text-neutral-500',
}

/**
 * A photo as one link: its thumbnail and its caption, in a new tab.
 *
 * Community photos are served as stored, never through the optimizer (see
 * src/lib/photoImage.ts and next.config.ts), the way Your photos and Find
 * draw them. Optimized, a private thumb's address or the storage host's
 * thumbs/ folder is refused by the image config and the page fails to load.
 */
function PhotoCell({ id, thumb, caption }: { id: string; thumb: unknown; caption: string }) {
  return (
    <Link href={`/photos/${id}`} target="_blank" className="flex items-center gap-2 hover:text-white" title={caption}>
      {typeof thumb === 'string' && (
        <span className="relative block h-10 w-10 shrink-0 bg-neutral-900">
          <Image unoptimized src={thumb} alt="" fill sizes="40px" className="object-contain" />
        </span>
      )}
      <span className={CELL_TEXT}>{caption}</span>
    </Link>
  )
}

/** Renders one cell, with the few columns that need more than text. */
function Cell({ column, row }: { column: string; row: Row }) {
  const value = row[column]

  // What a comment is on: the photo's thumbnail and caption, one link.
  if (column === 'photo' && typeof value === 'string') {
    return <PhotoCell id={String(row.photoId)} thumb={row.photoThumb} caption={value} />
  }

  // What a note is about, named rather than identified.
  if (column === 'about' && typeof value === 'string') {
    const href = row.aboutHref
    return typeof href === 'string'
      ? <Link href={href} target="_blank" className={`${CELL_TEXT} hover:text-white`} title={value}>{value}</Link>
      : <span className="italic text-neutral-500">{value}</span>
  }

  // A photo, in the same cell as its caption: the two name the same thing,
  // and as two columns they pushed Uploaded under the pinned actions.
  if (column === 'thumbnail' && typeof value === 'string') {
    const caption = typeof row.caption === 'string' ? row.caption.trim() : ''
    return <PhotoCell id={String(row.id)} thumb={value} caption={caption || 'Untitled photo'} />
  }

  // The manufacturer, worded exactly as the film page and search word it. The
  // admin table showing "Kodak" where the public page says "Kodak (reported)"
  // is how a reviewer comes to believe something is settled when it is not.
  if (column === 'madeBy') {
    const status = row.manufacturerStatus as ManufacturerStatus | undefined
    if (!status) return <span className="text-neutral-500">Not set</span>
    return (
      <ManufacturerValue
        size="small"
        status={status}
        brandName={String(row.brandName ?? '')}
        manufacturerName={row.manufacturerName as string | null}
      />
    )
  }

  // Cited field count. Zero is the thing worth seeing here, so it is the one
  // that is marked. The public pages do the reverse.
  if (column === 'sources' && typeof value === 'number') {
    return value === 0
      ? <span className="text-brand-light">None</span>
      : <span className="tabular-nums text-neutral-400">{value}</span>
  }

  // The account, with its email under it rather than in a column of its own.
  if (column === 'username' && typeof value === 'string') {
    return (
      <span className="block min-w-0">
        <Link href={`/${value}`} target="_blank" className={`${textLinkClass} ${touchLink}`}>@{value}</Link>
        {typeof row.email === 'string' && (
          <span className="block truncate text-xs text-neutral-500" title={row.email}>{row.email}</span>
        )}
      </span>
    )
  }

  if (column === 'owner' && typeof value === 'string') {
    // 44px under a finger, as every link standing alone in a cell is.
    return <Link href={`/${value}`} target="_blank" className={`hover:text-white ${touchLink}`}>@{value}</Link>
  }

  // A report's summary is the fastest way in: click it and you are looking at
  // what was reported.
  if (column === 'summary' && typeof value === 'string') {
    const href = row.targetHref
    return typeof href === 'string'
      ? <Link href={href} target="_blank" className={`${CELL_TEXT} hover:text-white`} title={value}>{value}</Link>
      : <span className="italic text-neutral-500">{value}</span>
  }

  if (column === 'status' && typeof value === 'string') {
    return <span className={STATUS_TONE[value] ?? 'text-neutral-400'}>{displayValue(column, value)}</span>
  }

  // Any other column with a known vocabulary reads as words, not codes.
  if (typeof value === 'string' && VALUE_LABELS[column]) {
    return <span>{displayValue(column, value)}</span>
  }

  if (typeof value === 'boolean') {
    return (
      <span className={value ? 'text-success-light' : 'text-neutral-500'}>
        {value ? 'Yes' : 'No'}
      </span>
    )
  }

  if (value === null || value === undefined || value === '') {
    return <span className="text-neutral-500">Not set</span>
  }

  if (column.endsWith('At') && typeof value === 'string') {
    const date = new Date(value)
    // "3 days ago" is what you want to know when triaging a queue; the exact
    // timestamp stays available on hover for when you need it.
    return (
      <span className="whitespace-nowrap text-neutral-500" title={formatDateTime(date)}>
        {relativeDate(date)}
      </span>
    )
  }

  if (Array.isArray(value)) {
    const list = value.join(', ')
    return (
      <span className={`${CELL_TEXT} text-neutral-400`} title={list.length > 30 ? list : undefined}>
        {list || 'None'}
      </span>
    )
  }

  const text = String(value)
  return (
    <span className={CELL_TEXT} title={text.length > 60 ? text : undefined}>
      {text}
    </span>
  )
}

/**
 * Deletion asks for the record's name to be typed back for the destructive
 * cases. A one-click confirm on a table row is how the wrong row goes.
 */
function ConfirmDelete({
  resource, row, onCancel, onConfirm,
}: {
  resource: ResourceName
  row: Row
  onCancel: () => void
  onConfirm: () => void | Promise<void>
}) {
  const spec: ResourceSpec = ADMIN_RESOURCES[resource]
  const label = String(row.username ?? row.name ?? row.caption ?? row.content ?? row.id ?? '')
  // Removing an account takes its photos, likes and comments with it.
  const heavy = resource === 'users'
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const expected = String(row.username ?? row.id ?? '')
  const consequence = deleteConsequence(resource)

  return (
    <ConfirmDialog
      open
      title={`Delete this ${spec.label.toLowerCase()}?`}
      confirmLabel={`Delete ${spec.label.toLowerCase()}`}
      busyLabel="Deleting…"
      confirmDisabled={heavy && typed !== expected}
      initialFocus={heavy ? inputRef : undefined}
      onConfirm={onConfirm}
      onClose={onCancel}
    >
      <p className="mb-4 break-words text-neutral-300">{label.slice(0, 140) || 'Untitled'}</p>

      {consequence && (
        <p className="mb-4">
          {consequence}{heavy && ' This cannot be undone.'}
        </p>
      )}

      {heavy && (
        <>
          <FieldLabel htmlFor="delete-confirm">
            Type <span className="font-mono text-white">{expected}</span> to confirm
          </FieldLabel>
          <FieldInput
            id="delete-confirm"
            ref={inputRef}
            value={typed}
            onChange={e => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </>
      )}
    </ConfirmDialog>
  )
}
