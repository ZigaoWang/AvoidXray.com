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
import { resolveFilmSlug, lookupFilm, canonicalCameraPath } from '@/lib/seo/resolve'
import { breadcrumbJsonLd, collectionJsonLd, gearJsonLd } from '@/lib/seo/jsonld'
import { article, displayName, gearImageAlt } from '@/lib/seo/alt'
import { plural } from '@/lib/plural'
import { MIN_PAIR_PHOTOS } from '@/lib/seo/pairs'
import { photographersPhrase, sampleCountSentence } from '@/lib/seo/hubCopy'
import GearHero from '@/components/GearHero'
import { SITE_URL, comboUrl } from '@/lib/seo/site'
import { feedScopeQuery } from '@/lib/photoFeed'
import { scopedFirstPage, toSampleOrder } from '@/lib/feedFirstPage'
import { randomSeed } from '@/lib/seededShuffle'
import {
  colorBalanceLabel,
  filmDetailSpecs,
  filmFormatLabel,
  filmProcessLabel,
  filmTypeLabel,
} from '@/lib/filmFields'
import { usefulAliases } from '@/lib/filmSearch'
import type { Chromaticity, Polarity } from '@prisma/client'
import { descriptionParagraphs, summaryFromDescription } from '@/lib/catalogForm'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { hiddenFilter, hiddenUserIds } from '@/lib/blocks'
import { photoCountsByCamera } from '@/lib/counts'
import ManufacturerValue from '@/components/ManufacturerValue'
import { textLinkClass } from '@/components/ui/TextLink'
import { FilmIcon } from '@/components/ui/EmptyState'
import Breadcrumb from '@/components/ui/Breadcrumb'
import GearLinks from '@/components/GearLinks'
import { noteList } from '@/lib/communityNotes'
import ScopedSearch from '@/components/ScopedSearch'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

// Photo order is shuffled per request, so the page can't be statically cached.
// It is still cached at the CDN edge for a short window — long enough to keep
// Googlebot from re-rendering it on every hit, short enough to stay fresh.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

/**
 * What the stock is, from its own fields, for a stock with no description
 * yet: "Kodak Gold 200 is a color negative film rated at ISO 200, sold in
 * 35mm and 120." The page and its metadata print the same sentence.
 */
