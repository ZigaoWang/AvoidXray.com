import { PageSkeleton, CatalogIndexSkeleton } from '@/components/ui/Skeleton'

export default function Loading() {
  return (
    <PageSkeleton>
      <CatalogIndexSkeleton action />
    </PageSkeleton>
  )
}
