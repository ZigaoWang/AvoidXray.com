import { PageSkeleton, PageHeaderSkeleton, FilterBarSkeleton, MasonrySkeleton } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/**
 * The title, then the toolbar every grid has (the count, the sort, and
 * Filters for a signed-in reader), then the photos. A loading file cannot read
 * the session, and a missing Filters button changes nothing below it.
 */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        <PageHeaderSkeleton description={false} />
        <FilterBarSkeleton />
        <MasonrySkeleton count={16} />
      </div>
    </PageSkeleton>
  )
}
