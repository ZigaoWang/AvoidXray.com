import CleanupButton from '../CleanupButton'
import OrphanCleanupButton from '../OrphanCleanupButton'
import OSSSyncButton from '../OSSSyncButton'
import PageHeader from '@/components/ui/PageHeader'

/**
 * The destructive operational tools, gathered in one place rather than sitting
 * beside the content tables where they can be hit by accident.
 */
export default function MaintenancePage() {
  return (
    <div>
      <PageHeader title="Maintenance" description="Storage and housekeeping. Deletions here cannot be undone." />

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="border border-neutral-800 p-4">
          <h2 className="mb-1 text-sm font-medium text-white">Orphaned files</h2>
          <p className="mb-3 text-xs text-neutral-400">
            Files in storage that no photo, avatar, catalog image or image submission points at.
          </p>
          <OSSSyncButton />
        </section>

        <section className="border border-neutral-800 p-4">
          <h2 className="mb-1 text-sm font-medium text-white">Unfinished uploads</h2>
          <p className="mb-3 text-xs text-neutral-400">
            Uploads left unfinished for over an hour. The hourly cleanup deletes these; this runs it now.
          </p>
          <CleanupButton />
        </section>

        <section className="border border-neutral-800 p-4 sm:col-span-2">
          <h2 className="mb-1 text-sm font-medium text-white">Leftover records</h2>
          <p className="mb-3 text-xs text-neutral-400">
            Notifications and image submissions from deleted accounts.
          </p>
          <OrphanCleanupButton />
        </section>
      </div>
    </div>
  )
}
