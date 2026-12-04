import { Prisma } from '@prisma/client'
import { previewPhotosByGear, groupPreviews, VISIBLE_TO_ANYONE, notHidden } from '@/lib/previewPhotos'
import Header from '@/components/Header'
import AddCatalogButton from '@/components/AddCatalogButton'
import type { Metadata } from 'next'
import { canonicalFilmPath } from '@/lib/seo/resolve'
import { applyFacets } from '@/lib/facets'
import { FilmIcon } from '@/components/ui/EmptyState'
import { COLOR_BALANCES, FILM_PROCESSES, colorBalanceLabel, filmProcessLabel, toColorBalance, toFilmProcess } from '@/lib/filmFields'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { photoCountsByFilmStock, latestPhotoByGear } from '@/lib/counts'
import { sortCatalog, toCatalogSort } from '@/lib/catalogSort'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { hiddenUserIds, hiddenFilter } from '@/lib/blocks'
import { OG_DEFAULT_IMAGE } from '@/lib/seo/site'
import { filmIndex, publicPhotoCounts } from '@/lib/publicCache'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import CatalogIndex, { knownValue } from '@/components/CatalogIndex'

const DESCRIPTION = 'Sample photos for Kodak, Fujifilm, Ilford, CineStill and other films, uploaded by the photographers who shot them.'

export const metadata: Metadata = {
  title: 'Films',
  description: DESCRIPTION,
  openGraph: {
    title: 'Films – AvoidXray',
    description: DESCRIPTION,
    url: 'https://avoidxray.com/films',
    images: [OG_DEFAULT_IMAGE],
  },
  alternates: {
    canonical: 'https://avoidxray.com/films',
  },
}

export const dynamic = 'force-dynamic'

/** Black and white stocks carry N/A, which is a non-answer rather than a balance, and Process already offers B&W. */
const balanceOf = (label: string | null) => (label === 'N/A' ? null : label)

export default async function FilmsPage({
  searchParams,
}: {
  searchParams: Promise<{ process?: string; balance?: string; brand?: string; format?: string; iso?: string; sort?: string }>
}) {
  const params = await searchParams
  const sort = toCatalogSort(params.sort)

  // The block rule: a blocked account's photo must not turn up in a card's
  // preview strip or in the count under it.
  const session = await getServerSession(authOptions)
  const hidden = await hiddenUserIds((session?.user as { id?: string } | undefined)?.id)

  // The whole catalog, once, shared between visits (see publicCache).
  // Filtering happens here rather than in the query because every chip's count
  // has to be taken with the other filters applied, which needs the records
  // the current filter excludes as well.
  const { stocks: allStocks, brands } = await filmIndex()
  const brandById = new Map(brands.map(b => [b.id, b]))

  const valueOf = {
    process: (f: (typeof allStocks)[number]) => filmProcessLabel(f.process),
    balance: (f: (typeof allStocks)[number]) => balanceOf(colorBalanceLabel(f.colorBalance)),
    // A Brand slug through the relation. The `brand` text column is empty on
    // every stock; the form resolves `brandId` from the name on the box.
    brand: (f: (typeof allStocks)[number]) => brandById.get(f.brandId)?.slug,
    // Every gauge a stock is sold in, so a film in 35mm and 120 answers both.
    format: (f: (typeof allStocks)[number]) => f.format,
    iso: (f: (typeof allStocks)[number]) => (f.iso ? String(f.iso) : null),
  }
  // Process and balance are read in any spelling and written as their label.
  const active = {
    process: knownValue(filmProcessLabel(toFilmProcess(params.process)), allStocks, valueOf.process),
    balance: knownValue(balanceOf(colorBalanceLabel(toColorBalance(params.balance))), allStocks, valueOf.balance),
    format: knownValue(params.format, allStocks, valueOf.format),
    iso: knownValue(params.iso, allStocks, valueOf.iso),
    brand: knownValue(params.brand, allStocks, valueOf.brand),
  }
  const facets = applyFacets(allStocks, (Object.keys(valueOf) as Array<keyof typeof valueOf>).map(key => ({
    key,
    active: active[key],
    valueOf: valueOf[key],
  })))
  const filmStocks = facets.matches
  const ids = filmStocks.map(f => f.id)

  // Four photos for each stock, shuffled so the strip is an invitation to
  // browse rather than a record of the most recent upload, and the counts the
  // cards print, which are also what the default ordering is by.
  const [previews, photoCounts, latest] = await Promise.all([
    previewPhotosByGear({
      key: 'filmStockId',
      parents: ids,
      where: Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hidden)}`,
      order: 'random',
    }),
    // Shared between visits for a viewer who has blocked nobody, which is
    // nearly every visit; one with blocks gets a count without those accounts.
    hidden.length === 0
      ? publicPhotoCounts('film')
      : photoCountsByFilmStock(ids, { ...PUBLIC_PHOTO, ...hiddenFilter(hidden) }),
    sort === 'recent'
      ? latestPhotoByGear('filmStockId', ids, { ...PUBLIC_PHOTO, ...hiddenFilter(hidden) })
      : undefined,
  ])
  const photosByFilm = groupPreviews(previews, 'filmStockId')

  return (
    <PageShell header={<Header />}>
      <PageMain>
        <CatalogIndex
          kind="film"
          title="Films"
          action={<AddCatalogButton type="film" />}
          basePath="/films"
          noun={{ one: 'film', other: 'films' }}
          icon={<FilmIcon />}
          active={active}
          sort={sort}
          sortParam={params.sort}
          total={allStocks.length}
          items={sortCatalog(filmStocks, sort, photoCounts, latest).map(film => ({
            id: film.id,
            href: canonicalFilmPath(film),
            gear: film,
            previews: photosByFilm.get(film.id) ?? [],
            photoCount: photoCounts.get(film.id) ?? 0,
          }))}
          groups={[
            // Process first: it is how people narrow film, and the only field
            // present on every stock.
            {
              key: 'process',
              label: 'Process',
              values: FILM_PROCESSES.filter(v => facets.present.process.includes(v)),
              counts: facets.counts.process,
            },
            {
              key: 'balance',
              label: 'Balance',
              values: COLOR_BALANCES.filter(v => facets.present.balance.includes(v)),
              counts: facets.counts.balance,
            },
            // Most common first, which is the order the facet reports them in.
            { key: 'format', label: 'Format', values: facets.present.format, counts: facets.counts.format },
            {
              key: 'iso',
              label: 'ISO',
              values: [...facets.present.iso].sort((a, b) => Number(a) - Number(b)),
              counts: facets.counts.iso,
            },
            {
              key: 'brand',
              label: 'Brand',
              values: facets.present.brand,
              counts: facets.counts.brand,
              labels: Object.fromEntries(brands.map(b => [b.slug, b.name])),
            },
          ]}
        />
      </PageMain>
    </PageShell>
  )
}
