import { prisma } from '@/lib/db'
import { randomSeed } from '@/lib/seededShuffle'
import type { RandomFeedRow } from '@/lib/photoFeed'
import Header from '@/components/Header'
import PageHeader from '@/components/ui/PageHeader'
import MasonryGrid from '@/components/MasonryGrid'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import type { Metadata } from 'next'
import { bylineUserSelect } from '@/lib/publicUser'
import { feedOrderBy, feedScopeQuery, feedWhere, isFeedPeriod, isFeedTab, RANDOM_FEED_SELECT, type FeedPeriod, type FeedScope, type FeedTab } from '@/lib/photoFeed'
import { withLikeCounts } from '@/lib/counts'
import { hiddenUserIds } from '@/lib/blocks'
import { OG_BASE, OG_DEFAULT_IMAGE } from '@/lib/seo/site'
import GridToolbar from '@/components/GridToolbar'
import { FilterGroups, type FilterChoiceGroup } from '@/components/FilterDisclosure'
import { AppliedFilterChip } from '@/components/ui/FilterPill'
import { plural } from '@/lib/plural'
import SuggestedPhotographers from '@/components/SuggestedPhotographers'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import { publicFeedCount } from '@/lib/publicCache'

const description = 'Film photographs from the AvoidXray community, each tagged with the film stock and camera it was shot on.'

export const metadata: Metadata = {
  title: 'Explore',
  description,
  openGraph: {
    ...OG_BASE,
    title: 'Explore – AvoidXray',
    description,
    url: 'https://avoidxray.com/explore',
      images: [OG_DEFAULT_IMAGE],
    },
  alternates: {
    canonical: 'https://avoidxray.com/explore',
  },
}

export const dynamic = 'force-dynamic'

/** Named as every sort on the site names these orders. */
const SORTS = [
  { value: 'random', label: 'Random' },
  { value: 'recent', label: 'Newest' },
  { value: 'popular', label: 'Most liked' },
] as const

