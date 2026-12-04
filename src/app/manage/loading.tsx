import { PageSkeleton, PageHeaderSkeleton, TabsSkeleton, ThumbGridSkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** Your photos: the title, the two tabs, the search and sort, the Filters line, then the grid. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass()} ${pagePaddingClass}`}>
        <PageHeaderSkeleton description={false} />
        <TabsSkeleton widths={['w-14', 'w-16']} className="mb-8" />

        {/* The search field and the sort. */}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Bar className="h-8 w-full sm:w-auto sm:min-w-[240px] sm:flex-1" />
          <Bar className="h-8 w-[214px]" delay={80} />
        </div>
        {/* The Filters button, then the count at the far end. */}
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <Bar className="h-8 w-[101px]" />
          <Bar className="ml-auto h-5 w-20" delay={160} />
        </div>

        <ThumbGridSkeleton />
      </div>
    </PageSkeleton>
  )
}
