import GridToolbar from '@/components/GridToolbar'
import { sectionHeadingClass } from '@/components/ui/PageHeader'
import { plural } from '@/lib/plural'
import { SAMPLE_ORDERS, SAMPLE_ORDER_LABELS, type SampleOrder } from '@/lib/feedFirstPage'

/**
 * The heading over a page's photos, then the toolbar every grid has: a search
 * where the photos can be searched, how many there are, and the order where
 * they can be reordered.
 *
 * The film, camera, pairing, lab, roll, collection and album pages each drew
 * this by hand, with the count in the subtitle on some and beside the search
 * on others. A roll keeps its owner's order, and a collection and an album
 * theirs, so those pass no `order` and get no sort.
 */
export default function SamplePhotosHeader({
  title,
  summary,
  search,
  count,
  ...sort
}: {
  title: string
  /** A line under the title for what the count does not say, such as "From 14 photographers". */
  summary?: React.ReactNode
  /** A box searching just these photos. */
  search?: React.ReactNode
  /** How many photos the grid holds. With none the toolbar is left out: the grid's empty state says it. */
  count: number
} & (
  | {
      order: SampleOrder
      /** The page's canonical path; the default order is the plain URL. */
      basePath: string
    }
  | { order?: never; basePath?: never }
)) {
  return (
    <div className="mb-6">
      <h2 className={sectionHeadingClass}>{title}</h2>
      {summary && <p className="mt-1 text-sm text-neutral-500">{summary}</p>}
      {count > 0 && (
        <GridToolbar
          className="mt-4"
          search={search}
          count={plural(count, 'photo')}
          // Only where there is something to reorder.
          sort={sort.order && count > 1 ? {
            label: 'Order photos',
            active: sort.order,
            // Off: the photos sit below a description and a list of links,
            // and choosing an order should not throw the reader to the top.
            scroll: false,
            options: SAMPLE_ORDERS.map(value => ({
              value,
              label: SAMPLE_ORDER_LABELS[value],
              href: value === 'random' ? sort.basePath! : `${sort.basePath}?order=${value}`,
            })),
          } : undefined}
        />
      )}
    </div>
  )
}