/** Most liked's windows, most recent first. All time is the default. */
const PERIODS: { value: FeedPeriod | 'all'; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string }> }) {
  const { tab = 'random', period: periodParam } = await searchParams
  const session = await getServerSession(authOptions)
  const userId = (session?.user as { id?: string } | undefined)?.id
  // Following needs an account. Signed out, a shared link to it showed "No
  // photos from people you follow yet" under a tab row that did not list it.
  const activeTab: FeedTab = isFeedTab(tab) && (tab !== 'following' || userId) ? tab : 'random'
  // Popular over all time is the same few photos on every visit; a window
  // lets newer work reach the top.
  const period = activeTab === 'popular' && isFeedPeriod(periodParam) ? periodParam : null
  const scope: FeedScope = period ? { period } : {}

  const [following, hidden] = await Promise.all([
    userId
      ? prisma.follow.findMany({
          where: { followerId: userId },
          select: { followingId: true }
        })
      : [],
    hiddenUserIds(userId),
  ])
  const followingIds = following.map(f => f.followingId)

  // A fresh order on every visit, which is what a Random tab is for.
  //
  // The seed is generated here and handed to the grid, which forwards it to
  // /api/photos as the reader scrolls, so the first screen and everything after
  // it come from one ordering. Without a shared seed the two disagreed and
  // MasonryGrid's dedupe silently dropped whatever appeared in both.
  //
  // Returning from a photo does not re-roll this: infinite mode restores the
  // exact photo list, offset and seed it cached before navigating away.
  const randomOrderSeed = randomSeed()

  let photos
  if (activeTab === 'random') {
    const rows = await prisma.$queryRaw`
      ${RANDOM_FEED_SELECT}
      WHERE p.kind = 'community' AND p."uploadComplete" AND p."deletedAt" IS NULL AND p.visibility = 'public' AND p.screening = 'clear'
        AND (${hidden.length === 0} OR p."userId" <> ALL(${hidden}))
      ORDER BY md5(p.id || ${randomOrderSeed})
      LIMIT 21
    ` as RandomFeedRow[]
    photos = await withLikeCounts(rows)
  } else {
    // Ordering comes from the shared helper so this first screen cannot drift
    // from the pages /api/photos serves after it.
    const rows = await prisma.photo.findMany({
      where: feedWhere(activeTab, followingIds, scope, hidden),
      include: {
      user: { select: bylineUserSelect },
      // Narrowed to what the grid reads. `filmStock: true, camera: true`
      // shipped all 33 and 41 columns per photo, summary and the
      // multi-paragraph description included, thirty times a scroll page --
      // about nine times the bytes for the same rendering. `manufacturer` is
      // in the list because displayName prefers it over brand for a film, and
      // dropping it would quietly change the alt text, which is the only
      // thing describing a scan to an image crawler.
      filmStock: { select: { name: true, brand: true, manufacturer: true } },
      camera: { select: { name: true, brand: true } },
    },
      orderBy: feedOrderBy(activeTab),
      take: 21
    })
    photos = await withLikeCounts(rows)
  }

  const userLikes = userId ? await prisma.like.findMany({
    where: { userId, photoId: { in: photos.map(p => p.id) } },
    select: { photoId: true }
  }) : []
  const likedIds = new Set(userLikes.map(l => l.photoId))

  const hasMore = photos.length > 20
  const initialPhotos = (hasMore ? photos.slice(0, 20) : photos).map(p => ({ ...p, liked: likedIds.has(p.id) }))
  const nextOffset = hasMore ? 20 : null

  // The count of what this view holds, as every grid's toolbar carries.
  // Shared between visits where it is the same for everyone; Following and a
  // viewer with blocks count their own.
  const total = activeTab !== 'following' && hidden.length === 0
    ? await publicFeedCount(activeTab, period)
    : await prisma.photo.count({ where: feedWhere(activeTab, followingIds, scope, hidden) })

  // Explore's orders are a sort like every other grid's, in the same control.
  // Following and the Most liked window narrow what is shown, so they sit
  // behind Filters.
  //
  // Following keeps one order. The feed treats it as a tab of its own
  // (FeedTab 'following', ordered newest first by feedOrderBy), and
  // /api/photos and the photo page's prev/next read the order from that same
  // tab value, so a following feed in Most liked or Random order would need a
  // following flag in the feed scope, which lives outside this page. Until
  // then the sort stays in view, fixed on Newest, and says why. Old
  // ?tab=following addresses are this same view.
  const sortHref = (tab: string) => (tab === 'random' ? '/explore' : `/explore?tab=${tab}`)
  const periodHref = (value: FeedPeriod | null) => (value ? `/explore?tab=popular&period=${value}` : '/explore?tab=popular')
  const onFollowing = activeTab === 'following'

  const groups: FilterChoiceGroup[] = [
    ...(userId ? [{
      key: 'from',
      label: 'From',
      choices: [{ value: 'following', label: 'People you follow', active: onFollowing, href: onFollowing ? '/explore' : '/explore?tab=following' }],
    }] : []),
    ...(activeTab === 'popular' ? [{
      key: 'period',
      label: 'Posted',
      choices: PERIODS.filter(p => p.value !== 'all').map(p => ({
        value: p.value,
        label: p.label,
        active: period === p.value,
        href: periodHref(period === p.value ? null : (p.value as FeedPeriod)),
      })),
    }] : []),
  ]

  return (
    <PageShell header={<Header />}>

      <PageMain>
        <PageHeader title="Explore" />
        <GridToolbar
          count={plural(total, 'photo')}
          sort={{
            label: 'Sort',
            active: onFollowing ? 'recent' : activeTab,
            options: SORTS.map(option => ({ ...option, href: sortHref(option.value) })),
            disabled: onFollowing ? { note: 'Photos from people you follow are shown newest first.' } : undefined,
          }}
          filters={groups.length > 0 ? {
            applied: (onFollowing ? 1 : 0) + (period ? 1 : 0),
            panel: <FilterGroups groups={groups} />,
          } : undefined}
          chips={onFollowing || period ? (
            <>
              {onFollowing && <AppliedFilterChip group="From" label="People you follow" href="/explore" />}
              {period && (
                <AppliedFilterChip group="Posted" label={PERIODS.find(p => p.value === period)!.label} href={periodHref(null)} />
              )}
            </>
          ) : undefined}
        />

        <MasonryGrid
          initialPhotos={initialPhotos}
          initialOffset={nextOffset}
          tab={activeTab}
          seed={activeTab === 'random' ? randomOrderSeed : undefined}
          scopeQuery={feedScopeQuery(scope)}
          emptyMessage={
            activeTab === 'following' ? 'No photos from people you follow yet'
            : period ? `No photos posted ${PERIODS.find(p => p.value === period)!.label.toLowerCase()}`
            : 'No photos yet'
          }
          emptyLink={
            activeTab === 'following' && followingIds.length > 0 ? { href: '/explore', text: 'Browse every photo' }
            : period ? { href: '/explore?tab=popular', text: 'See all time' }
            : undefined
          }
        />

        {activeTab === 'following' && userId && initialPhotos.length === 0 && (
          <SuggestedPhotographers viewerId={userId} exclude={[...followingIds, ...hidden]} />
        )}
      </PageMain>

    </PageShell>
  )
}
