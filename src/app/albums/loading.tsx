import { PageSkeleton, PageHeaderSkeleton, TabsSkeleton, AlbumGridSkeleton } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** Your albums: the title with its New album button, the two tabs, then the cards. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass()} ${pagePaddingClass}`}>
        <PageHeaderSkeleton description={false} action />
        <TabsSkeleton widths={['w-14', 'w-16']} className="mb-8" />
        <AlbumGridSkeleton count={6} />
      </div>
    </PageSkeleton>
  )
}
