import { Bar, PageHeaderSkeleton } from '@/components/ui/Skeleton'

/**
 * Inside the admin frame, which stays put: the find box and the sections are
 * the layout's, so only the page's own column waits. Server pages here run a
 * dozen counts before anything shows, and nothing said so.
 */
export default function Loading() {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">Loading</span>
      <PageHeaderSkeleton />
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Bar key={i} className="h-12 w-full" delay={(i % 5) * 120} />
        ))}
      </div>
    </div>
  )
}
