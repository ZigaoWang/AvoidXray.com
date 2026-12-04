import { requireAdminPage } from '@/lib/admin/auth'
import ModerationQueue from './ModerationQueue'
import PageHeader from '@/components/ui/PageHeader'

/**
 * Product images contributors proposed for cameras and film stocks. The counts
 * are in the section headings the queue draws, so the page adds none.
 */
export default async function ModerationPage() {
  await requireAdminPage()

  return (
    <div>
      <PageHeader title="Catalog images" description="Product images proposed for cameras and films." />
      <ModerationQueue />
    </div>
  )
}
