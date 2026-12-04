import { PageSkeleton, MasonrySkeleton, PhotosHeaderSkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** One album: the breadcrumb, the header lines, then the photos. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass()} ${pagePaddingClass}`}>
        {/* h-5: the breadcrumb is text-sm, which is a 20px line. */}
        <Bar className="mb-6 h-5 w-44" />

        {/* No panel around the header any more: the page opens on bare lines
            like the film and camera pages do, so a border and twelve units of
            padding here would be an edge that vanishes on arrival. */}
        <div className="mb-8">
          {/* h-9 md:h-10: the name is text-3xl md:text-4xl. */}
          <Bar className="h-9 w-72 max-w-full md:h-10" />
          {/* The description is optional. Reserved anyway: it is one text-base
              line, and the albums people follow links to are the ones whose
              owners wrote something. */}
          <Bar className="mt-3 h-6 w-full max-w-2xl" delay={160} />

          {/* The byline: a 24px avatar, a name and the photo count, all on
              one line now rather than in two bordered boxes. The avatar is
              what sets the row's height. */}
          <div className="mt-3 flex items-center gap-2">
            <Bar className="h-6 w-6" delay={320} />
            <Bar className="h-5 w-32" delay={320} />
          </div>
          {/* No three-dot menu: it is drawn only for the album's owner, and a
              fallback does not know who is looking. It sits to the right of
              these lines rather than above them, so leaving it out moves
              nothing. */}
        </div>

        {/* The "Photos" heading, then the search and the count. */}
        <PhotosHeaderSkeleton search />
        <MasonrySkeleton count={12} />
      </div>
    </PageSkeleton>
  )
}
