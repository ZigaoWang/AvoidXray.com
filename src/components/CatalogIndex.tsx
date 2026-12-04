import type { ReactNode } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import JsonLd from '@/components/JsonLd'
import BrowseFilters, { type FilterGroup } from '@/components/BrowseFilters'
import EmptyState from '@/components/ui/EmptyState'
import { GearBrowseCard, type BrowseCardGear } from '@/components/GearCard'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { CATALOG_SORTS, CATALOG_SORT_LABELS, type CatalogSort } from '@/lib/catalogSort'
import type { PreviewPhoto } from '@/lib/previewPhotos'

/**
 * The value a query parameter asks for, if any record carries it.
 *
 * Every filter on the three indexes is checked this way. A hand-typed
 * ?iso=abc lit an "ISO abc" chip and filtered everything out, because only
 * some of the groups were checked and each page checked them differently.
 */
export function knownValue<T>(
  wanted: string | null | undefined,
  records: readonly T[],
  valueOf: (record: T) => string | readonly string[] | null | undefined,
): string | undefined {
  const value = wanted?.trim()
  if (!value) return undefined
  return records.some(record => {
    const carried = valueOf(record)
    return typeof carried === 'string' ? carried === value : Boolean(carried?.includes(value))
  })
    ? value
    : undefined
}

export interface CatalogIndexItem {
  id: string
  href: string
  gear: BrowseCardGear
  previews: PreviewPhoto[]
  photoCount: number
  /** One more fact after the photo count, such as a lab's city. */
  extraFact?: string
}

/**
 * Films, cameras and labs: one page with three data sets.
 *
 * The three were written out separately and had drifted: different
 * descriptions, an empty state without an icon on one, query parameters
 * checked on some groups and not others. Each route now loads and filters its
 * own records and hands them here, so the header, the filter bar, the empty
 * state and the card are the same on all three.
 */
export default function CatalogIndex({
  kind,
  title,
  description,
  action,
  emptyHint,
  emptyAction,
  basePath,
  noun,
  icon,
  groups,
  active,
  sort,
  sortParam,
  total,
  items,
}: {
  kind: 'film' | 'camera' | 'lab'
  title: string
  /** A line under the title. The indexes dropped theirs: each restated the title. */
  description?: string
  /** The header's add button, where the kind has one. */
  action?: ReactNode
  /** How an entry gets into an empty catalog, where the header has no add button. */
  emptyHint?: string
  emptyAction?: { href: string; label: string }
  basePath: string
  noun: { one: string; other: string }
  icon: ReactNode
  groups: FilterGroup[]
  /** The checked value per filter group, from knownValue. */
  active: Record<string, string | undefined>
  sort: CatalogSort
  /** The sort as written in the address, so a default order keeps the plain URL. */
  sortParam: string | undefined
  /** Records before filtering. */
  total: number
  /** Records after filtering, in display order. */
  items: CatalogIndexItem[]
}) {
  const filtered = Object.values(active).some(Boolean)
  // Clearing keeps the order the reader chose.
  const clearHref = sort === 'photos' ? basePath : `${basePath}?sort=${sort}`

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: title, path: basePath },
        ])}
      />

      <PageHeader title={title} description={description} action={action} />

      {/* A count of zero and an order over nothing say nothing, so an empty
          catalog shows only its empty state. A filtered one keeps the bar, so
          the filter can be seen and taken off. */}
      {(total > 0 || filtered) && <BrowseFilters
        basePath={basePath}
        active={{ ...active, sort: sortParam === sort ? sort : undefined }}
        shown={items.length}
        total={total}
        noun={noun}
        sort={{ key: 'sort', values: CATALOG_SORTS, labels: CATALOG_SORT_LABELS, defaultValue: 'photos' }}
        groups={groups}
      />}

      {items.length === 0 ? (
        <EmptyState
          icon={icon}
          message={filtered ? 'Nothing matches' : `No ${noun.other} yet`}
          hint={filtered ? undefined : emptyHint}
          action={filtered ? { href: clearHref, label: 'Clear filters' } : emptyAction}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item, cardIndex) => (
            <GearBrowseCard
              key={item.id}
              kind={kind}
              gear={item.gear}
              href={item.href}
              previews={item.previews}
              photoCount={item.photoCount}
              cardIndex={cardIndex}
              extraFact={item.extraFact}
              // h2: the cards sit directly under the page's h1.
              as="h2"
            />
          ))}
        </div>
      )}
    </>
  )
}
