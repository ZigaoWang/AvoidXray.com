import { prisma } from '@/lib/db'
import { requireAdminPage } from '@/lib/admin/auth'
import ScreenedPhoto from './ScreenedPhoto'
import PageHeader from '@/components/ui/PageHeader'
import SectionHeader from '@/components/ui/SectionHeader'
import EmptyState from '@/components/ui/EmptyState'
import { plural } from '@/lib/plural'

/**
 * Photos the automatic nudity check held, and the ones an admin kept hidden.
 *
 * Also says how many uploads are still waiting for the check. Those are
 * invisible to everyone but their owners, so a queue that is not moving means
 * the vision worker is down and new photos are not appearing.
 */

/** Waiting longer than this means the worker is not keeping up, or not running. */
const STALE_MINUTES = 10

/** Shown at once, oldest held first and most recently hidden first. */
const HELD_LIMIT = 100
const HIDDEN_LIMIT = 50

export default async function ScreeningPage() {
  await requireAdminPage()
  const select = {
    id: true, thumbnailPath: true, nudityScore: true, screening: true, createdAt: true,
    user: { select: { username: true } },
  } as const
  const heldWhere = { screening: 'HELD', uploadComplete: true } as const
  const hiddenWhere = { screening: 'REJECTED', uploadComplete: true } as const
  const [held, rejected, heldCount, hiddenCount, pending, oldestPending] = await Promise.all([
    // Finished uploads only. One abandoned before it was finished is deleted
    // by the cleanup job within the hour; deciding it would be wasted work.
    prisma.photo.findMany({ where: heldWhere, orderBy: { createdAt: 'asc' }, take: HELD_LIMIT, select }),
    prisma.photo.findMany({ where: hiddenWhere, orderBy: { updatedAt: 'desc' }, take: HIDDEN_LIMIT, select }),
    prisma.photo.count({ where: heldWhere }),
    prisma.photo.count({ where: hiddenWhere }),
    prisma.photo.count({ where: { screening: 'PENDING', uploadComplete: true } }),
    prisma.photo.findFirst({ where: { screening: 'PENDING', uploadComplete: true }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
  ])
  // Rendered per request; the clock read is the point.
  // eslint-disable-next-line react-hooks/purity
  const waitedMinutes = oldestPending ? Math.floor((Date.now() - oldestPending.createdAt.getTime()) / 60_000) : 0

  const toCard = (p: (typeof held)[number]) => ({
    id: p.id,
    thumbnailPath: p.thumbnailPath,
    nudityScore: p.nudityScore,
    screening: p.screening as 'HELD' | 'REJECTED',
    // Archive photos are never screened; the fallback only satisfies the type.
    username: p.user?.username ?? 'archive',
    createdAt: p.createdAt.toISOString(),
  })

  return (
    <div>
      <PageHeader title="Waiting for review" description="Photos the nudity check held after they were stored. Only their owners and admins see them until you decide." />

      {pending === 0 && heldCount === 0 && rejected.length === 0 ? (
        // One line for an idle queue. It used to say so three times: no
        // uploads waiting for the check, a "Waiting for a decision (0)"
        // heading, and "Nothing is held" under it.
        <EmptyState size="compact" message="No photos waiting for review" />
      ) : (
        <>
          <p className={`mb-8 text-sm ${waitedMinutes >= STALE_MINUTES ? 'text-brand-light' : 'text-neutral-400'}`}>
            {pending === 0
              ? 'No uploads waiting for the check.'
              : `${plural(pending, 'upload')} waiting for the check, the oldest for ${plural(waitedMinutes, 'minute')}.`}
            {waitedMinutes >= STALE_MINUTES && ' The vision worker may be down: check pm2 for avoidxray-vision.'}
          </p>

          <section className="mb-10">
            <SectionHeader title={`Waiting for a decision (${heldCount.toLocaleString('en-US')})`} className="mb-4" />
            {heldCount > held.length && (
              <p className="mb-4 text-sm text-neutral-400">Showing the oldest {held.length}. The rest appear as these are decided.</p>
            )}
            {held.length === 0 ? (
              <EmptyState size="compact" message="No photos held" />
            ) : (
              <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                {held.map(p => <ScreenedPhoto key={p.id} photo={toCard(p)} />)}
              </ul>
            )}
          </section>

          {rejected.length > 0 && (
            <section>
              <SectionHeader title={`Kept hidden (${hiddenCount.toLocaleString('en-US')})`} className="mb-4" />
              {hiddenCount > rejected.length && (
                <p className="mb-4 text-sm text-neutral-400">Showing the {rejected.length} hidden most recently.</p>
              )}
              <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                {rejected.map(p => <ScreenedPhoto key={p.id} photo={toCard(p)} />)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
