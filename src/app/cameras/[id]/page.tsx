import { prisma } from '@/lib/db'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import MasonryGrid from '@/components/MasonryGrid'
import SamplePhotosHeader from '@/components/SamplePhotosHeader'
import CommunityNotes from '@/components/CommunityNotes'
import JsonLd from '@/components/JsonLd'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import type { Metadata } from 'next'
import type { CameraBodyType } from '@prisma/client'
import { resolveCameraSlug, lookupCamera, canonicalFilmPath } from '@/lib/seo/resolve'
import { breadcrumbJsonLd, collectionJsonLd, gearJsonLd } from '@/lib/seo/jsonld'
import { displayName, gearImageAlt, article } from '@/lib/seo/alt'
import GearHero from '@/components/GearHero'
import { plural } from '@/lib/plural'
import { MIN_PAIR_PHOTOS } from '@/lib/seo/pairs'
import { photographersPhrase, sampleCountSentence } from '@/lib/seo/hubCopy'
import { usefulAliases } from '@/lib/aliases'
import { textLinkClass } from '@/components/ui/TextLink'
import { CameraIcon } from '@/components/ui/EmptyState'
import { SITE_URL, comboUrl } from '@/lib/seo/site'
import { feedScopeQuery } from '@/lib/photoFeed'
import { scopedFirstPage, toSampleOrder } from '@/lib/feedFirstPage'
import { randomSeed } from '@/lib/seededShuffle'
import { descriptionParagraphs, summaryFromDescription } from '@/lib/catalogForm'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { hiddenFilter, hiddenUserIds } from '@/lib/blocks'
import { photoCountsByFilmStock } from '@/lib/counts'
import { bodyTypeLabel, bodyTypeProse, cameraDetailSpecs, frameFormatLabel } from '@/lib/cameraFields'
import Breadcrumb from '@/components/ui/Breadcrumb'
import GearLinks from '@/components/GearLinks'
import { noteList } from '@/lib/communityNotes'
import ScopedSearch from '@/components/ScopedSearch'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

/**
 * What the body is, from its own fields, for a camera with no description
 * yet. The page and its metadata print the same sentence.
 */
function generatedSummary(name: string, camera: {
  bodyType: CameraBodyType | null
  format: string | null
  year: number | null
}): string {
  return `${name} is ${bodyTypeProse(camera.bodyType)}` +
    (camera.format ? ` shooting ${camera.format}` : '') +
    (camera.year ? `, introduced in ${camera.year}` : '') +
    '.'
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params
  const camera = await lookupCamera(id)
  // notFound() here as well as in the body, so the two agree about what is
  // missing. Neither sets the status: this route has a loading.tsx, so the
  // shell has flushed a 200 before either runs. The 404 comes from src/proxy.ts,
  // which checks before rendering starts.
  if (!camera) notFound()

  const name = displayName(camera) ?? camera.name
  const byPhotographer = await prisma.photo.groupBy({
    by: ['userId'],
    where: { ...PUBLIC_PHOTO, cameraId: camera.id },
    _count: { _all: true },
  })
  const photoCount = byPhotographer.reduce((sum, row) => sum + row._count._all, 0)

  const title = `${name} sample photos`

  // See the film page: the summary where there is one, and the same sentence
  // the page body prints where there is not.
  const description = [
    sampleCountSentence(name, photoCount, byPhotographer.length),
    summaryFromDescription(camera.description) ?? generatedSummary(name, camera),
  ]
    .filter(Boolean)
    .join(' ')

  const canonical = `${SITE_URL}/cameras/${camera.slug ?? camera.id}`

  // See the note in films/[id]/page.tsx: the raw product shot is the wrong
  // shape for a link preview, and setting `images` here would suppress the
  // 1200x630 card rendered by opengraph-image.tsx.
  return {
    title,
    description,
    // Linked from the catalog index, but nothing to show a searcher yet.
    ...(photoCount === 0 && { robots: { index: false, follow: true } }),
    keywords: [
      `${name} sample photos`,
      `${name} sample images`,
      `shot on ${name}`,
      `${name} review`,
      `${name} film camera`,
      name,
    ],
    openGraph: {
      title,
      description,
      type: 'website',
      url: canonical,
    },
    twitter: { card: 'summary_large_image', title, description },
    alternates: { canonical },
  }
}

