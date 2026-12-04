import Image from 'next/image'
import { PRIMARY_NAV } from '@/lib/nav'
import Footer from '@/components/Footer'
import HeaderShellControls from './HeaderShellControls'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

/**
 * The placeholders a route shows while its server component is still running.
 *
 * Every page here is `force-dynamic` and renders on demand, and none of them
 * had a loading state — so following a link did nothing visible at all until
 * the server answered. Measured against production that was 2.5s on /explore
 * and 1.5s on the homepage, during which the browser sits on the *previous*
 * page with no indication that anything was happening. People press the link
 * again.
 *
 * A Suspense fallback may not itself suspend, so these cannot render the real
 * <Header />, which reads the session. The bar below is a static replica at the
 * same height, carrying the same logo and links, so the chrome does not appear
 * to vanish and come back. The account corner is drawn by HeaderShellControls,
 * which reads the session the browser already holds and draws the same
 * controls as shapes that do nothing. The footer is the real one: it reads no
 * session, and every page that follows a skeleton ends on it.
 */

/**
 * One placeholder block. `animate-skeleton` is defined in globals.css.
 *
 * `delay` offsets the fade so a grid of these drifts rather than pulsing in
 * unison — a whole page blinking on one beat is the thing that reads as a
 * loading screen instead of as the page arriving. Kept under a second so
 * nothing sits obviously still.
 */
export function Bar({ className = '', delay = 0 }: { className?: string; delay?: number }) {
  return (
    <div
      className={`animate-skeleton ${className}`}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
    />
  )
}

function HeaderShell() {
  return (
    // Same status-bar padding as the real header, or the chrome jumps
    // down by the notch height the moment the page swaps in.
    <header className="sticky top-0 z-40 bg-page pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
        <Image src="/logo.svg" alt="" width={160} height={32} priority />
        <nav className="hidden items-center gap-6 md:flex" aria-hidden>
          <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Search</span>
          {PRIMARY_NAV.map(item => (
            <span key={item.href} className="text-xs font-medium uppercase tracking-wide text-neutral-400">
              {item.label}
            </span>
          ))}
          <HeaderShellControls variant="wide" />
        </nav>
        <HeaderShellControls variant="phone" />
      </div>
    </header>
  )
}

/**
 * The frame every skeleton below sits in. `aria-busy` and the live region say
 * that something is coming, so this is not silence for a screen reader either.
 *
 * `header` is for a client page that is waiting on its own data: the real
 * header is already there, so it is drawn rather than its placeholder.
 */
export function PageSkeleton({ children, header }: { children: React.ReactNode; header?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      {header ?? <HeaderShell />}
      <main id="main-content" tabIndex={-1} className="flex-1" aria-busy="true">
        <span className="sr-only" role="status">
          Loading
        </span>
        {children}
      </main>
      {/* As PageShell ends, so the footer does not arrive with the page. */}
      <Footer />
    </div>
  )
}

/**
 * The stand-in for `ui/PageHeader`, which is one shape on every index screen.
 *
 * Written against that component rather than per page: the sizes used to
 * differ between pages and each placeholder copied its own, so a page whose
 * title changed size left a skeleton that shifted everything under it on
 * arrival. `h-9 md:h-10` is the line height of `text-3xl md:text-4xl`.
 */
export function PageHeaderSkeleton({
  action = false,
  description = true,
  wrapsOnPhone = false,
}: {
  action?: boolean
  /** Off for a page whose header is a title alone, such as the edit forms. */
  description?: boolean
  /** The description runs to a second line on a phone, as the catalog indexes' do. */
  wrapsOnPhone?: boolean
}) {
  return (
    <div className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-4" aria-hidden>
      <div>
        <Bar className="h-9 w-56 max-w-full md:h-10 md:w-64" />
        {description && <Bar className="mt-2 h-6 w-72 max-w-full" delay={80} />}
        {description && wrapsOnPhone && <Bar className="h-6 w-40 sm:hidden" delay={120} />}
      </div>
      {/* The h-10 of a size="md" button, drawn only where the page has one.
          Not on a phone: the button is for signed-in readers only, a loading
          screen cannot know who is signed in, and on a phone it wraps onto a
          row of its own, so drawing it pushed everything below 56px lower
          than the page most visitors get. Beside the title it moves nothing. */}
      {action && <Bar className="hidden h-10 w-36 shrink-0 sm:block" delay={160} />}
    </div>
  )
}