function generatedSummary(name: string, film: {
  format: string[]
  iso: number | null
  chromaticity: Chromaticity | null
  polarity: Polarity | null
}): string {
  const typeLabel = filmTypeLabel(film.chromaticity, film.polarity)?.toLowerCase()
  const kind = typeLabel ? `${typeLabel} film` : 'film'
  return `${name} is ${article(kind)} ${kind}` +
    (film.iso ? ` rated at ISO ${film.iso}` : '') +
    (film.format.length > 0 ? `, sold in ${film.format.join(' and ')}` : '') +
    '.'
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params
  const filmStock = await lookupFilm(id)
  // notFound() here as well as in the body, so the two agree about what is
  // missing. Neither sets the status: this route has a loading.tsx, so the
  // shell has flushed a 200 before either runs. The 404 comes from src/proxy.ts,
  // which checks before rendering starts.
  if (!filmStock) notFound()

  const name = displayName(filmStock) ?? filmStock.name
  const byPhotographer = await prisma.photo.groupBy({
    by: ['userId'],
    where: { ...PUBLIC_PHOTO, filmStockId: filmStock.id },
    _count: { _all: true },
  })
  const photoCount = byPhotographer.reduce((sum, row) => sum + row._count._all, 0)

  const title = `${name} sample photos`

  // The summary exists for this: a link preview and a search result want the
  // sentence that says what the thing is. Where a stock has no summary yet,
  // the record's own columns stand in for it, as on the page.
  const description = [
    sampleCountSentence(name, photoCount, byPhotographer.length),
    summaryFromDescription(filmStock.description) ?? generatedSummary(name, filmStock),
  ]
    .filter(Boolean)
    .join(' ')

  const canonical = `${SITE_URL}/films/${filmStock.slug ?? filmStock.id}`

  // Deliberately no `openGraph.images` / `twitter.images` here. Pointing them
  // at filmStock.imageUrl handed every platform a tall product shot on a plain
  // background, which Instagram cropped to a wide strip of packaging with the
  // name off-frame. opengraph-image.tsx in this folder renders a 1200x630 card
  // instead — and an explicit `images` value would override that file.
  return {
    title,
    description,
    // Linked from the catalog index, but nothing to show a searcher yet.
    ...(photoCount === 0 && { robots: { index: false, follow: true } }),
    keywords: [
      ...filmStock.aliases.flatMap((a) => [a, `${a} sample photos`]),
      `${name} sample photos`,
      `${name} sample images`,
      `shot on ${name}`,
      `${name} review`,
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

export default async function FilmDetailPage({
  params,
  searchParams,
}: Params & { searchParams: Promise<{ order?: string }> }) {
  const { id } = await params
  const order = toSampleOrder((await searchParams).order)
  const session = await getServerSession(authOptions)
  const userId = (session?.user as { id?: string } | undefined)?.id

  // Redirects legacy cuid URLs to the slug form.
  const filmStock = await resolveFilmSlug(id)
  if (!filmStock) notFound()

  // Blocked in either direction. /api/photos already applies this to every
  // page after the first, so without it here the first screen showed accounts
  // that vanished as soon as the reader scrolled.
  const hiddenIds = await hiddenUserIds(userId)
  const hidden = hiddenFilter(hiddenIds)

  // Every photo question on this page asks about the same set of frames, and
  // the four copies of this filter were free to drift apart.
  const scope = { ...PUBLIC_PHOTO, ...hidden, filmStockId: filmStock.id }

  // One round trip for everything the page can ask for at once.
  //
  // These five are independent of each other and were awaited in sequence, so
  // the page paid five latencies before it could render anything. It is
  // force-dynamic, so that is every request, not a cold start. Only the batch
  // below genuinely waits, because it needs the ids these queries return.
  // Generated per request, as Explore does: Random is a fresh shuffle on each
  // visit, and the grid carries the seed so its later pages agree.
  const seed = randomSeed()

  const [firstPage, byPhotographer, loadedInto, pairedCameras, brands, notes, parentStock, respools, variants] = await Promise.all([
    // The first screen in the order the reader chose, from the same queries
    // /api/photos pages the rest with, so scrolling continues one ordering.
    scopedFirstPage({
      scope: { filmStockId: filmStock.id },
      order,
      seed,
      hidden: hiddenIds,
      viewerId: userId,
    }),

    prisma.photo.groupBy({ by: ['userId'], where: scope, _count: { _all: true } }),

    // The other half of the disposable link: a single-use camera arrives
    // loaded with one stock, and someone on that stock's page is well served
    // by knowing which cameras come with it already inside.
    prisma.camera.findMany({
      where: { defaultFilmStockId: filmStock.id },
      select: { id: true, name: true, slug: true, brand: true },
      orderBy: { name: 'asc' },
    }),

    // Cameras this film has actually been shot with, which powers the
    // long-tail combo pages and gives the crawler real internal links out of
    // this page. Blocked accounts are excluded here too: without it the list
    // counted frames the grid below refuses to show, so a body could appear
    // with a count of one and lead to a combo page that renders nothing.
    prisma.camera.findMany({
      where: { photos: { some: scope } },
      select: { id: true, name: true, brand: true, slug: true },
      orderBy: { name: 'asc' },
    }),

    // The brands either side of the manufacturer question.
    prisma.brand.findMany({
      where: { id: { in: [filmStock.brandId, filmStock.manufacturedByBrandId].filter((v): v is string => !!v) } },
      select: { id: true, name: true },
    }),

    // Rendered with the page rather than fetched after it.
    noteList('filmstock', filmStock.id, userId),

    // Lineage runs both ways. A respool points at what it came from, and the
    // source stock lists what is made from it, which is the half nobody else
    // publishes: the Vision3 page is where you learn what it gets rebranded as.
    // In this round rather than a third one after it: none of the three needs
    // more than the stock itself.
    filmStock.parentStockId
      ? prisma.filmStock.findUnique({
          where: { id: filmStock.parentStockId },
          select: { id: true, slug: true, name: true },
        })
      : null,
    prisma.filmStock.findMany({
      where: { parentStockId: filmStock.id },
      select: { id: true, slug: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.filmVariant.findMany({
      where: { filmStockId: filmStock.id },
      select: { format: true, exposures: true, sheetCount: true },
      orderBy: { format: 'asc' },
    }),
  ])

  const totalPhotos = byPhotographer.reduce((sum, row) => sum + row._count._all, 0)

  const cameraPhotoCounts = await photoCountsByCamera(pairedCameras.map((c) => c.id), scope)

  const shotWith = pairedCameras
    .map((cam) => {
      const count = cameraPhotoCounts.get(cam.id) ?? 0
      return {
        id: cam.id,
        label: displayName(cam) ?? cam.name,
        count,
        href:
          cam.slug && filmStock.slug && count >= MIN_PAIR_PHOTOS
            ? comboUrl(filmStock.slug, cam.slug)
            : canonicalCameraPath(cam),
      }
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  const initialPhotos = firstPage.photos

  const brandName = brands.find(b => b.id === filmStock.brandId)?.name ?? filmStock.name
  const manufacturerName = brands.find(b => b.id === filmStock.manufacturedByBrandId)?.name ?? null

  const name = displayName(filmStock) ?? filmStock.name
  const displayImage = filmStock.imageStatus === 'approved' ? filmStock.imageUrl : null
  // Not gated on imageStatus. That column tracks the moderation state of the
  // product photograph and nothing else, so tying the prose to it meant
  // deleting an image silently deleted the description from the page. The
  // description is reviewed on its own, through the revision pipeline.
  const displayDescription = filmStock.description
  // Derived, not stored. See the camera page.
  const leadSentence = summaryFromDescription(displayDescription)
  // A stock with no description shows the sentence its own fields make, as
  // plain copy, and nothing that says a description is missing.
  const summary = leadSentence ?? (displayDescription ? null : generatedSummary(name, filmStock))
  const canonicalPath = `/films/${filmStock.slug ?? filmStock.id}`

  // Aliases that add something the name does not already say.
  const alternateNames = usefulAliases(name, filmStock.aliases)
  const loadedList = loadedInto.map(c => ({ ...c, label: displayName(c) ?? c.name }))

  const processLabel = filmProcessLabel(filmStock.process)
  const balanceLabel = colorBalanceLabel(filmStock.colorBalance)

  // Chips are read at a glance, so each one has to stand on its own.
  //
  //  - A bare "N/A" told the reader nothing. Color balance is not applicable
  //    to black and white, and the absence of the chip says that better than
  //    the words do.
  //  - "B&W" (process) next to "Black & white negative" (the type) said the
  //    same thing twice, so the type is dropped when the process covers it.
  //  - Values that are not self-describing carry their label; "C-41", "35mm"
  //    and "ISO 400" do not need one.
  //
  // The type is derived from chromaticity and polarity rather than stored, so
  // it cannot contradict the two fields it is built from.
  const typeLabel = filmTypeLabel(filmStock.chromaticity, filmStock.polarity)
  const typeIsRedundant =
    !typeLabel || (processLabel === 'B&W' && /black\s*&\s*white/i.test(typeLabel))

  const specs = [
    processLabel && { label: 'Process', value: processLabel, showLabel: false },
    filmStock.iso && { label: 'ISO', value: `ISO ${filmStock.iso}`, showLabel: false },
    // N/A is deliberately not shown: "not applicable" is not a specification.
    balanceLabel && balanceLabel !== 'N/A'
      ? { label: 'Balance', value: balanceLabel, showLabel: true }
      : null,
    !typeIsRedundant && { label: 'Type', value: typeLabel!, showLabel: false },
    filmStock.format.length > 0 && {
      label: 'Format',
      value: filmStock.format.join(', '),
      showLabel: false,
    },
    // Frames per roll is deliberately not a chip. It belongs to a format
    // rather than to the stock, and the "Sold in" line below states it once,
    // per format, from FilmVariant.
  ].filter(Boolean) as Array<{ label: string; value: string; showLabel: boolean }>

  // The dl above is built here rather than inline, so the order of the page's
  // facts is one readable list instead of six nested conditionals in the JSX.
  const specRows: Array<{ label: string; value: React.ReactNode }> = [
    {
      // Always present, even where nobody has established the answer: a row
      // that disappears on the common case makes "not confirmed" and "never
      // filled in" look like the same thing, and they are different claims.
      label: 'Manufacturer',
      // No explainer under it. It printed on every stock whose brand is not
      // the maker; the value and its qualifier say what is known.
      value: (
        <ManufacturerValue
          status={filmStock.manufacturerStatus}
          brandName={brandName}
          manufacturerName={manufacturerName}
        />
      ),
    },
    ...(variants.length > 0
      ? [{
          label: 'Sold in',
          value: variants
            .map(v => {
              const label = filmFormatLabel(v.format)
              const count = v.exposures ?? v.sheetCount
              const unit = v.exposures ? 'exposures' : 'sheets'
              return count ? `${label} (${count} ${unit})` : label
            })
            .join(', '),
        }]
      : []),
    ...filmDetailSpecs(filmStock),
    ...(parentStock
      ? [{
          label: 'Respooled from',
          value: (
            <>
              <Link href={`/films/${parentStock.slug ?? parentStock.id}`} className={textLinkClass}>
                {parentStock.name}
              </Link>
              {filmStock.respoolNotes && (
                <span className="mt-1 block text-xs leading-relaxed text-neutral-500">
                  {filmStock.respoolNotes}
                </span>
              )}
            </>
          ),
        }]
      : []),
    ...(respools.length > 0
      ? [{
          label: 'Also sold as',
          value: respools.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ', '}
              <Link href={`/films/${r.slug ?? r.id}`} className={textLinkClass}>{r.name}</Link>
            </span>
          )),
        }]
      : []),
    // The single-use cameras that arrive with this stock inside, which is how
    // most people meet it.
    ...(loadedList.length > 0
      ? [{
          label: 'Loaded in',
          value: loadedList.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <Link href={canonicalCameraPath(c)} className={textLinkClass}>{c.label}</Link>
            </span>
          )),
        }]
      : []),
    // Useful to a reader who knows the stock as "5219", and it puts that
    // string on the page for anyone searching it.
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
            { name: 'Films', path: '/films' },
            { name, path: canonicalPath },
          ]),
          collectionJsonLd({
            name: `Photos shot on ${name}`,
            description: `${plural(totalPhotos, 'photo')} shot on ${name}.`,
            path: canonicalPath,
            photos: initialPhotos,
            totalPhotos,
            // The film stock is the subject of the page, not a standalone entity.
            about: gearJsonLd({
              name,
              description:
                displayDescription ||
                `${name} film. ${plural(totalPhotos, 'sample photo')} shot by the AvoidXray community.`,
              path: canonicalPath,
              imageUrl: displayImage,
              category: 'Photographic film',
              properties: specs.map((s) => ({ name: s.label, value: s.value })),
            }),
          }),
        ]}
      />

      <PageMain>
        <Breadcrumb trail={[{ href: '/', label: 'Home' }, { href: '/films', label: 'Films' }]} current={name} />

        {/* The brand from the relation rather than the text column: it is the
            one that is always set, and it is the name the manufacturer row
            compares against. */}
        <GearHero
          image={{
            src: displayImage,
            alt: gearImageAlt(filmStock, 'film'),
            placeholder: <FilmIcon size={24} />,
          }}
          gear={{ ...filmStock, brand: brandName }}
          chips={specs.map(s => ({ label: s.showLabel ? s.label : undefined, value: s.value }))}
          summary={summary}
          paragraphs={descriptionParagraphs(displayDescription, leadSentence)}
          specs={specRows}
          suggestEdit={{ type: 'filmstock', record: filmStock, currentImage: displayImage }}
        />

        {/* Cameras this film has been shot with, most used first, as internal
            links into the long-tail combination pages. A pairing too thin to
            have a page of its own links to the camera instead. */}
        <GearLinks heading="Shot with" items={shotWith} />

        <div className="mb-10">
          <CommunityNotes
            targetType="filmstock"
            targetId={filmStock.id}
            targetLabel={name}
            initial={notes}
          />
        </div>

        <div>
          <SamplePhotosHeader
            title={`${name} sample photos`}
            summary={totalPhotos > 0 && `From ${photographersPhrase(byPhotographer.length)}`}
            search={totalPhotos > 0 && <ScopedSearch scope={{ film: filmStock.id, type: 'photos' }} placeholder="Search these photos" />}
            count={totalPhotos}
            order={order}
            basePath={canonicalPath}
          />

          <MasonryGrid
            initialPhotos={initialPhotos}
            initialOffset={firstPage.nextOffset}
            tab={order}
            seed={order === 'random' ? seed : undefined}
            scopeQuery={feedScopeQuery({ filmStockId: filmStock.id })}
            emptyMessage={`No photos shot on ${name} yet`}
            emptyLink={{ href: `/upload?film=${filmStock.id}`, text: 'Upload photos' }}
          />
        </div>
      </PageMain>

    </PageShell>
  )
}
