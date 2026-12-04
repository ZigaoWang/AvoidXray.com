import { prisma } from '@/lib/db'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { plural } from '@/lib/plural'
import FollowButton from './FollowButton'
import PersonRow from './PersonRow'
import SectionHeader from './ui/SectionHeader'

/**
 * Photographers to follow, for a Following feed with nothing in it.
 *
 * The empty feed used to link to the random tab, which has no follow controls,
 * so following someone meant opening a photo, then the profile, then pressing
 * Follow, once per person. These are the accounts with the most public photos
 * the viewer does not already follow, each with its own Follow button.
 */
export default async function SuggestedPhotographers({
  viewerId,
  exclude,
}: {
  viewerId: string
  /** Already followed, and blocked in either direction. */
  exclude: string[]
}) {
  const top = await prisma.photo.groupBy({
    by: ['userId'],
    where: { ...PUBLIC_PHOTO, userId: { notIn: [viewerId, ...exclude] } },
    _count: { _all: true },
    orderBy: { _count: { userId: 'desc' } },
    take: 6,
  })
  if (top.length === 0) return null

  const users = await prisma.user.findMany({
    where: { id: { in: top.flatMap(t => (t.userId ? [t.userId] : [])) } },
    select: { id: true, username: true, name: true, avatar: true },
  })
  const byId = new Map(users.map(u => [u.id, u]))

  return (
    <section className="mt-12">
      <SectionHeader title="Photographers to follow" className="mb-4" />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {top.map(({ userId, _count }) => {
          const user = userId ? byId.get(userId) : undefined
          if (!user) return null
          return (
            <li key={userId}>
              <PersonRow
                framed
                user={user}
                detail={plural(_count._all, 'photo')}
                action={<FollowButton username={user.username} initialFollowing={false} />}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
