import { PageSkeleton, AlbumFormSkeleton } from '@/components/ui/Skeleton'

/**
 * The album form, as the edit route waits for it. Without this the route fell
 * back to /albums/loading.tsx and showed the index's tabs and album cards on
 * the way to an empty form.
 */
export default function Loading() {
  return (
    <PageSkeleton>
      <AlbumFormSkeleton />
    </PageSkeleton>
  )
}