/**
 * A row of tabs on its rule, boxed exactly as the real links are.
 *
 * The padding and the transparent bottom border are copied rather than
 * approximated: a bar with its own margins came out ~18px shorter than the
 * navigation it replaced, which is a visible jump on a page whose whole content
 * sits below it.
 */
export function TabsSkeleton({
  widths,
  className = '',
  padding = 'py-3',
}: {
  widths: readonly string[]
  className?: string
  /** The vertical padding on the real tab links. */
  padding?: string
}) {
  return (
    <div className={`flex gap-4 border-b border-neutral-800 ${className}`} aria-hidden>
      {widths.map((width, i) => (
        <span key={i} className={`block border-b-2 border-transparent ${padding}`}>
          <Bar className={`h-5 ${width}`} />
        </span>
      ))}
    </div>
  )
}

/**
 * The filter bar the browse pages carry between their title and their grid.
 *
 * GridToolbar without a search, as the catalog indexes draw it: the count on
 * the left, the sort and the Filters button on the right, one row at every
 * width. Under `sm` the sort is a select of about 128px; from `sm` the
 * segmented row ("Most photos", "Recently shot", "A–Z").
 */
export function FilterBarSkeleton() {
  return (
    <div className="mb-8 flex items-center gap-3" aria-hidden>
      {/* "25 films", at text-sm. */}
      <Bar className="h-5 w-[60px]" />
      <div className="ml-auto flex items-center gap-3">
        <Bar className="h-8 w-[128px] pointer-coarse:h-11 sm:w-[228px]" delay={160} />
        {/* The Filters button: icon, label and chevron. */}
        <Bar className="h-8 w-[101px] pointer-coarse:h-11" delay={320} />
      </div>
    </div>
  )
}

/**
 * SamplePhotosHeader: the heading over a page's photos, an optional line under
 * it, then the toolbar (search, count, sort) as GridToolbar lays it out. On a
 * phone the search has the first row and the count and the sort's select the
 * second; from `sm` it is one row with the search growing.
 */
export function PhotosHeaderSkeleton({
  summary = false,
  search = false,
  sort = false,
}: {
  summary?: boolean
  search?: boolean
  sort?: boolean
}) {
  return (
    <div className="mb-6" aria-hidden>
      {/* h-7 is the line height of the section heading. */}
      <Bar className="h-7 w-40 max-w-full" />
      {summary && <Bar className="mt-1 h-5 w-44" delay={80} />}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {search && <Bar className="h-8 w-full pointer-coarse:h-11 sm:w-auto sm:min-w-48 sm:flex-1" delay={80} />}
        {/* "120 photos", at text-sm. */}
        <Bar className="h-5 w-20" delay={160} />
        {/* The select under sm, "Random", "Newest" and "Most liked" from sm. */}
        {sort && <Bar className="ml-auto h-8 w-[128px] pointer-coarse:h-11 sm:ml-0 sm:w-[190px]" delay={320} />}
      </div>
    </div>
  )
}

/**
 * The dense square thumbnails /manage lays its own photographs out in.
 *
 * Its own shape rather than TileGridSkeleton's: that one is search's 3:2 tiles
 * three or four to a row, and this grid runs six squares wide on a desktop, so
 * either placeholder in the other's page is a visible re-layout on arrival.
 */
