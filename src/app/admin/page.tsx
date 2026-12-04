import Link from 'next/link'
import { COMMUNITY_PHOTO } from '@/lib/photoVisibility'
import Stat from '@/components/ui/Stat'
import { requireAdminPage } from '@/lib/admin/auth'
import { prisma } from '@/lib/db'
import { plural } from '@/lib/plural'
import PageHeader from '@/components/ui/PageHeader'
import SectionHeader from '@/components/ui/SectionHeader'
import { focusRingInset } from '@/components/ui/focus'

/**
 * Overview.
 *
 * Counts only. This page used to load every user, every published photo with
 * four joins each, and every camera and film stock, then serialize the lot into
 * the HTML: around a thousand fully-hydrated photo records on one request,
 * growing with the site. Each section now pages its own data.
 */
export default async function AdminOverview() {
  await requireAdminPage()
  const [
    users, photos, published, unfinished, privatePhotos,
    comments, likes, cameras, films, albums, notes,
    openReports, pendingRevisions, pendingImages, heldPhotos, openFeedback,
    recentPhotos, recentUsers,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.photo.count({ where: COMMUNITY_PHOTO }),
    prisma.photo.count({ where: { ...COMMUNITY_PHOTO, uploadComplete: true, visibility: 'PUBLIC' } }),
    prisma.photo.count({ where: { ...COMMUNITY_PHOTO, uploadComplete: false } }),
    prisma.photo.count({ where: { ...COMMUNITY_PHOTO, visibility: 'PRIVATE' } }),
    prisma.comment.count(),
    prisma.like.count(),
    prisma.camera.count(),
    prisma.filmStock.count(),
    prisma.collection.count(),
    prisma.communityNote.count(),
    // The queues, counted the way each queue page counts them.
    prisma.report.count({ where: { status: 'OPEN' } }),
    prisma.revision.count({ where: { status: 'PENDING' } }),
    prisma.moderationSubmission.count({ where: { status: 'pending', resourceType: { in: ['camera', 'filmstock'] } } }),
    prisma.photo.count({ where: { screening: 'HELD', uploadComplete: true } }),
    prisma.feedback.count({ where: { status: 'OPEN' } }),
    prisma.photo.count({ where: { ...COMMUNITY_PHOTO, createdAt: { gte: sevenDaysAgo() } } }),
    prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo() } } }),
  ])

  // One row per queue with something in it, in the nav's order.
  const queues = [
    { href: '/admin/reports', label: plural(openReports, 'open report'), count: openReports },
    { href: '/admin/revisions', label: plural(pendingRevisions, 'proposed change'), count: pendingRevisions },
    { href: '/admin/moderation', label: plural(pendingImages, 'catalog image'), count: pendingImages },
    { href: '/admin/screening', label: plural(heldPhotos, 'held photo'), count: heldPhotos },
    { href: '/admin/feedback', label: plural(openFeedback, 'new feedback message', 'new feedback messages'), count: openFeedback },
  ].filter(q => q.count > 0)

  return (
    <div>
      <PageHeader title="Overview" />

      <section className="mb-10">
        <SectionHeader title="Waiting for you" className="mb-3" />
        {queues.length === 0 ? (
          <p className="text-sm text-neutral-500">Every queue is empty</p>
        ) : (
          <ul className="divide-y divide-neutral-800 border border-neutral-800">
            {queues.map(queue => (
              <li key={queue.href}>
                <Link
                  href={queue.href}
                  className={`flex min-h-11 items-center justify-between gap-4 px-4 py-3 text-sm text-white
                             transition-colors hover:bg-neutral-900 ${focusRingInset}`}
                >
                  <span>{queue.label}</span>
                  <span className="text-neutral-500" aria-hidden>&rarr;</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Photos" value={photos} href="/admin/photos">{`${published.toLocaleString('en-US')} public`}</Stat>
        <Stat label="Users" value={users} href="/admin/users">{`${recentUsers.toLocaleString('en-US')} new this week`}</Stat>
        <Stat label="Comments" value={comments} href="/admin/comments" />
        <Stat label="Likes" value={likes} />
        <Stat label="Cameras" value={cameras} href="/admin/cameras" />
        <Stat label="Films" value={films} href="/admin/films" />
        <Stat label="Albums" value={albums} href="/admin/albums" />
        <Stat label="Community notes" value={notes} href="/admin/notes" />
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Not finished" value={unfinished} href="/admin/photos?filter=unpublished">
          Deleted an hour after upload
        </Stat>
        <Stat label="Private photos" value={privatePhotos} href="/admin/photos?filter=private" />
        <Stat label="Uploaded this week" value={recentPhotos} />
      </section>
    </div>
  )
}

function sevenDaysAgo(): Date {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
}
