import { prisma } from '@/lib/db'
import { AppliedFilterChip } from '@/components/ui/FilterPill'
import SectionHeader from '@/components/ui/SectionHeader'
import ManufacturerValue from '@/components/ManufacturerValue'
import { queryNamesGear, searchCatalog } from '@/lib/catalogSearch'
import { Prisma } from '@prisma/client'
import Header from '@/components/Header'
import { pageTitleClass, sectionHeadingClass } from '@/components/ui/PageHeader'
import Pager from '@/components/ui/Pager'

import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/seo/site'
import { parseIntParam } from '@/lib/validation'
import { canonicalCameraPath, canonicalFilmPath } from '@/lib/seo/resolve'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import {
  previewPhotosByGear,
  previewPhotosByAlbum,
  groupPreviews,
  VISIBLE_TO_ANYONE,
  notHidden,
} from '@/lib/previewPhotos'
import { hiddenFilter, hiddenUserIds } from '@/lib/blocks'
import { photoCountsByCamera, photoCountsByFilmStock, visiblePhotoCountsByAlbum, withLikeCounts } from '@/lib/counts'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { GearBrowseCard } from '@/components/GearCard'
import MasonryGrid from '@/components/MasonryGrid'
import AlbumCard, { AlbumByline } from '@/components/AlbumCard'
import EmptyState, { PhotoIcon, SearchIcon } from '@/components/ui/EmptyState'
import { ButtonLink } from '@/components/ui/Button'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import PersonRow from '@/components/PersonRow'
import { plural } from '@/lib/plural'
import { searchPhotoContent } from '@/lib/vision'
import { parsePhotoSort, searchPhotos, MAX_RANKED_PHOTOS } from '@/lib/photoSearch'
import BrowseFilters from '@/components/BrowseFilters'
import SearchForm from './SearchForm'
import { headers } from 'next/headers'
import { clientIp, rateLimit } from '@/lib/rateLimit'
import { LIMITS, limitKey } from '@/lib/rateLimitPolicy'
import { hasBlockedWords } from '@/lib/wordFilter'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
export const metadata: Metadata = {
  title: 'Search',
  robots: { index: false, follow: false },
  alternates: { canonical: `${SITE_URL}/search` },
}

/**
 * Results per page on a single-type tab, and per section on All.
 *
 * Every list stopped at this many with no way past it, under a tab reading
 * "Photos (230)". The type tabs page now, and All links each section to its
 * tab when there is more than it shows.
 */
const RESULTS_PER_PAGE = 50


/** Photos shown on All when other kinds of result come first: two rows on a phone, one or two on a desktop. */
const ALL_TAB_PHOTO_PREVIEW = 12

/**
 * How many films and cameras a query's words are matched against. The tabs
 * page through all of them; only the first 50 lead the photo search to what
 * was shot on them, as they always have.
 */
const MAX_GEAR_MATCHES = 1000
const GEAR_PHOTO_MATCHES = 50

/** The result types, as `type` names them. Anything else is All. */
const RESULT_TYPES = ['all', 'photos', 'films', 'cameras', 'users', 'albums'] as const
type ResultType = (typeof RESULT_TYPES)[number]
const isResultType = (value: string): value is ResultType => (RESULT_TYPES as readonly string[]).includes(value)

/**
 * Ways to start, on the page before anything is searched and on a search that
 * found nothing. One verb, said once: three buttons each starting with a verb
 * ("Explore photos", "Browse films", "Browse cameras") mixed two of them and
 * wrapped onto two rows at 390px. The nouns fit one row.
 */
const BROWSE_LINKS = (
  <>
    <span aria-hidden className="text-sm text-neutral-500">Browse</span>
    <ButtonLink href="/explore" variant="outline" size="sm">Photos</ButtonLink>
    <ButtonLink href="/films" variant="outline" size="sm">Films</ButtonLink>
    <ButtonLink href="/cameras" variant="outline" size="sm">Cameras</ButtonLink>
  </>
)

