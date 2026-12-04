import { PageSkeleton, TabsSkeleton, MasonrySkeleton, Bar } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** All / Photos / Films / Cameras / People / Albums, as the page renders them. */
const TAB_WIDTHS = ['w-8', 'w-20', 'w-16', 'w-20', 'w-16', 'w-16']

export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
        {/* The title alone, then the box: search has no line under its title.
            h-9 md:h-10 is the line height of text-3xl md:text-4xl. */}
        <Bar className="mb-6 h-9 w-40 md:h-10" />
        {/* The search box and its button, at field height, so the results
            do not drop by its height when they arrive. */}
        <div className="mb-8 flex gap-2">
          <Bar className="h-10 flex-1 pointer-coarse:h-11" />
          <Bar className="h-10 w-24 pointer-coarse:h-11" delay={160} />
        </div>
        {/* The tab row was missing entirely once, so the results jumped down
            by its height the moment they arrived. */}
        <TabsSkeleton widths={TAB_WIDTHS} className="mb-8 overflow-x-auto" />
        <MasonrySkeleton count={12} />
      </div>
    </PageSkeleton>
  )
}
