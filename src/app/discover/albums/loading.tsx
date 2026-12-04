import { PageSkeleton, PageHeaderSkeleton, AlbumGridSkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        <PageHeaderSkeleton description={false} />
        {/* The album count, a text-sm line above the cards. */}
        <Bar className="mb-8 h-5 w-20" />
        <AlbumGridSkeleton count={6} />
      </div>
    </PageSkeleton>
  )
}