/** What a tile in the site's grid draws. */
const PHOTO_TILE_SELECT = {
  id: true,
  thumbnailPath: true,
  mediumPath: true,
  width: true,
  height: true,
  blurHash: true,
  caption: true,
  filmStock: { select: { name: true, brand: true, manufacturer: true } },
  camera: { select: { name: true, brand: true } },
  user: { select: { name: true, username: true } },
} as const satisfies Prisma.PhotoSelect

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; film?: string; camera?: string; user?: string; album?: string; sort?: string; page?: string }> }) {
  const { q: rawQuery = '', type: typeParam = 'all', film, camera, user: scopeUser, album: scopeAlbum, sort: rawSort, page: pageParam } = await searchParams
  // Searching inside a profile or an album is a search of its photos; people,
  // albums and gear results do not apply there.
  const scopedToPhotos = Boolean(scopeUser || scopeAlbum)
  // An unknown type is All, rather than a page with every section hidden.
  const type: ResultType = scopedToPhotos ? 'photos' : isResultType(typeParam) ? typeParam : 'all'
  // No sort means relevance: what the photo shows, then caption matches.
  const sort = parsePhotoSort(rawSort)
  const page = parseIntParam(pageParam ?? null, { fallback: 1, min: 1, max: 100_000 })
  // Only a single-type tab pages; All always shows the first of each.
  const skipFor = (tab: string) => (type === tab ? (page - 1) * RESULTS_PER_PAGE : 0)
  // Trimmed before the empty check: a query of only spaces matched everything.
  const q = rawQuery.trim()

  if (!q) {
    return (
      <PageShell header={<Header />}>
        <PageMain>
          <h1 className={`${pageTitleClass} mb-6`}>Search</h1>
          {/* The same box as above results, so the page does not change shape
              when the first search lands. */}
          <SearchForm user={scopeUser} album={scopeAlbum} autoFocus />
          <nav aria-label="Browse" className="flex flex-wrap items-center gap-3">{BROWSE_LINKS}</nav>
        </PageMain>
      </PageShell>
    )
  }

  const query = q.toLowerCase()

  // Slurs, sexual words and requests for nudity get no results at all, and the
  // page does not repeat the query back.
  if (hasBlockedWords(q, 'search')) {
    return (
      <PageShell header={<Header />}>
        <PageMain>
          <h1 className={`${pageTitleClass} mb-6`}>Search</h1>
          <EmptyState message="No results" hint="Try searching for something else." />
        </PageMain>
      </PageShell>
    )
  }

  // Started first: it is the slowest thing the page waits for, and nothing it
  // needs depends on the rest. Over the limit, the page answers from captions.
  const allowed = rateLimit(
    limitKey('content-search', clientIp(await headers())),
    LIMITS.contentSearch.perIp.limit,
    LIMITS.contentSearch.perIp.windowMs
  ).ok
  const contentSearch = allowed ? searchPhotoContent(q, MAX_RANKED_PHOTOS) : Promise.resolve(null)
  const namesGear = queryNamesGear(q)

  const session = await getServerSession(authOptions)
  const viewerId = (session?.user as { id?: string } | undefined)?.id ?? null
  const hiddenIds = await hiddenUserIds(viewerId)
  const hidden = hiddenFilter(hiddenIds)

  /**
   * What this viewer may see, for the photo previews and counts hanging off a
   * camera or film result.
   *
   * Those relations were loaded with no filter at all, so a search result could
   * preview a private or still-unpublished frame, and every count included
   * them — which also disclosed how many private photos a stock had.
   */
  const photoScope: Prisma.PhotoWhereInput = { ...PUBLIC_PHOTO, ...hidden }

  // What the photos show, from the vision worker, alongside word matches.
  // Null when the worker is unavailable, and then words are all there is. Not
  // used when the query names gear: the photos shot on it are the answer.
  const contentMatches = (await namesGear) ? [] : (await contentSearch) ?? []
  const contentIds = contentMatches.map(m => m.id)


  const userWhere: Prisma.UserWhereInput = {
    AND: [
      {
        OR: [
          { username: { contains: query, mode: 'insensitive' } },
          { name: { contains: query, mode: 'insensitive' } },
        ],
      },
      // A blocked account should not be findable by the person who blocked
      // them, in either direction.
      ...(hiddenIds.length > 0 ? [{ id: { notIn: hiddenIds } }] : []),
    ],
  }

  /**
   * Albums this viewer may find.
   *
   * Public ones, plus their own whatever its visibility — the same rule the
   * photo feed applies to a photograph. Somebody searching for an album they
   * made and set to private should reach it; nobody else should learn it
   * exists. Blocked accounts drop out in both directions, as they do
   * everywhere else on this page.
   */
  const albumWhere: Prisma.CollectionWhereInput = {
    AND: [
      {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
        ],
      },
      { OR: [{ public: true }, ...(viewerId ? [{ userId: viewerId }] : [])] },
      ...(hiddenIds.length > 0 ? [{ userId: { notIn: hiddenIds } }] : []),
    ],
  }

  /**
   * One page of photos. Matching, scope, order and the filter counts live in
   * photoSearch.ts; this fetches the tiles for the page it chose.
   */
  // Alternate names have to be resolved before the film query, so it can
  // filter on the ids they matched.
  const [filmMatches, cameraMatches] = await Promise.all([
    searchCatalog('film', query, MAX_GEAR_MATCHES),
    searchCatalog('camera', query, MAX_GEAR_MATCHES),
  ])
  const filmIds = filmMatches.map((m) => m.id)
  const aliasByFilmId = new Map(filmMatches.map((m) => [m.id, m.matchedAlias]))
  const cameraIds = cameraMatches.map((m) => m.id)
  const aliasByCameraId = new Map(cameraMatches.map((m) => [m.id, m.matchedAlias]))

  // What this search is inside of, for the chip that takes it away.
  const scopeChip = scopeUser
    ? { group: 'Photographer', label: `@${scopeUser}` }
    : scopeAlbum
      ? await prisma.collection
          .findFirst({ where: { id: scopeAlbum, OR: [{ public: true }, ...(viewerId ? [{ userId: viewerId }] : [])] }, select: { name: true } })
          .then(a => (a ? { group: 'Album', label: a.name } : { group: undefined, label: 'Album not found' }))
      : null

  // Run on every tab: the Photos tab's count and the filters come from it.
  const photoSearch = await searchPhotos({
        query,
        contentIds,
        scope: { user: scopeUser, album: scopeAlbum, film, camera },
        // Photos shot on the films and cameras the words name: "kodak" finds
        // what was shot on Kodak, not only frames of a Kodak box.
        gear: { filmIds: filmIds.slice(0, GEAR_PHOTO_MATCHES), cameraIds: cameraIds.slice(0, GEAR_PHOTO_MATCHES) },
        sort,
        viewerId,
        hidden: hiddenIds,
        skip: skipFor('photos'),
        take: RESULTS_PER_PAGE,
      })
  async function photoPage() {
    const ids = photoSearch.ids
    if (!ids.length) return []
    const rows = await prisma.photo.findMany({ where: { id: { in: ids } }, select: PHOTO_TILE_SELECT })
    const byId = new Map(rows.map(r => [r.id, r]))
    return ids.map(id => byId.get(id)).filter(r => r !== undefined)
  }


  const [photos, users, cameras, films, albums] = await Promise.all([
    type === 'all' || type === 'photos' ? photoPage() : [],
    type === 'all' || type === 'users' ? prisma.user.findMany({
      where: userWhere,
      include: { _count: { select: { photos: { where: PUBLIC_PHOTO } } } },
      // A total order, so a page boundary cannot repeat or drop someone.
      orderBy: [{ username: 'asc' }],
      skip: skipFor('users'),
      take: RESULTS_PER_PAGE
    }) : [],
    type === 'all' || type === 'cameras' ? prisma.camera.findMany({
      // Matched by id, like film stocks, so alternate names and the brand
      // relation both count. This page and the type-ahead ran different
      // queries, so a body findable in one was missing from the other.
      where: { id: { in: cameraIds } },
      // A total order, so a page boundary cannot repeat or drop one.
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: skipFor('cameras'),
      take: RESULTS_PER_PAGE
    }) : [],
    type === 'all' || type === 'films' ? prisma.filmStock.findMany({
      // Matched by id, so alternate names count: "5219" has to find Vision3
      // 500T even though the query appears nowhere in its name.
      where: { id: { in: filmIds } },
      include: {
        // Both sides of the manufacturer question, so a result says who
        // actually makes it in the same words the film page uses.
        brandRef: { select: { name: true } },
        manufacturedBy: { select: { name: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: skipFor('films'),
      take: RESULTS_PER_PAGE
    }) : [],
    type === 'all' || type === 'albums' ? prisma.collection.findMany({
      where: albumWhere,
      select: {
        id: true,
        name: true,
        description: true,
        user: { select: { username: true, name: true, avatar: true } },
      },
      // Newest first, with the id breaking the tie: albums made in one import
      // share a createdAt, and without a total order the same search can
      // return them in a different order each time.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: skipFor('albums'),
      take: RESULTS_PER_PAGE
    }) : [],
    ])

  // The preview strips, picked in SQL now that the results are known. Asking
  // Prisma for four photos per result fetched *every* photo of all hundred
  // matched cameras and film stocks and kept four of each, so searching a
  // common word was the most expensive page on the site.
  // The photo counts ride along here, for the same reason and off the same
  // ids: a `_count` on the queries above aggregates the whole Photo table to
  // label at most fifty cards.
  const [cameraPreviews, filmPreviews, cameraPhotoCounts, filmPhotoCounts, albumPreviews, albumPhotoCounts] =
    await Promise.all([
    previewPhotosByGear({
      key: 'cameraId',
      parents: cameras.map((c) => c.id),
      where: Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hiddenIds)}`,
      order: 'recent',
    }),
    previewPhotosByGear({
      key: 'filmStockId',
      parents: films.map((f) => f.id),
      where: Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hiddenIds)}`,
      order: 'recent',
    }),
    photoCountsByCamera(cameras.map((c) => c.id), photoScope),
    photoCountsByFilmStock(films.map((f) => f.id), photoScope),
    // A public album can hold a private photo, and the strip a stranger sees
    // must not include it. Your own album shows your own frames, which is what
    // the viewer clause adds.
    previewPhotosByAlbum({
      albumIds: albums.map((a) => a.id),
      where: viewerId
        ? Prisma.sql`((${VISIBLE_TO_ANYONE}) OR p."userId" = ${viewerId}) ${notHidden(hiddenIds)}`
        : Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hiddenIds)}`,
    }),
    // Published photos only: search is public, whoever is searching.
    visiblePhotoCountsByAlbum(albums.map((a) => a.id), null),
  ])
  const photosByCamera = groupPreviews(cameraPreviews, 'cameraId')
  const photosByFilm = groupPreviews(filmPreviews, 'filmStockId')
  const photosByAlbum = groupPreviews(albumPreviews, 'collectionId')

  // Counted rather than measured off the lists above: those are capped at 50
  // and only fetched for the tab being shown.
  const [photoTotal, userTotal, albumTotal] = await Promise.all([
    Promise.resolve(photoSearch.total),
    prisma.user.count({ where: userWhere }),
    prisma.collection.count({ where: albumWhere }),
  ])

  // The heart on a tile has to open in the right state, as it does on every
  // other grid.
  const [photosWithLikes, viewerLikes] = await Promise.all([
    withLikeCounts(photos),
    viewerId
      ? prisma.like.findMany({
          where: { userId: viewerId, photoId: { in: photos.map((p) => p.id) } },
          select: { photoId: true },
        })
      : [],
  ])
  const likedIds = new Set(viewerLikes.map((like) => like.photoId))
  const photoResults = photosWithLikes.map((photo) => ({ ...photo, liked: likedIds.has(photo.id) }))

  /**
   * What each tab would find, counted whichever tab is open.
   *
   * The labels used to read the fetched arrays, and only the active type is
   * fetched — so opening Films said "Photos (0)" over a search with sixteen
   * photographs in it, and every tab claimed the others were empty. The two
   * gear counts come from the matcher above, which runs for every request
   * because the photo filter needs its ids.
   */
  const tabHref = (tab: string, onPage = 1, { clearFilters = false } = {}) => {
    const params = new URLSearchParams({ q, type: tab })
    if (film && !clearFilters) params.set('film', film)
    if (camera && !clearFilters) params.set('camera', camera)
    if (scopeUser) params.set('user', scopeUser)
    if (scopeAlbum) params.set('album', scopeAlbum)
    if (sort !== 'relevant') params.set('sort', sort)
    if (onPage > 1) params.set('page', String(onPage))
    return `/search?${params}`
  }

  /**
   * A section's heading. On All it carries a link to the section's own tab
   * whenever the tab has more than All shows; on the tab itself the heading
   * is for screen readers only, since the tab already names it.
   */
  const sectionHeading = (title: string, tab: string, shown: number, total: number) =>
    type === 'all' ? (
      <SectionHeader title={title} link={total > shown ? { href: tabHref(tab), label: `See all ${total}` } : undefined} />
    ) : (
      <h2 className="sr-only">{title}</h2>
    )

  const pager = (total: number) => (
    <Pager
      page={page}
      lastPage={Math.max(1, Math.ceil(total / RESULTS_PER_PAGE))}
      hrefFor={next => tabHref(type, next)}
    />
  )

  const tabs = [
    { id: 'all', label: 'All', count: 0 },
    { id: 'photos', label: `Photos (${photoTotal})`, count: photoTotal },
    { id: 'films', label: `Films (${filmMatches.length})`, count: filmMatches.length },
    { id: 'cameras', label: `Cameras (${cameraMatches.length})`, count: cameraMatches.length },
    { id: 'users', label: `People (${userTotal})`, count: userTotal },
    { id: 'albums', label: `Albums (${albumTotal})`, count: albumTotal },
  ]

  /**
   * Where photos go on All, and how many.
   *
   * Photos came first and fifty deep, so searching "kodak" meant scrolling
   * past a wall of frames to reach the Kodak films and cameras, which are
   * what the word names. When anything else matches, those compact sections
   * lead and the photos follow as a short preview with a link to the rest.
   * A search that finds only photos still shows them first and in full.
   */
  const othersFound = albums.length + users.length + cameras.length + films.length > 0
  const photosLast = type === 'all' && othersFound
  const shownPhotos = photosLast ? photoResults.slice(0, ALL_TAB_PHOTO_PREVIEW) : photoResults
  // Split where the photos only image recognition found begin, measured in
  // the full order, so a page that starts past that point is all look-alikes.
  const lookalikeFrom = Math.max(0, photoSearch.lookalikeStart - skipFor('photos'))
  const namedPhotos = shownPhotos.slice(0, lookalikeFrom)
  const lookalikePhotos = shownPhotos.slice(lookalikeFrom)
  // A film or camera chosen, or a page past the end, that leaves nothing: the
  // words did match, so the filter bar stays and says so, rather than the
  // page turning into "nothing found".
  const photosNarrowed = Boolean(film || camera || (type === 'photos' && page > 1))
  // When nothing matched by name, every photo shown is a look-alike, and the
  // section says so in its own heading rather than stacking a second heading
  // under "Photos". On the Photos tab the section heading is hidden, so the
  // look-alike heading stays visible there.
  const onlyLookalikes = namedPhotos.length === 0 && lookalikePhotos.length > 0
  const lookalikeHeading = lookalikePhotos.length > 0 && (!onlyLookalikes || type === 'photos')
  const photoSection = (type === 'all' || type === 'photos') && (photos.length > 0 || (photosNarrowed && photoSearch.unfilteredTotal > 0)) && (
    <section className="mb-10">
      {sectionHeading(onlyLookalikes && type === 'all' ? 'Similar-looking photos' : 'Photos', 'photos', shownPhotos.length, photoTotal)}
      {/* The same filters and sort as the film and camera lists, over the
          films and cameras these results contain. With the photos they
          filter, rather than above the film and camera results on All. */}
      <div className="mb-2">
      <BrowseFilters
        basePath="/search"
        keep={Object.fromEntries(Object.entries({ q, type, user: scopeUser, album: scopeAlbum }).filter(([, v]) => v && v !== 'all')) as Record<string, string>}
        groups={[
          {
            key: 'film',
            label: 'Film',
            values: photoSearch.films.map(f => f.id),
            labels: Object.fromEntries(photoSearch.films.map(f => [f.id, f.name])),
            counts: Object.fromEntries(photoSearch.films.map(f => [f.id, f.count])),
          },
          {
            key: 'camera',
            label: 'Camera',
            values: photoSearch.cameras.map(c => c.id),
            labels: Object.fromEntries(photoSearch.cameras.map(c => [c.id, c.name])),
            counts: Object.fromEntries(photoSearch.cameras.map(c => [c.id, c.count])),
          },
        ]}
        sort={{ key: 'sort', values: ['relevant', 'recent', 'popular'], labels: { relevant: 'Best match', recent: 'Newest', popular: 'Most liked' }, defaultValue: 'relevant' }}
        active={{ film, camera, sort: sort === 'relevant' ? undefined : sort }}
        shown={photoSearch.total}
        total={photoSearch.unfilteredTotal}
        noun={{ one: 'photo', other: 'photos' }}
      />
      </div>
      {photos.length === 0 && (
        <EmptyState
          icon={<PhotoIcon />}
          message="Nothing matches"
          action={{ href: tabHref(type, 1, { clearFilters: true }), label: 'Clear filters' }}
        />
      )}
      {/* The site's grid, not a second one. This was a rectangular grid
          of its own: every frame center-cropped to 3:2 whatever shape it
          was shot in, snapping in over a flat gray box, with no film
          stock, no camera and no heart — so the one page whose argument
          is "see how this stock renders" was the page that cropped the
          frame and flattened the color. */}
      {namedPhotos.length > 0 && <MasonryGrid photos={namedPhotos} />}
      {/* Photos no words, gear or roll led to, said as such: the model ranks
          the closest-looking photos it has, so a place nobody has shot
          still finds some, from places that look like it. */}
      {lookalikePhotos.length > 0 && (
        <div className={namedPhotos.length > 0 ? 'mt-12' : ''}>
          {lookalikeHeading && <h3 className={`${sectionHeadingClass} mb-6`}>Similar-looking photos</h3>}
          <MasonryGrid photos={lookalikePhotos} />
        </div>
      )}
      {type === 'photos' && photos.length > 0 && pager(photoTotal)}
    </section>
  )

  return (
    <PageShell header={<Header />}>

      <PageMain>
        {/* The same visible title as the empty page, so the first search does
            not make the heading vanish from over the box. */}
        <h1 className={`${pageTitleClass} mb-6`}>
          Search<span className="sr-only"> results for {q}</span>
        </h1>
        {/* The query, editable where the results are. The page only echoed it
            back, so a phone, which has no search box in its header bar,
            had to go back to change one word. A new search starts on All. */}
        <SearchForm q={q} user={scopeUser} album={scopeAlbum} />
        {/* What this search is inside of, as an applied filter: removing it
            searches everywhere. */}
        {scopeChip && (
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <AppliedFilterChip
              group={scopeChip.group}
              label={scopeChip.label}
              href={`/search?${new URLSearchParams({ q })}`}
            />
          </div>
        )}

        {!scopedToPhotos && (
        <UnderlineTabs
          label="Result types"
          // Only kinds with results, plus All and whichever tab is open: five
          // tabs reading "(0)" ran off a phone screen and offered nothing.
          tabs={tabs
            .filter(tab => tab.id === 'all' || tab.id === type || tab.count > 0)
            .map(tab => ({ href: tabHref(tab.id), label: tab.label, current: type === tab.id }))}
        />
        )}


        {!photosLast && photoSection}

        {/* Films */}
        {(type === 'all' || type === 'films') && films.length > 0 && (
          <section className="mb-10">
            {sectionHeading('Films', 'films', films.length, filmMatches.length)}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {films.map((film, cardIndex) => (
                <GearBrowseCard
                  key={film.id}
                  kind="film"
                  // The brand from the relation, as the film page does, so the
                  // name and the manufacturer beside it come from one source.
                  gear={{ ...film, brand: film.brandRef.name }}
                  href={canonicalFilmPath(film)}
                  previews={photosByFilm.get(film.id) ?? []}
                  photoCount={filmPhotoCounts.get(film.id) ?? 0}
                  cardIndex={cardIndex}
                  as="h3"
                  extraFact={
                    <ManufacturerValue
                      size="small"
                      status={film.manufacturerStatus}
                      brandName={film.brandRef.name}
                      manufacturerName={film.manufacturedBy?.name}
                    />
                  }
                  // Why this came back for a query its name does not contain —
                  // e.g. "5219" finding Vision3 500T.
                  alsoKnownAs={aliasByFilmId.get(film.id)}
                />
              ))}
            </div>
            {type === 'films' && pager(filmMatches.length)}
          </section>
        )}

        {/* Cameras */}
        {(type === 'all' || type === 'cameras') && cameras.length > 0 && (
          <section className="mb-10">
            {sectionHeading('Cameras', 'cameras', cameras.length, cameraMatches.length)}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cameras.map((camera, cardIndex) => (
                <GearBrowseCard
                  key={camera.id}
                  kind="camera"
                  gear={camera}
                  href={canonicalCameraPath(camera)}
                  previews={photosByCamera.get(camera.id) ?? []}
                  photoCount={cameraPhotoCounts.get(camera.id) ?? 0}
                  cardIndex={cardIndex}
                  // h3: these sit under the section heading above them.
                  as="h3"
                  // Why this came back for a query its name does not contain,
                  // e.g. "Stylus" finding the Mju.
                  alsoKnownAs={aliasByCameraId.get(camera.id)}
                />
              ))}
            </div>
            {type === 'cameras' && pager(cameraMatches.length)}
          </section>
        )}

        {/* Users */}
        {(type === 'all' || type === 'users') && users.length > 0 && (
          <section className="mb-10">
            {sectionHeading('People', 'users', users.length, userTotal)}
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {users.map(user => (
                <li key={user.id}>
                  <PersonRow framed user={user} detail={plural(user._count.photos, 'photo')} />
                </li>
              ))}
            </ul>
            {type === 'users' && pager(userTotal)}
          </section>
        )}

        {/* Albums */}
        {(type === 'all' || type === 'albums') && albums.length > 0 && (
          <section className="mb-10">
            {sectionHeading('Albums', 'albums', albums.length, albumTotal)}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {albums.map((album, cardIndex) => (
                <AlbumCard
                  key={album.id}
                  album={album}
                  previews={photosByAlbum.get(album.id) ?? []}
                  photoCount={albumPhotoCounts.get(album.id) ?? 0}
                  cardIndex={cardIndex}
                  byline={album.user ? <AlbumByline user={album.user} /> : undefined}
                />
              ))}
            </div>
            {type === 'albums' && pager(albumTotal)}
          </section>
        )}

        {photosLast && photoSection}

        {!photoSection && albums.length === 0 && users.length === 0 && cameras.length === 0 && films.length === 0 && (
          (type === 'all' || page === 1) ? (
            <EmptyState
              icon={<SearchIcon />}
              message={`Nothing found for \u201c${q}\u201d`}
              hint="Check the spelling or try fewer words."
              actions={BROWSE_LINKS}
            />
          ) : (
            // A page past the end of a tab that does have results.
            <EmptyState
              icon={<SearchIcon />}
              message="Nothing on this page"
              action={{ href: tabHref(type), label: 'First page' }}
            />
          )
        )}
      </PageMain>

    </PageShell>
  )
}