export default async function CameraDetailPage({
  params,
  searchParams,
}: Params & { searchParams: Promise<{ order?: string }> }) {
  const { id } = await params
  const order = toSampleOrder((await searchParams).order)
  const session = await getServerSession(authOptions)
  const userId = (session?.user as { id?: string } | undefined)?.id

  const camera = await resolveCameraSlug(id)
  if (!camera) notFound()

  // Blocked in either direction, matching what /api/photos applies to every
  // page after the first.
  const hiddenIds = await hiddenUserIds(userId)
  const hidden = hiddenFilter(hiddenIds)

  // Every photo question on this page asks about the same set of frames, and
  // the four copies of this filter were free to drift apart.
  const scope = { ...PUBLIC_PHOTO, ...hidden, cameraId: camera.id }

  // One round trip for everything the page can ask for at once.
  //
  // These four are independent of each other and were awaited in sequence, so
  // the page paid four latencies before it could render anything. It is
  // force-dynamic, so that is every request. Only the batch below genuinely
  // waits, because it needs the ids these queries return.
  // A fresh shuffle per visit, carried by the grid; see the film page.
  const seed = randomSeed()

  const [firstPage, byPhotographer, loadedFilm, pairedFilms, notes] = await Promise.all([
    // The first screen in the order the reader chose; MasonryGrid pages the
    // rest through /api/photos in the same order.
    scopedFirstPage({
      scope: { cameraId: camera.id },
      order,
      seed,
      hidden: hiddenIds,
      viewerId: userId,
    }),

    prisma.photo.groupBy({ by: ['userId'], where: scope, _count: { _all: true } }),

    // Films actually shot on this body — the reverse side of the combo pages.
    // A disposable arrives loaded, and the film in it is the whole reason its
    // photographs look the way they do. Naming it here, and naming the camera
    // on that film's page, is the one link the catalog could already store and
    // never showed.
    camera.defaultFilmStockId
      ? prisma.filmStock.findUnique({
          where: { id: camera.defaultFilmStockId },
          select: { name: true, slug: true, id: true, brand: true, manufacturer: true },
        })
      : null,

    // Blocked accounts excluded, so the counts here agree with the grid; see
    // the film page for what the mismatch looked like.
    prisma.filmStock.findMany({
      where: { photos: { some: scope } },
      select: { id: true, name: true, brand: true, manufacturer: true, slug: true },
      orderBy: { name: 'asc' },
    }),

    // Rendered with the page rather than fetched after it.
    noteList('camera', camera.id, userId),
  ])

  const totalPhotos = byPhotographer.reduce((sum, row) => sum + row._count._all, 0)

  const filmPhotoCounts = await photoCountsByFilmStock(pairedFilms.map((f) => f.id), scope)

  const filmsUsed = pairedFilms
    .map((film) => {
      const count = filmPhotoCounts.get(film.id) ?? 0
      return {
        id: film.id,
        label: displayName(film) ?? film.name,
        count,
        href:
          film.slug && camera.slug && count >= MIN_PAIR_PHOTOS
            ? comboUrl(film.slug, camera.slug)
            : canonicalFilmPath(film),
      }
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  const initialPhotos = firstPage.photos

  const name = displayName(camera) ?? camera.name
  // Aliases that add something the name does not already say.
  const alternateNames = usefulAliases(name, camera.aliases)

  const displayImage = camera.imageStatus === 'approved' ? camera.imageUrl : null
  // Not gated on imageStatus. That column tracks the moderation state of the
  // product photograph and nothing else, so tying the prose to it meant
  // deleting an image silently deleted the description from the page. The
  // description is reviewed on its own, through the revision pipeline.
  const displayDescription = camera.description
  // Derived, not stored. The lead sentence is the description's first line;
  // keeping a second copy of it in its own column is what let the two drift.
  const leadSentence = summaryFromDescription(displayDescription)
  // As on the film page: the generated sentence as plain copy, or nothing.
  const summary = leadSentence ?? (displayDescription ? null : generatedSummary(name, camera))
  const canonicalPath = `/cameras/${camera.slug ?? camera.id}`

  // The film page's rule: a chip carries its label only where the value does
  // not say what it is. "SLR", "Half frame" and "35mm" do; a bare "1993"
  // does not.
  const specs = [
    camera.bodyType && { label: 'Type', value: bodyTypeLabel(camera.bodyType)!, showLabel: false },
    // Only when it is not the ordinary answer. Nearly every 35mm body is full
    // frame, so printing it on all of them is noise; half-frame or panoramic is
    // the thing a reader actually needs to be told.
    camera.frameFormat && camera.frameFormat !== 'FULL_FRAME'
      && { label: 'Frame', value: frameFormatLabel(camera.frameFormat)!, showLabel: false },
    camera.format && { label: 'Format', value: camera.format, showLabel: false },
    camera.year && { label: 'Year', value: String(camera.year), showLabel: true },
  ].filter(Boolean) as Array<{ label: string; value: string; showLabel: boolean }>

  // Built here rather than inline, so the order of the page's facts is one
  // readable list instead of conditionals scattered through the JSX.
  const specRows: Array<{ label: string; value: React.ReactNode }> = [
    ...cameraDetailSpecs(camera),
    ...(loadedFilm
      ? [{
          label: 'Comes loaded with',
          value: (
            <Link href={canonicalFilmPath(loadedFilm)} className={textLinkClass}>
              {displayName(loadedFilm) ?? loadedFilm.name}
            </Link>
          ),
        }]
      : []),
    ...(alternateNames.length > 0
      ? [{ label: 'Also known as', value: alternateNames.join(', ') }]
      : []),
  ]

  return (
    <PageShell header={<Header />}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Cameras', path: '/cameras' },
            { name, path: canonicalPath },
          ]),
          collectionJsonLd({
            name: `Photos shot on ${article(name)} ${name}`,
            description: `${plural(totalPhotos, 'photo')} shot on ${article(name)} ${name}.`,
            path: canonicalPath,
            photos: initialPhotos,
            totalPhotos,
            // The camera is the subject of the page, not a standalone entity.
            about: gearJsonLd({
              name,
              description:
                displayDescription ||
                `${name} film camera. ${plural(totalPhotos, 'sample photo')} shot by the AvoidXray community.`,
              path: canonicalPath,
              imageUrl: displayImage,
              category: 'Film camera',
              properties: specs.map((s) => ({ name: s.label, value: s.value })),
            }),
          }),
        ]}
      />

      <PageMain>
        <Breadcrumb trail={[{ href: '/', label: 'Home' }, { href: '/cameras', label: 'Cameras' }]} current={name} />

        <GearHero
          image={{
            src: displayImage,
            alt: gearImageAlt(camera, 'camera'),
            placeholder: <CameraIcon size={24} />,
          }}
          gear={camera}
          chips={specs.map(s => ({ label: s.showLabel ? s.label : undefined, value: s.value }))}
          summary={summary}
          paragraphs={descriptionParagraphs(displayDescription, leadSentence)}
          specs={specRows}
          suggestEdit={{ type: 'camera', record: camera, currentImage: displayImage }}
        />

        {/* Most used first. A pairing too thin to have a page of its own
            links to the film instead. */}
        <GearLinks heading="Film stocks used" items={filmsUsed} />

        <div className="mb-10">
          <CommunityNotes targetType="camera" targetId={camera.id} targetLabel={name} initial={notes} />
        </div>

        <div>
          <SamplePhotosHeader
            title={`${name} sample photos`}
            summary={totalPhotos > 0 && `From ${photographersPhrase(byPhotographer.length)}`}
            search={totalPhotos > 0 && <ScopedSearch scope={{ camera: camera.id, type: 'photos' }} placeholder="Search these photos" />}
            count={totalPhotos}
            order={order}
            basePath={canonicalPath}
          />

          <MasonryGrid
            initialPhotos={initialPhotos}
            initialOffset={firstPage.nextOffset}
            tab={order}
            seed={order === 'random' ? seed : undefined}
            scopeQuery={feedScopeQuery({ cameraId: camera.id })}
            emptyMessage={`No photos shot on ${name} yet`}
            emptyLink={{ href: `/upload?camera=${camera.id}`, text: 'Upload photos' }}
          />
        </div>
      </PageMain>

    </PageShell>
  )
}