export function ThumbGridSkeleton({ count = 24 }: { count?: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <Bar key={i} className="aspect-square" delay={(i % 5) * 160} />
      ))}
    </div>
  )
}

/**
 * A masonry of photographs, in the same columns and the same gap the real grid
 * uses, so the swap when the photos arrive is a change of content rather than a
 * change of layout.
 *
 * The breakpoints below are MasonryGrid's own — it lays out 2 columns under
 * 640px, 3 under 1024 and 4 above. This showed 1, 2 and 4 instead, which meant
 * that on a phone the placeholder was a single column of very large tiles and
 * the photographs that replaced it were two columns of small ones, and on a
 * tablet every tile shrank by a third. Only the desktop case ever looked right,
 * which is why it read as intermittent.
 *
 * Keep these in step with `COLUMN_QUERIES` in components/MasonryGrid.tsx.
 */
export function MasonrySkeleton({ count = 12 }: { count?: number }) {
  // Fixed, repeating aspect ratios rather than random ones: a skeleton must
  // render identically on the server and the client.
  const ratios = ['aspect-[3/4]', 'aspect-[4/3]', 'aspect-square', 'aspect-[2/3]']
  // The two extra columns appear at exactly the widths the real grid adds them.
  const visibility = ['', '', 'hidden sm:flex', 'hidden lg:flex']

  return (
    <div className="flex gap-4">
      {visibility.map((className, col) => (
        <div key={col} className={`flex flex-1 flex-col gap-4 ${className}`}>
          {Array.from({ length: Math.ceil(count / visibility.length) }).map((_, row) => (
            <Bar
              key={row}
              className={ratios[(col + row) % ratios.length]}
              delay={((col * 3 + row) % 5) * 160}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * A film x camera combination page: breadcrumb, heading, the two gear panels
 * side by side, then the grid.
 *
 * This route had no loading boundary of its own, so it inherited the film
 * page's, which opens with a full-width hero and a column of specifications.
 * The combination page has neither, so the placeholder and the page that
 * replaced it shared almost no shape at all.
 */
export function ComboDetailSkeleton() {
  return (
    <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
      <Bar className="mb-6 h-5 w-72 max-w-full" />
      {/* The heading runs to two lines on a phone, where it is the tallest
          thing above the fold. */}
      <Bar className="mb-3 h-9 w-full max-w-2xl md:h-10" />
      <Bar className="mb-8 h-5 w-full max-w-xl" delay={160} />

      <div className="mb-10 grid gap-4 md:grid-cols-2">
        {[0, 1].map(i => (
          <div key={i} className="flex gap-4 border border-neutral-800 bg-neutral-900 p-4">
            <Bar className="h-24 w-24 shrink-0" delay={i * 160} />
            <div className="min-w-0 flex-1">
              <Bar className="mb-2 h-3 w-16" delay={i * 160} />
              <Bar className="mb-3 h-5 w-40 max-w-full" delay={i * 160 + 80} />
              <div className="flex flex-wrap gap-1.5">
                {/* h-[22px] is px-2 py-0.5 around text-xs, plus the border. */}
                {['w-16', 'w-12', 'w-20'].map(width => (
                  <Bar key={width} className={`h-[22px] ${width}`} delay={i * 160 + 160} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <PhotosHeaderSkeleton summary search sort />
      <MasonrySkeleton />
    </div>
  )
}

/** The film and camera cards: a four-up photo strip over a name and count. */
export function GearGridSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="border border-neutral-800 bg-neutral-900">
          <div className="grid grid-cols-4 gap-px bg-neutral-800">
            {Array.from({ length: 4 }).map((_, j) => (
              <Bar key={j} className="aspect-square" delay={((i + j) % 5) * 160} />
            ))}
          </div>
          <div className="flex items-center gap-4 p-4">
            <Bar className="h-24 w-32 flex-shrink-0" delay={(i % 5) * 160} />
            <div className="min-w-0 flex-1">
              <Bar className="mb-2 h-5 w-40" delay={(i % 5) * 160} />
              <Bar className="h-4 w-24" delay={(i % 5) * 160 + 80} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Films, cameras and labs, which are one page with three data sets
 * (CatalogIndex): the header, the filter bar and the card grid.
 */
export function CatalogIndexSkeleton({ action = false }: {
  /** The header's add button, which labs do not have. */
  action?: boolean
}) {
  return (
    <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
      <PageHeaderSkeleton action={action} description={false} />
      <FilterBarSkeleton />
      <GearGridSkeleton />
    </div>
  )
}

/**
 * The album cards: the same four-up strip, over a name, a count and an owner.
 *
 * Shares the strip with the gear cards but not the body — an album card carries
 * stacked text and a byline where a camera card carries a product photograph
 * beside its name, and standing one in for the other put the cards about twenty
 * pixels out.
 */
export function AlbumGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="border border-neutral-800 bg-neutral-900">
          <div className="grid grid-cols-4 gap-px bg-neutral-800">
            {Array.from({ length: 4 }).map((_, j) => (
              <Bar key={j} className="aspect-square" delay={((i + j) % 5) * 160} />
            ))}
          </div>
          <div className="p-4 pb-2">
            {/* h-7 is the line height of the text-lg title. */}
            <Bar className="h-7 w-48 max-w-full" delay={(i % 5) * 160} />
            <Bar className="mt-1 h-5 w-20" delay={(i % 5) * 160 + 80} />
          </div>
          <div className="flex items-center gap-2 px-4 pb-4">
            <Bar className="h-5 w-5" delay={(i % 5) * 160} />
            <Bar className="h-5 w-24" delay={(i % 5) * 160 + 80} />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * The photo page: the frame itself, then the column of panels beside it.
 *
 * The aspect ratio is a guess, so the real photograph will resize the box when
 * it arrives. That is still better than the alternative, which was the grid
 * you came from sitting frozen for half a second with nothing to say.
 */
export function PhotoSkeleton() {
  return (
    // PageMain's `viewer` column.
    <div className={`${pageColumnClass('wide')} py-6 md:py-8`}>
      <div className="flex flex-col gap-6 lg:flex-row md:gap-8">
        <div className="lg:flex-1">
          <div className="border border-neutral-800">
            <Bar className="aspect-[3/2] w-full" />
            <div className="flex items-center justify-between border-t border-neutral-800 bg-neutral-900 px-4 py-3">
              <Bar className="h-4 w-20" />
              <Bar className="h-4 w-16" delay={160} />
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Bar className="h-24" />
            <Bar className="h-24" delay={160} />
          </div>
        </div>
        <div className="space-y-6 lg:w-80">
          <Bar className="h-24" />
          <Bar className="h-32" delay={160} />
          <Bar className="h-40" delay={320} />
        </div>
      </div>
    </div>
  )
}

/** A profile: the header block, the tab bar, then the grid. */
export function ProfileSkeleton() {
  // The profile's own column and rhythm, as ProfileTabs and the page draw it.
  const band = `${pageColumnClass('wide')} py-8 md:py-10`
  return (
    <>
      <div className="border-b border-neutral-900">
        {/* The avatar beside the name on a phone, beside everything above. */}
        <div className={`${band} grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-4 sm:gap-x-8`}>
          <Bar className="h-20 w-20 shrink-0 sm:row-span-2 sm:h-36 sm:w-36" />
          <div className="min-w-0">
            <Bar className="h-8 w-48 max-w-full md:h-9" delay={160} />
            <Bar className="mt-1 h-5 w-28" delay={240} />
          </div>
          <div className="col-span-2 min-w-0 space-y-4 sm:col-span-1 sm:col-start-2">
            <Bar className="h-5 w-80 max-w-full" delay={320} />
            {/* The counts: one 44px row on a phone, under a 4px gap. */}
            <div className="flex gap-6 max-sm:h-12 max-sm:items-end">
              <Bar className="h-6 w-20" delay={160} />
              <Bar className="h-6 w-24" delay={320} />
              <Bar className="h-6 w-20" delay={480} />
            </div>
          </div>
        </div>
      </div>
      {/* The tab row, boxed as UnderlineTabs draws it. */}
      <div className={pageColumnClass('wide')}>
        <TabsSkeleton widths={['w-12', 'w-10', 'w-10']} />
      </div>
      <div className={band}>
        {/* GridToolbar: the search, then the count, the sort and Filters.
            Two rows on a phone, one from sm. */}
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <Bar className="h-8 w-full pointer-coarse:h-11 sm:w-auto sm:min-w-48 sm:flex-1" />
          <Bar className="h-5 w-20" delay={160} />
          <div className="ml-auto flex items-center gap-3">
            <Bar className="h-8 w-[128px] pointer-coarse:h-11 sm:w-[190px]" delay={240} />
            <Bar className="h-8 w-[101px] pointer-coarse:h-11" delay={320} />
          </div>
        </div>
        <MasonrySkeleton count={12} />
      </div>
    </>
  )
}

/**
 * A film, camera or lab page: breadcrumb, the GearHero panel, the related
 * links, Community notes, then the grid.
 *
 * The two middle sections were missing once. The photos came up roughly where
 * the related links belong and were then pushed down by close to 400px the
 * moment the page answered, which is the largest jump on the site.
 *
 * A lab has no product shot and no notes, so `lab` drops both.
 */
export function GearDetailSkeleton({ lab = false }: { lab?: boolean }) {
  return (
    <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
      {/* h-5: the breadcrumb is text-sm, which is a 20px line. */}
      <Bar className="mb-6 h-5 w-64 max-w-full" />
      <div className="mb-8 border border-neutral-800">
        <div className="flex flex-col md:flex-row">
          {!lab && <Bar className="min-h-[200px] w-full md:w-2/5 lg:w-1/3" />}
          <div className="flex-1 space-y-4 p-6 md:p-8">
            {/* h-9 md:h-10: the name is text-3xl md:text-4xl, as the
                index that links here sets its own title. */}
            <Bar className="h-9 w-72 max-w-full md:h-10" delay={160} />
            <div className="flex flex-wrap gap-2">
              {/* h-[22px] is px-2 py-0.5 around text-xs, plus the border. */}
              <Bar className="h-[22px] w-20" delay={160} />
              <Bar className="h-[22px] w-24" delay={320} />
              <Bar className="h-[22px] w-16" delay={480} />
            </div>
            {/* The summary sentence. */}
            <Bar className="h-6 w-full max-w-xl" delay={320} />
            {/* Suggest edit, a small outline button. */}
            <Bar className="mt-6 h-8 w-36 pointer-coarse:h-11" delay={480} />
          </div>
        </div>
      </div>
      {/* The related links: cameras on a film page, films on a camera page.
          Reserved even though the list is dropped for gear nobody has
          uploaded for yet: the pages people open have photos, and the
          masonry below makes the same assumption. */}
      <div className="mb-10">
        {/* h-7 is the line height of the section heading. */}
        <Bar className="mb-4 h-7 w-28" />
        {/* One per row on a phone, as GearLinks lays them out. */}
        <div className="flex flex-col gap-y-2 pointer-coarse:gap-y-6 sm:flex-row sm:flex-wrap sm:gap-x-6 sm:pointer-coarse:gap-y-2">
          {/* Fixed, repeating widths rather than random ones: a skeleton must
              render identically on the server and the client. */}
          {['w-32', 'w-24', 'w-40', 'w-28', 'w-36'].map((width, i) => (
            <Bar key={i} className={`h-5 ${width}`} delay={i * 160} />
          ))}
        </div>
      </div>
      {!lab && (
        <div className="mb-10">
          <div className="mb-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            {/* The section heading, and the button under it on a phone and
                beside it from sm, a small Button in every one of its states. */}
            <Bar className="h-7 w-52" />
            <Bar className="h-8 w-28 pointer-coarse:h-11" delay={160} />
          </div>
          <div className="space-y-4">
            {[0, 1].map(i => (
              <div key={i} className="flex gap-3">
                {/* A 36px avatar beside three lines of text, as
                    CommunityNotes draws them while it waits. */}
                <Bar className="h-9 w-9 flex-shrink-0" delay={i * 160} />
                <div className="flex-1 space-y-2">
                  <Bar className="h-3 w-32" delay={i * 160} />
                  <Bar className="h-3 w-full" delay={i * 160 + 80} />
                  <Bar className="h-3 w-3/4" delay={i * 160 + 160} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* The photos heading, the photographers and the toolbar. A lab's
          photos have no search box. */}
      <PhotosHeaderSkeleton summary search={!lab} sort />
      <MasonrySkeleton count={12} />
    </div>
  )
}

/**
 * The album form: a breadcrumb and title, then one column of fields beside
 * the album's photos. /albums/create and /albums/[id]/edit fetch on mount, so
 * they draw this themselves as well as through a route `loading.tsx`.
 */
export function AlbumFormSkeleton() {
  return (
    <div className={`${pageColumnClass()} ${pagePaddingClass}`}>
      {/* The breadcrumb is a text-sm line with mb-6. */}
      <Bar className="mb-6 h-5 w-44" />
      <PageHeaderSkeleton description={false} />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <div className="space-y-5 border border-neutral-800 bg-neutral-900/50 p-5">
            {/* Name and description: a label over a field, twice. */}
            {[0, 1].map(i => (
              <div key={i} className="space-y-2">
                <Bar className="h-4 w-28" delay={i * 160} />
                <Bar className={i === 0 ? 'h-11 w-full' : 'h-20 w-full'} delay={i * 160 + 80} />
              </div>
            ))}
            {/* Who can see it: the caption, the pair and its hint. */}
            <div className="space-y-2">
              <Bar className="h-4 w-40" />
              <Bar className="h-8 w-full" delay={160} />
              <Bar className="h-4 w-52" delay={320} />
            </div>
            {/* Save and Cancel, in the panel from lg only. */}
            <div className="hidden space-y-3 border-t border-neutral-800 pt-4 lg:block">
              <Bar className="h-10 w-full" delay={160} />
              <Bar className="h-10 w-full" delay={320} />
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          {/* The "Photos" heading, the two views, then the tile grid. */}
          <Bar className="mb-4 h-7 w-24" />
          <Bar className="mb-4 h-8 w-64 max-w-full" delay={160} />
          <ThumbGridSkeleton count={12} />
        </div>
      </div>
    </div>
  )
}

/**
 * The photo form: one narrow column of fields — /photos/[id]/edit.
 *
 * Here for the same reason AlbumFormSkeleton is. That page fetches on mount so
 * it cannot use a route `loading.tsx` either, and it showed the word "Loading"
 * centered in an empty black page. The column is max-w-xl rather than the album
 * form's max-w-6xl, and the controls are at three different heights, so a
 * stack of identical bars would have re-laid the form out on arrival.
 */
export function PhotoFormSkeleton() {
  return (
    <div className={`${pageColumnClass('form')} ${pagePaddingClass}`}>
      {/* The breadcrumb, then the PageHeader the page titles itself with. */}
      <Bar className="mb-6 h-5 w-40" />
      <PageHeaderSkeleton description={false} />

      {/* The photo being edited, in its padded box. */}
      <Bar className="mb-8 h-48 w-full" />

      <div className="space-y-6">
        {/* Caption, three rows of textarea, then date taken, an h-10 field. */}
        <div>
          <Bar className="mb-2 h-4 w-24" />
          <Bar className="h-[94px] w-full sm:h-[82px]" delay={80} />
        </div>
        <div>
          <Bar className="mb-2 h-4 w-24" delay={160} />
          <Bar className="h-10 w-full pointer-coarse:h-11" delay={240} />
        </div>
        {/* Camera and film stock. A combobox is taller than a plain field:
            h-[50px] is its p-3 around text-base, plus the border. */}
        {[0, 1].map(i => (
          <div key={i}>
            <Bar className="mb-2 h-4 w-24" delay={(i + 2) * 160} />
            <Bar className="h-[50px] w-full" delay={(i + 2) * 160 + 80} />
          </div>
        ))}
        {/* The visibility pair and the line explaining it, at the height of
            the segmented row that draws it. */}
        <div>
          <Bar className="mb-2 h-4 w-32" />
          <Bar className="h-8 w-full pointer-coarse:h-11" delay={160} />
          <Bar className="mt-1.5 h-4 w-56 max-w-full" delay={320} />
        </div>
        {/* Save and the quieter way out, both at the h-10 of a medium button. */}
        <div className="flex items-center gap-2 pt-4">
          <Bar className="h-10 w-24" />
          <Bar className="h-10 w-24" delay={160} />
        </div>
      </div>
    </div>
  )
}

/**
 * Settings, while the session is still being read.
 *
 * The page rendered nothing at all until then, so it opened as a black screen
 * with no header, and the header then dropped in on top of the form.
 */
export function SettingsSkeleton() {
  return (
    <div className={`${pageColumnClass('form')} ${pagePaddingClass}`}>
      <PageHeaderSkeleton description={false} />
      {/* The SectionHeader: a text-xl line. */}
      <Bar className="mb-6 h-7 w-24" />
      <div className="space-y-5">
        {/* Avatar and its Change button. */}
        <div>
          <Bar className="mb-2 h-4 w-16" />
          <div className="flex items-center gap-4">
            <Bar className="h-20 w-20 rounded-full" delay={80} />
            <Bar className="h-10 w-40 pointer-coarse:h-11" delay={160} />
          </div>
        </div>
        {/* Username, email, display name: a label over an h-10 field. */}
        {[0, 1, 2].map(i => (
          <div key={i}>
            <Bar className="mb-2 h-4 w-24" delay={(i + 1) * 160} />
            <Bar className="h-10 w-full" delay={(i + 1) * 160 + 80} />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The upload page while the session, or the account an admin is uploading
 * for, is still loading. Its title and the drop area, where the page had
 * rendered nothing, or the words "Loading user info" on an empty screen.
 */
export function UploadSkeleton() {
  return (
    <div className={`${pageColumnClass('wide')} ${pagePaddingClass}`}>
      <PageHeaderSkeleton />
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Bar className="h-56 w-full" delay={80} />
        </div>
        {/* The details panel, which a phone does not draw until photos are in. */}
        <div className="hidden space-y-4 lg:col-span-2 lg:block">
          {[0, 1, 2].map(i => (
            <div key={i}>
              <Bar className="mb-2 h-4 w-24" delay={(i + 1) * 160} />
              <Bar className="h-10 w-full" delay={(i + 1) * 160 + 80} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * A list of posts, each an avatar beside a name and two lines: community notes
 * and comments while they load. Comments said "Loading comments…" where the
 * notes beside them drew this.
 */
export function ThreadSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4" aria-busy="true">
      <span className="sr-only">{label}</span>
      {[0, 1].map(i => (
        <div key={i} className="flex gap-3">
          <Bar className="h-9 w-9 flex-shrink-0" delay={i * 150} />
          <div className="flex-1 space-y-2">
            <Bar className="h-3 w-32" delay={i * 150} />
            <Bar className="h-3 w-full" delay={i * 150 + 75} />
            <Bar className="h-3 w-3/4" delay={i * 150 + 150} />
          </div>
        </div>
      ))}
    </div>
  )
}
