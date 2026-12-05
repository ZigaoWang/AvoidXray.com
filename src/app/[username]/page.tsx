import { cache, Fragment } from 'react'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { randomSeed } from '@/lib/seededShuffle'
import { FEED_FIRST_PAGE } from '@/lib/photoFeed'
import { getGearPreviews, getPhotoDays, getProfileFirstPage, noGearPreviews, ownerTileBadges, visibleToViewerSql } from '@/lib/profileFeed'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import FollowButton from '@/components/FollowButton'
import ItemActions from '@/components/ItemActions'
import { ButtonLink, iconButtonClass } from '@/components/ui/Button'
import FollowersModal from '@/components/FollowersModal'
import { profileCountClass, profileCountWordClass, profileCountsClass } from '@/components/ui/Stat'
import ProfileTabs from '@/components/ProfileTabs'
import EmptyState from '@/components/ui/EmptyState'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import type { Metadata } from 'next'
import JsonLd from '@/components/JsonLd'
import { profileJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { OG_BASE, SITE_URL } from '@/lib/seo/site'
import { PUBLIC_PHOTO, visibleToViewer } from '@/lib/photoVisibility'
import { safeHttpUrl } from '@/lib/validation'
import { parseProfileView } from '@/lib/profileView'
import { formatMonth } from '@/lib/formatDate'
import Avatar from '@/components/ui/Avatar'
import AlbumCard from '@/components/AlbumCard'
import AlbumActions from '@/components/AlbumActions'
import Badge from '@/components/ui/Badge'
import { pageTitleCompactClass } from '@/components/ui/PageHeader'
import { focusRing } from '@/components/ui/focus'
import { textLinkQuietClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import { AlbumIcon, PhotoIcon } from '@/components/ui/EmptyState'
import { previewPhotosByAlbum, previewPhotosByGear, groupPreviews } from '@/lib/previewPhotos'
import { photoCountsByRoll, visiblePhotoCountsByAlbum } from '@/lib/counts'
import { PUBLIC_ROLL_SELECT, publicRollText } from '@/lib/publicRoll'
import { plural } from '@/lib/plural'
import PageShell from '@/components/PageShell'
import { pageColumnClass } from '@/components/PageMain'

/**
 * The account, deduplicated per request.
 *
 * generateMetadata and the page body both need it, and Next runs them both for
 * every view. Next dedupes `fetch()` but not a Prisma call, so this was the
 * same query twice on every profile. The select is the union of what the two
 * render; the counts stay out of it, because metadata wants the public number
 * and the page wants this viewer's, and they are not the same query.
 */
const loadUser = cache(async (username: string) =>
  prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      name: true,
      bio: true,
      avatar: true,
      website: true,
      instagram: true,
      twitter: true,
      createdAt: true,
    },
  })
)

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params
  const user = await loadUser(username)

  // notFound() here as well as in the body, so the two agree about what is
  // missing. Neither sets the status: this route has a loading.tsx, so the
  // shell has flushed a 200 before either runs. The 404 comes from src/proxy.ts,
  // which checks before rendering starts.
  if (!user) notFound()

  const displayName = user.name || user.username
  // Their public frames only, as the description has always said: this text is
  // written once and served to everyone, signed in or not.
  const photoCount = await prisma.photo.count({ where: { userId: user.id, ...PUBLIC_PHOTO } })
  const bio = user.bio?.trim()
  const photographs = `${photoCount} film ${photoCount === 1 ? 'photograph' : 'photographs'}`
  const description = bio
    ? `${bio.slice(0, 140)}${bio.length > 140 ? '…' : ''}${photoCount > 0 ? `. ${photographs} on AvoidXray.` : ''}`
    : photoCount > 0
      ? `${photographs} by ${displayName} on AvoidXray, tagged by film stock and camera.`
      : `${displayName} on AvoidXray, a community for film photography.`

  return {
    title: `${displayName} (@${user.username})`,
    description,
    // An account with nothing public is a page with nothing on it, and the
    // sitemap already leaves these out. Links from it are still worth following.
    ...(photoCount === 0 && { robots: { index: false, follow: true } }),
    openGraph: {
      ...OG_BASE,
      title: `${displayName} – AvoidXray`,
      description,
      type: 'profile',
      url: `${SITE_URL}/${username}`,
      // No `images` here on purpose: it was the bare avatar, which previewed
      // as a hard crop of someone's face and was missing entirely for accounts
      // that never set one. opengraph-image.tsx renders a card from their
      // photographs instead, and an explicit value would override that file.
    },
    twitter: {
      card: 'summary_large_image',
      title: `${displayName} (@${user.username})`,
      description,
    },
    alternates: { canonical: `${SITE_URL}/${username}` },
  }
}

