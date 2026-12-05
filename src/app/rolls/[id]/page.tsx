import { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { hiddenUserIds } from '@/lib/blocks'
import Header from '@/components/Header'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import MasonryGrid from '@/components/MasonryGrid'
import JsonLd from '@/components/JsonLd'
import Avatar from '@/components/ui/Avatar'
import FollowButton from '@/components/FollowButton'
import ItemActions from '@/components/ItemActions'
import SamplePhotosHeader from '@/components/SamplePhotosHeader'
import { textLinkClass } from '@/components/ui/TextLink'
import { filterPillClass } from '@/components/ui/FilterPill'
import { touchLink } from '@/components/ui/touch'
import { detailHeadClass, pageTitleClass } from '@/components/ui/PageHeader'
import Breadcrumb from '@/components/ui/Breadcrumb'
import Badge from '@/components/ui/Badge'
import { PUBLIC_PHOTO, visibleToViewer } from '@/lib/photoVisibility'
import { ALBUM_TAB, FEED_FIRST_PAGE, feedScopeQuery, rollPhotoPage } from '@/lib/photoFeed'
import { ownerTileBadges } from '@/lib/profileFeed'
import { withLikeCounts } from '@/lib/counts'
import { breadcrumbJsonLd, collectionJsonLd } from '@/lib/seo/jsonld'
import { OG_BASE, OG_DEFAULT_IMAGE, SITE_URL } from '@/lib/seo/site'
import { canonicalCameraPath, canonicalFilmPath } from '@/lib/seo/slug'
import { displayName, photoAlt } from '@/lib/seo/alt'
import { formatRollDate } from '@/lib/rollDates'
import { shotDates } from '@/lib/rollHeader'
import { PUBLIC_ROLL_SELECT, publicRollText } from '@/lib/publicRoll'

/**
 * A roll: its name, its line and its photos in the owner's order. Everyone
 * sees its published photos, and a roll with none is a 404. Its owner sees
 * the whole roll, with the photos nobody else can see marked, so a roll kept
 * private is still a page for the person who shot it.
 */

type Params = { params: Promise<{ id: string }> }

const loadRoll = cache(async (id: string) => {
  const roll = await prisma.roll.findUnique({
    where: { id },
    select: {
      ...PUBLIC_ROLL_SELECT,
      owner: { select: { id: true, username: true, name: true, avatar: true } },
    },
  })
  if (!roll) return null
  const published = await prisma.photo.count({ where: { ...PUBLIC_PHOTO, rollId: id } })
  return { ...roll, published }
})

/** The signed-in viewer's id, or null. */
async function viewerIdOf(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  return session?.user ? (session.user as { id: string }).id : null
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params
  // notFound() here as well as in the body, as on the album page; the 404
  // status itself comes from src/proxy.ts, which checks before rendering.
  const roll = await loadRoll(id)
  if (!roll) notFound()
  // Nothing published: only the owner gets a page, and it says nothing to a
  // crawler or a link preview.
  if (roll.published === 0) {
    if ((await viewerIdOf()) !== roll.ownerId) notFound()
    return { title: publicRollText(roll).name, robots: { index: false, follow: false } }
  }

  const { name, line } = publicRollText(roll)
  const ownerName = roll.owner.name || roll.owner.username
  const title = `${name} by ${ownerName}`
  const description = `A roll of ${roll.published} film ${roll.published === 1 ? 'photograph' : 'photographs'} by ${ownerName} on AvoidXray${line ? `: ${line}` : ''}.`
  const [cover] = await rollPhotoPage({ ...PUBLIC_PHOTO, rollId: id }, { take: 1 })

  return {
    title,
    description,
    openGraph: {
      ...OG_BASE,
      title: `${name} – AvoidXray`,
      description,
      url: `${SITE_URL}/rolls/${id}`,
      images: [cover ? { url: cover.mediumPath, alt: photoAlt(cover) } : OG_DEFAULT_IMAGE],
    },
    twitter: { card: 'summary_large_image', title, description },
    alternates: { canonical: `${SITE_URL}/rolls/${id}` },
  }
}

export default async function RollPage({ params }: Params) {
  const { id } = await params
  const userId = await viewerIdOf()

  const roll = await loadRoll(id)
  if (!roll) notFound()

  const isOwner = userId === roll.ownerId
  if (!isOwner && roll.published === 0) notFound()
  // A block either way hides the roll, as it hides the owner's photos
  // everywhere else.
  if (!isOwner && (await hiddenUserIds(userId)).includes(roll.ownerId)) notFound()

  // The owner's rule for the owner, the public one for everyone else.
  const where = { ...(isOwner ? visibleToViewer(userId) : PUBLIC_PHOTO), rollId: roll.id }
  const [photos, followsOwner, userLikes, total, tileBadges] = await Promise.all([
    rollPhotoPage(where, { take: FEED_FIRST_PAGE + 1 }),
    userId && !isOwner
      ? prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: userId, followingId: roll.ownerId } },
          select: { id: true },
        })
      : null,
    userId
      ? prisma.like.findMany({ where: { userId, photo: where }, select: { photoId: true } })
      : [],
    isOwner ? prisma.photo.count({ where }) : roll.published,
    isOwner ? ownerTileBadges(roll.ownerId, { rollId: roll.id }) : undefined,
  ])
  const hasMore = photos.length > FEED_FIRST_PAGE
  const firstPage = hasMore ? photos.slice(0, FEED_FIRST_PAGE) : photos
  const likedIds = new Set(userLikes.map(l => l.photoId))
  const initialPhotos = (await withLikeCounts(firstPage)).map(photo => ({ ...photo, liked: likedIds.has(photo.id) }))

  const { name } = publicRollText(roll)
  const rollPath = `/rolls/${roll.id}`
  const ownerName = roll.owner.name || roll.owner.username

  // The header line with each catalog entry linked to its page. The film and
  // camera are bordered boxes, as related gear is on the film and camera pages.
  const shot = shotDates(formatRollDate(roll.shotFrom, roll.shotFromPrecision), formatRollDate(roll.shotTo, roll.shotToPrecision))
  const parts: React.ReactNode[] = [
    shot ? <span>{shot}</span> : null,
    roll.filmStock && (
      <Link href={canonicalFilmPath(roll.filmStock)} className={filterPillClass(false)}>
        {displayName(roll.filmStock) ?? roll.filmStock.name}
      </Link>
    ),
    roll.camera && (
      <Link href={canonicalCameraPath(roll.camera)} className={filterPillClass(false)}>
        {displayName(roll.camera) ?? roll.camera.name}
      </Link>
    ),
    roll.lab && (
      <Link href={`/labs/${roll.lab.slug}`} className={`${textLinkClass} ${touchLink}`}>{roll.lab.name}</Link>
    ),
  ].filter(Boolean)

  return (
    <PageShell header={<Header />}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: ownerName, path: `/${roll.owner.username}` },
            { name, path: rollPath },
          ]),
          collectionJsonLd({
            name,
            description: `A roll of ${roll.published} film ${roll.published === 1 ? 'photograph' : 'photographs'} by ${ownerName}.`,
            path: rollPath,
            photos: initialPhotos,
            totalPhotos: roll.published,
          }),
        ]}
      />

      <PageMain>
        <Breadcrumb
          trail={[
            { href: '/', label: 'Home' },
            { href: `/${roll.owner.username}`, label: ownerName },
            { href: `/${roll.owner.username}?tab=rolls`, label: 'Rolls' },
          ]}
          current={name}
        />

        {/* Opened like an album: the name, quiet lines under it, no panel.
            The actions sit beside the title from sm (detailHeadClass), and on a
            phone at the end of the owner's row, where Share had been alone on
            a line of its own under it. */}
        <div className={detailHeadClass.frame}>
          <div className={detailHeadClass.title}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className={`${pageTitleClass} break-words leading-tight`}>{name}</h1>
              {/* Said to the owner of a roll nobody else can open. */}
              {isOwner && roll.published === 0 && <Badge>Private</Badge>}
            </div>

            {/* Each part carries the dot before it, and the list is pulled
                left by one dot's width inside a clipping box, so the dot that
                starts a wrapped line is cut off instead of leading it. The
                padding keeps the links' focus rings inside the clip. */}
            {parts.length > 0 && (
              <div className="-mx-1 mt-2 overflow-hidden p-1">
                <ul className="-ml-4 flex flex-wrap items-center gap-y-2 text-sm text-neutral-300">
                  {parts.map((part, i) => (
                    <li key={i} className="flex items-center">
                      <span aria-hidden className="w-4 shrink-0 text-center text-neutral-600">·</span>
                      {part}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className={detailHeadClass.owner}>
            <Link href={`/${roll.owner.username}`} className={`group inline-flex items-center gap-2 ${touchLink}`}>
              <Avatar src={roll.owner.avatar} name={ownerName} size={24} />
              <span className="text-sm text-neutral-300 group-hover:text-white transition-colors">
                {roll.owner.name || `@${roll.owner.username}`}
              </span>
            </Link>
            {!isOwner && (
              <FollowButton username={roll.owner.username} initialFollowing={Boolean(followsOwner)} prominence="quiet" />
            )}
          </div>

          <div className={detailHeadClass.actions}>
            <div className="-mr-2">
              <ItemActions label={`Actions for ${name}`} copyLink={rollPath} copyLinkPrivate={isOwner && roll.published === 0} />
            </div>
          </div>
        </div>

        <div>
          <SamplePhotosHeader title="Photos" count={total} />

          {/* The roll is the list being browsed, so a photo's prev/next walk
              it in this order. ALBUM_TAB keeps the grid from writing a date or
              likes order into those links; /api/photos serves a roll in its
              own order whatever the tab. */}
          <MasonryGrid
            initialPhotos={initialPhotos}
            initialOffset={hasMore ? FEED_FIRST_PAGE : null}
            tab={ALBUM_TAB}
            // The owner's pages carry their username too: /api/photos widens a
            // feed to private photos only for a username scope that is the
            // viewer's own, and without it the owner's later pages came back
            // public only.
            scopeQuery={feedScopeQuery(isOwner ? { rollId: roll.id, username: roll.owner.username } : { rollId: roll.id })}
            tileBadges={tileBadges}
            emptyMessage="No photos in this roll"
          />
        </div>
      </PageMain>
    </PageShell>
  )
}
