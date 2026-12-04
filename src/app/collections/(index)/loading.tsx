import { PageSkeleton, PageHeaderSkeleton, AlbumGridSkeleton } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** The collection cards are album cards, so they wait as album cards. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        <PageHeaderSkeleton description={false} />
        <AlbumGridSkeleton count={3} />
      </div>
    </PageSkeleton>
  )
}
