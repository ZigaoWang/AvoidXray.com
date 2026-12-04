import { PageSkeleton, MasonrySkeleton, PhotosHeaderSkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** One collection: breadcrumb, its name and credits, then the photos. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        {/* h-5: the breadcrumb is text-sm, a 20px line. */}
        <Bar className="mb-6 h-5 w-56 max-w-full" />
        <div className="mb-8 max-w-3xl">
          {/* h-9 md:h-10: the name is text-3xl md:text-4xl. */}
          <Bar className="h-9 w-72 max-w-full md:h-10" />
          <Bar className="mt-4 h-24 w-full" delay={160} />
        </div>
        <PhotosHeaderSkeleton />
        <MasonrySkeleton count={12} />
      </div>
    </PageSkeleton>
  )
}
