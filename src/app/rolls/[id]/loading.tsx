import { PageSkeleton, MasonrySkeleton, PhotosHeaderSkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** One roll: breadcrumb, its name and line, the byline, then the photos. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        {/* h-5: the breadcrumb is text-sm, a 20px line. */}
        <Bar className="mb-6 h-5 w-56 max-w-full" />
        <div className="mb-8">
          {/* h-9 md:h-10: the name is text-3xl md:text-4xl. */}
          <Bar className="h-9 w-72 max-w-full md:h-10" />
          <Bar className="mt-3 h-9 w-80 max-w-full pointer-coarse:h-11" delay={160} />
          <div className="mt-3 flex items-center gap-2">
            <Bar className="h-6 w-6" delay={320} />
            <Bar className="h-5 w-32" delay={320} />
          </div>
        </div>
        <PhotosHeaderSkeleton />
        <MasonrySkeleton count={12} />
      </div>
    </PageSkeleton>
  )
}
