import type { ReactNode } from 'react'

/**
 * The title block an index screen opens with.
 *
 * Explore, Film stocks, Cameras, Albums, Search and Your photos are the
 * same object — a title, a line about it, sometimes one action, then a row of
 * tabs or filter chips over a grid. They opened at four different heading
 * sizes (text-2xl, text-3xl, text-4xl, and a 3xl→4xl step) with four different
 * top paddings and three different gaps underneath, so moving between two of
 * them through the same navigation made the page jump for no reason a reader
 * could name.
 *
 * One size, stepped for the phone: 30px there, 36px from md, because a flat
 * 36px title eats a 375px screen. One gap below.
 *
 * Detail pages — a film stock, a camera, an album, a photograph — are a
 * different kind of screen and are not this. They open on the name of a thing,
 * with its own layout around it.
 */
/**
 * The heading over a section *inside* a page — "Photos", "Shot with", "Latest
 * frames", "More on Portra 400".
 *
 * A class rather than a component, because these sit in a dozen different
 * layouts: some are alone, some are opposite a count, some opposite a link.
 * What they have to share is the rank, and they did not: the same level of
 * heading was 18px on a photo page, 20px on search, 24px over a grid of
 * thumbnails and 12px uppercase on a profile, so on the film page "Photos"
 * shouted over "Shot with" and over the name of the stock itself.
 */
export const sectionHeadingClass = 'text-xl font-bold text-white'

/**
 * The title an index screen opens with, for a page that lays out its own
 * header rather than using PageHeader: search, feedback, the guidelines.
 */
export const pageTitleClass = 'text-3xl font-black tracking-tight text-white md:text-4xl'

/**
 * The name a person's profile opens on, and a message page's title. A step
 * down from pageTitleClass, because the name sits beside an avatar and a
 * count, not alone over a grid. Albums, rolls and collections use the full
 * size.
 */
export const pageTitleCompactClass = 'text-2xl font-black tracking-tight text-white md:text-3xl'

/**
 * Where the parts of a roll's, an album's and a collection's head go: the
 * title block, the page's actions (Share, Edit album) and the owner's row
 * (avatar, name, Follow).
 *
 * From sm the actions sit opposite the title. On a phone they end the owner's
 * row: under a title that took the full width they wrapped onto a line of
 * their own, a lone Share right-aligned under the Follow button. One grid
 * rather than a second copy of the actions per size, so each control is in the
 * page once.
 */
export const detailHeadClass = {
  frame: 'mb-8 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3',
  title: 'col-span-2 min-w-0 sm:col-span-1',
  actions: 'col-start-2 row-start-2 flex shrink-0 items-center gap-2 sm:row-start-1 sm:self-start',
  owner: 'col-start-1 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1',
}

/**
 * The small uppercase label over a group of controls or a block of facts:
 * "Reference", "Look", "Joined".
 *
 * There were a dozen of them at 10px and 11px, in four greys and three
 * letter spacings. 12px is the floor: under it the uppercase strokes run
 * together on a phone. neutral-400 so it still clears contrast on the darkest
 * panels.
 */
export const eyebrowClass = 'text-xs font-bold uppercase tracking-wider text-neutral-400'

export default function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  /** The line under the title. A node, because some of them carry a count. */
  description?: ReactNode
  /** One control, drawn opposite the title: Add a film, Create Album. */
  action?: ReactNode
}) {
  return (
    <div className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div>
        <h1 className={pageTitleClass}>{title}</h1>
        {description && <p className="mt-2 text-neutral-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}