/** Set when someone dismisses the getting-started line on their profile. */
const SETUP_DISMISSED_COOKIE = 'avx-setup-dismissed'

/** A website or handle under the bio: 24px under a mouse, 44px under a finger. */
const socialLinkClass = `flex items-center gap-1.5 py-1 text-xs text-neutral-500 hover:text-white transition-colors ${touchLink} ${focusRing}`

/** The profile's bands share the page column and one vertical rhythm. */
const bandClass = `${pageColumnClass('wide')} py-8 md:py-10`

export default async function UserPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { username } = await params
  // The tab, sort and filter now live in the URL, so a link to a filtered
  // profile opens on it and the back button steps back through views.
  const initialView = parseProfileView(await searchParams)
  const session = await getServerSession(authOptions)
  const currentUserId = session?.user ? (session.user as { id: string }).id : null

  const user = await loadUser(username)

  if (!user) notFound()

  const isOwn = currentUserId === user.id

  /**
   * The photos this viewer can see: public ones for everyone else, and every
   * finished, untrashed photo for the owner. Every count, list and strip on
   * the page uses it, so the owner's header, setup line, search and Stats
   * agree with the grid under them, which has always shown their private
   * photos too. Nobody but the owner ever gets the wider rule.
   */
  const visible = isOwn ? visibleToViewer(currentUserId) : PUBLIC_PHOTO

  // Only relevant on someone else's profile, so it is not queried on your own.
  //
  // Both directions are read. Whether you blocked them decides what the
  // actions menu offers; whether either of you blocked the other decides
  // whether their photographs appear at all, because a block is stored once
  // and applied both ways.
  const blocks = currentUserId && !isOwn
    ? await prisma.block.findMany({
        where: {
          OR: [
            { blockerId: currentUserId, blockedId: user.id },
            { blockerId: user.id, blockedId: currentUserId },
          ],
        },
        select: { blockerId: true },
      })
    : []
  const viewerBlockedThem = blocks.some(b => b.blockerId === currentUserId)
  const isBlocked = blocks.length > 0

  // Checked at render as well as on save. Rows written before the API
  // validated this field can still hold anything, including a `javascript:`
  // URL, and this is the only place the value becomes an href.
  const websiteUrl = safeHttpUrl(user.website)

  // A fresh featured order on every visit. Returning from a photo does not
  // re-roll it: the grid runs in paging mode, which restores the exact photo
  // list, offset and seed it cached before navigating away.
  const featuredSeed = randomSeed()
  // None of their work is loaded while a block stands in either direction.
  // /api/photos already refuses to page a blocked account, so this first
  // screen was the only place their photographs still appeared, and they
  // vanished the moment the reader scrolled or changed the sort.
  const firstPage = isBlocked
    ? []
    : await getProfileFirstPage(user.id, featuredSeed, FEED_FIRST_PAGE + 1, currentUserId, initialView.sort)

  const [
    photoCount,
    publicPhotoCount,
    tileBadges,
    followerCount,
    followingCount,
    isFollowingRecord,
    userLikes,
    cameraUsage,
    filmUsage,
    gearPreviews,
    photoDays,
    totalLikes,
  ] = await Promise.all([
    // Three plain counts rather than `_count` on the lookup above, which makes
    // Prisma group the whole of Photo and the whole of Follow and LEFT JOIN
    // User to the result. Each of these is a keyed count the index can answer:
    // Photo's @@index([userId]) and Follow's two id indexes.
    //
    prisma.photo.count({ where: { userId: user.id, ...visible } }),
    // Structured data is read by crawlers, never by the owner, so it always
    // carries the public number.
    isOwn ? prisma.photo.count({ where: { userId: user.id, ...PUBLIC_PHOTO } }) : null,
    // Which of the owner's tiles to mark, for the owner alone.
    isOwn ? ownerTileBadges(user.id) : undefined,
    prisma.follow.count({ where: { followingId: user.id } }),
    prisma.follow.count({ where: { followerId: user.id } }),
    currentUserId && !isOwn
      ? prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: currentUserId, followingId: user.id } }
        })
      : Promise.resolve(null),
    currentUserId && firstPage.length > 0
      ? prisma.like.findMany({
          where: { userId: currentUserId, photoId: { in: firstPage.map(p => p.id) } },
          select: { photoId: true }
        })
      : Promise.resolve([]),
    isBlocked ? Promise.resolve([]) : prisma.photo.groupBy({
      by: ['cameraId'],
      where: { userId: user.id, ...visible, cameraId: { not: null } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } }
    }),
    isBlocked ? Promise.resolve([]) : prisma.photo.groupBy({
      by: ['filmStockId'],
      where: { userId: user.id, ...visible, filmStockId: { not: null } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } }
    }),
    // Both widen to the owner's own photos only when the viewer is the owner.
    isBlocked ? Promise.resolve(noGearPreviews()) : getGearPreviews(user.id, currentUserId),
    isBlocked ? Promise.resolve([]) : getPhotoDays(user.id, currentUserId),
    // Counted across every photo, not just the page that was fetched: summing
    // the fetched page would report the likes on the first thirty only.
    isBlocked ? Promise.resolve(0) : prisma.like.count({
      where: { photo: { userId: user.id, ...visible } },
    }),
  ])

  const cameraIds = cameraUsage.map(c => c.cameraId!).filter(Boolean)
  const filmIds = filmUsage.map(f => f.filmStockId!).filter(Boolean)

  const [cameras, films] = await Promise.all([
    cameraIds.length > 0
      ? prisma.camera.findMany({
          where: { id: { in: cameraIds } },
          select: { id: true, slug: true, name: true, brand: true, imageUrl: true, imageStatus: true }
        })
      : Promise.resolve([]),
    filmIds.length > 0
      ? prisma.filmStock.findMany({
          where: { id: { in: filmIds } },
          select: { id: true, slug: true, name: true, brand: true, imageUrl: true, imageStatus: true, iso: true }
        })
      : Promise.resolve([]),
  ])

  const { byCamera: photosByCameraId, byFilm: photosByFilmId } = gearPreviews

  const cameraMap = Object.fromEntries(cameras.map(c => [c.id, c]))
  const filmMap = Object.fromEntries(films.map(f => [f.id, f]))

  const cameraStats = cameraUsage.map(c => ({
    id: c.cameraId!,
    slug: cameraMap[c.cameraId!]?.slug ?? null,
    name: cameraMap[c.cameraId!]?.name ?? 'Unknown',
    brand: cameraMap[c.cameraId!]?.brand ?? null,
    count: c._count.id,
    imageUrl: cameraMap[c.cameraId!]?.imageUrl ?? null,
    imageStatus: cameraMap[c.cameraId!]?.imageStatus ?? 'none',
    photos: (photosByCameraId.get(c.cameraId!) ?? []).map(p => ({
      id: p.id,
      thumbnailPath: p.thumbnailPath,
      blurHash: p.blurHash ?? null,
    }))
  }))

  const filmStats = filmUsage.map(f => ({
    id: f.filmStockId!,
    slug: filmMap[f.filmStockId!]?.slug ?? null,
    name: filmMap[f.filmStockId!]?.name ?? 'Unknown',
    brand: filmMap[f.filmStockId!]?.brand ?? null,
    count: f._count.id,
    imageUrl: filmMap[f.filmStockId!]?.imageUrl ?? null,
    imageStatus: filmMap[f.filmStockId!]?.imageStatus ?? 'none',
    iso: filmMap[f.filmStockId!]?.iso ?? null,
    photos: (photosByFilmId.get(f.filmStockId!) ?? []).map(p => ({
      id: p.id,
      thumbnailPath: p.thumbnailPath,
      blurHash: p.blurHash ?? null,
    }))
  }))

  const likedIds = new Set((userLikes as { photoId: string }[]).map(l => l.photoId))
  const hasMorePhotos = firstPage.length > FEED_FIRST_PAGE
  const photosWithLiked = (hasMorePhotos ? firstPage.slice(0, FEED_FIRST_PAGE) : firstPage).map(p => ({
    id: p.id,
    thumbnailPath: p.thumbnailPath,
    mediumPath: p.mediumPath,
    width: p.width,
    height: p.height,
    blurHash: p.blurHash,
    cameraId: p.cameraId,
    filmStockId: p.filmStockId,
    createdAt: p.createdAt.toISOString(),
    // What photoAlt reads. Dropping these here is what made the first screen
    // of tiles read "Film photograph" while everything the grid paged in after
    // them, from /api/photos, described the frame, the stock and the camera.
    caption: p.caption,
    filmStock: p.filmStock,
    camera: p.camera,
    // Every frame on this page belongs to the account it is about, so the
    // byline comes from the profile already loaded rather than from a join
    // repeating one row per photo.
    user: { name: user.name, username: user.username },
    _count: { likes: p.likes_count },
    liked: likedIds.has(p.id),
  }))

  const joinDate = formatMonth(user.createdAt)

  // Getting started, for an account that has not posted yet. Once someone has
  // photos up they know their way around, and reminding a photographer with
  // hundreds of frames to write a bio is nagging. Dismissible, and the choice
  // is a cookie so the server leaves it out rather than flashing it in.
  const setupDismissed = (await cookies()).get(SETUP_DISMISSED_COOKIE)?.value === '1'
  const setupSteps = isOwn && photoCount === 0 && !setupDismissed
    ? [
        { label: 'Upload photos', href: '/upload' },
        ...(!user.avatar ? [{ label: 'Add an avatar', href: '/settings' }] : []),
        ...(!user.bio ? [{ label: 'Write a bio', href: '/settings' }] : []),
        ...(followingCount === 0 ? [{ label: 'Follow photographers', href: '/explore?tab=following' }] : []),
      ]
    : []

  async function dismissSetup() {
    'use server'
    ;(await cookies()).set(SETUP_DISMISSED_COOKIE, '1', { maxAge: 60 * 60 * 24 * 365, path: '/', sameSite: 'lax' })
    revalidatePath(`/${username}`)
  }

  // Their albums: public ones for everyone, and the private ones too for the
  // owner, who sees them marked. Previews and counts follow the page's one
  // rule, so an owner's count includes the private frames their strip shows,
  // and a stranger never sees or counts one.
  const viewerForCounts = isOwn ? currentUserId : null
  const albums = isBlocked ? [] : await prisma.collection.findMany({
    where: { userId: user.id, ...(isOwn ? {} : { public: true }) },
    select: { id: true, name: true, description: true, public: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  const [albumPreviews, albumPhotoCounts] = await Promise.all([
    previewPhotosByAlbum({ albumIds: albums.map(a => a.id), where: visibleToViewerSql(viewerForCounts) }),
    visiblePhotoCountsByAlbum(albums.map(a => a.id), viewerForCounts),
  ])
  const photosByAlbum = groupPreviews(albumPreviews, 'collectionId')

  // Their rolls with anything this viewer can see: published ones for
  // everyone, and for the owner also the rolls they have kept private, marked
  // as such. Newest first, by when it was shot, or for a roll with no dates by
  // when it was made, in one sequence. Sorting the undated ones after every
  // dated roll put a roll uploaded a minute ago sixth, under rolls shot years
  // back. Prisma cannot order by COALESCE, so the order is applied here; one
  // person's rolls are already fetched whole.
  const rolls = isBlocked ? [] : (await prisma.roll.findMany({
    where: { ownerId: user.id, photos: { some: visible } },
    select: { ...PUBLIC_ROLL_SELECT, createdAt: true },
  })).sort((a, b) =>
    (b.shotFrom ?? b.createdAt).getTime() - (a.shotFrom ?? a.createdAt).getTime() ||
    b.createdAt.getTime() - a.createdAt.getTime() ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  )
  const rollIds = rolls.map(r => r.id)
  const [rollPreviews, rollCounts, publicRollCounts] = await Promise.all([
    previewPhotosByGear({ key: 'rollId', parents: rollIds, where: visibleToViewerSql(viewerForCounts), order: 'roll' }),
    photoCountsByRoll(rollIds, visible),
    // Which of the owner's rolls nobody else can open.
    isOwn ? photoCountsByRoll(rollIds, PUBLIC_PHOTO) : null,
  ])
  const photosByRoll = groupPreviews(rollPreviews, 'rollId')

  const rollsPanel = rolls.length === 0 ? (
    <EmptyState
      icon={<PhotoIcon />}
      message="No rolls yet"
      action={isOwn ? { href: '/upload', label: 'Upload photos' } : undefined}
    />
  ) : (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {rolls.map((roll, cardIndex) => {
        const { name, line } = publicRollText(roll)
        const count = rollCounts.get(roll.id) ?? 0
        return (
          <AlbumCard
            key={roll.id}
            album={{ id: roll.id, name, description: line || null }}
            href={`/rolls/${roll.id}`}
            tileAlt={`Film photograph from the roll ${name}`}
            previews={photosByRoll.get(roll.id) ?? []}
            photoCount={count}
            countLabel={plural(count, 'photo')}
            cardIndex={cardIndex}
            as="h3"
            badge={publicRollCounts && !publicRollCounts.get(roll.id) ? <Badge>Private</Badge> : undefined}
          />
        )
      })}
    </div>
  )

  const albumsPanel = albums.length === 0 ? (
    <EmptyState
      icon={<AlbumIcon />}
      message="No albums yet"
      action={isOwn ? { href: '/albums/create', label: 'New album' } : undefined}
    />
  ) : (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {albums.map((album, cardIndex) => (
        <AlbumCard
          key={album.id}
          album={album}
          previews={photosByAlbum.get(album.id) ?? []}
          photoCount={albumPhotoCounts.get(album.id) ?? 0}
          cardIndex={cardIndex}
          as="h3"
          // Only the exception is marked, as on every owner's grid.
          badge={isOwn && !album.public ? <Badge>Private</Badge> : undefined}
          actions={isOwn ? <AlbumActions albumId={album.id} albumName={album.name} isPublic={album.public} /> : undefined}
        />
      ))}
    </div>
  )

  return (
    <PageShell header={<Header />}>
      <JsonLd
        data={[
          // The normalized website, so sameAs cannot publish a scheme that is
          // not a link to anywhere.
          profileJsonLd({ ...user, website: websiteUrl, photoCount: publicPhotoCount ?? photoCount }),
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: user.name || user.username, path: `/${user.username}` },
          ]),
        ]}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {/* No rule under the band: the tab row below draws its own, and two
            full-width lines 46px apart read as a gap in the page. */}
        <div>
          {/* A grid so the avatar sits beside the name on a phone, with the
              bio and counts running full width under both, and beside the
              whole column from sm up. Stacked, the avatar alone filled the
              first screen. */}
          <div className={`${bandClass} grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-4 sm:gap-x-8`}>
            <span className="sm:row-span-2">
              <Avatar
                src={user.avatar}
                name={user.name || user.username}
                size={144}
                alt={`${user.name || user.username}, film photographer on AvoidXray`}
                className="font-black"
                priority
              />
            </span>

            {/* The name wraps however long it is, and the actions drop to
                their own line before they would be pushed off the screen. */}
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 flex-[1_1_10rem]">
                <h1 className={`${pageTitleCompactClass} break-words`}>
                  {user.name || user.username}
                </h1>
                <p className="mt-0.5 break-all text-sm text-neutral-500">@{user.username}</p>
              </div>
              {!isOwn && (
                <div className="flex shrink-0 items-center gap-1">
                  <FollowButton username={username} initialFollowing={!!isFollowingRecord} />
                  <ItemActions
                    label={`Actions for @${user.username}`}
                    copyLink={`/${user.username}`}
                    report={{ targetType: 'user', targetId: user.id }}
                    // Only offered to someone who can use it. Reporting
                    // still is: the dialog explains the sign-in.
                    block={
                      currentUserId
                        ? { username: user.username, initiallyBlocked: viewerBlockedThem }
                        : undefined
                    }
                  />
                </div>
              )}
              {isOwn && (
                <ButtonLink href="/settings" variant="secondary" size="sm" className="shrink-0">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Edit profile
                </ButtonLink>
              )}
            </div>

            <div className="col-span-2 min-w-0 space-y-4 sm:col-span-1 sm:col-start-2">
              {user.bio && (
                <p className="max-w-lg break-words text-sm leading-relaxed text-neutral-300">{user.bio}</p>
              )}

              {(websiteUrl || user.instagram || user.twitter) && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {websiteUrl && (
                    <a href={websiteUrl} target="_blank" rel="nofollow noopener noreferrer" className={`${socialLinkClass} min-w-0 break-all`}>
                      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                      </svg>
                      {websiteUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                  {user.instagram && (
                    <a href={`https://instagram.com/${user.instagram}`} target="_blank" rel="noopener noreferrer" className={socialLinkClass}>
                      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                      </svg>
                      @{user.instagram}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                  {user.twitter && (
                    <a href={`https://x.com/${user.twitter}`} target="_blank" rel="noopener noreferrer" className={socialLinkClass}>
                      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                      </svg>
                      @{user.twitter}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                </div>
              )}

              {/* Counts. Followers and following open a list, and are
                  underlined to say so; the rest are plain numbers. One row of
                  equal columns on a phone (see profileCountsClass). */}
              <div className={`${profileCountsClass} pt-1`}>
                <div className={profileCountClass}>
                  <span className="text-white font-bold">{photoCount.toLocaleString('en-US')}</span>
                  <span className={profileCountWordClass}>{photoCount === 1 ? 'photo' : 'photos'}</span>
                </div>
                {/* Only once there are any: "0 rolls" would say nothing. */}
                {rolls.length > 0 && (
                  <div className={profileCountClass}>
                    <span className="text-white font-bold">{rolls.length.toLocaleString('en-US')}</span>
                    <span className={profileCountWordClass}>{rolls.length === 1 ? 'roll' : 'rolls'}</span>
                  </div>
                )}
                <FollowersModal username={username} type="followers" count={followerCount} />
                <FollowersModal username={username} type="following" count={followingCount} />
                <div className={profileCountClass}>
                  <span className="text-white font-bold">{totalLikes.toLocaleString('en-US')}</span>
                  <span className={profileCountWordClass}>{totalLikes === 1 ? 'like' : 'likes'}</span>
                </div>
              </div>

              <p className="text-neutral-500 text-xs">Joined {joinDate}</p>

              {/* One quiet line of next steps, on your own new profile. */}
              {setupSteps.length > 0 && (
                <div className="flex max-w-xl items-start gap-3 border-l-2 border-brand pl-3">
                  <p className="flex-1 text-sm text-neutral-400">
                    <span className="text-white">Get started:</span>{' '}
                    {setupSteps.map((step, i) => (
                      <Fragment key={step.label}>
                        {i > 0 && <span aria-hidden className="text-neutral-600"> · </span>}
                        <Link href={step.href} className={`inline-block py-1 ${textLinkQuietClass}`}>
                          {step.label}
                        </Link>
                      </Fragment>
                    ))}
                  </p>
                  <form action={dismissSetup}>
                    <button type="submit" aria-label="Dismiss" className={`-my-1.5 ${iconButtonClass}`}>
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>

        {isBlocked ? (
          <div className={bandClass}>
            <EmptyState
              message={
                viewerBlockedThem
                  ? 'You blocked this account, so their photos are hidden.'
                  : 'These photos are not available to you.'
              }
              hint={viewerBlockedThem ? 'Unblock them from the … menu above, or from Settings.' : undefined}
            />
          </div>
        ) : (
        <ProfileTabs
          initialOffset={hasMorePhotos ? FEED_FIRST_PAGE : null}
          username={user.username}
          totalPhotos={photoCount}
          photoDays={photoDays}
          featuredSeed={featuredSeed}
          photos={photosWithLiked}
          tileBadges={tileBadges}
          cameraStats={cameraStats}
          filmStats={filmStats}
          initialView={initialView}
          isOwn={isOwn}
          albumsPanel={albumsPanel}
          rollsPanel={rollsPanel}
          // Empty Rolls and Albums tabs are left out for visitors; the owner
          // keeps them, with the way to fill them.
          showRolls={isOwn || rolls.length > 0}
          showAlbums={isOwn || albums.length > 0}
          // UTC, to match the squares it marks. The local getters put the
          // star on the wrong day whenever the server's zone and UTC disagree
          // about which day an account was created.
          joinedDate={user.createdAt.toISOString().split('T')[0]}
        />
        )}
      </main>

    </PageShell>
  )
}
