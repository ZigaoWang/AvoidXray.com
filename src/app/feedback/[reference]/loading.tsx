import { PageSkeleton, PageHeaderSkeleton, Bar, ThreadSkeleton } from '@/components/ui/Skeleton'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/** The thread is a database read behind a rate limit, so it can take a moment. */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className={`${pageColumnClass('form')} ${pagePaddingClass}`}>
        <PageHeaderSkeleton />
        {/* The status box. */}
        <Bar className="mb-8 h-20 w-full" delay={80} />
        <ThreadSkeleton label="Loading your message" />
      </div>
    </PageSkeleton>
  )
}
