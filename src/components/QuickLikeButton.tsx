'use client'

import { Heart, useLike } from './ui/like'

/**
 * The like control on a grid tile.
 *
 * It used to be `opacity-0 group-hover:opacity-100`, which on a phone meant an
 * invisible but fully live button sitting over the top-right corner of every
 * photograph: nothing to see, and a tap near the corner liked the picture
 * without ever showing that it had. It is drawn on any device without hover,
 * and still reveals on hover where there is one.
 *
 * It also had no accessible name and no pressed state, so it read to a screen
 * reader as an unlabeled button on each of a hundred tiles.
 *
 * The focus ring is the shared one with white swapped in for the brand red,
 * which is the single deliberate difference. Every other control on the site
 * puts its ring against a surface we chose; this button has no surface of its
 * own and sits straight on the photograph, so there is no backdrop to have
 * picked a contrasting color against. White is what the glyph and the count
 * already use here, for that same reason.
 *
 * The heart and count sit on a small dark square rather than straight on the
 * photograph with a drop shadow: a shadowed white heart vanished on a bright
 * sky and was the loudest thing on a dark frame. The square reads the same on
 * both.
 */
export default function QuickLikeButton({
  photoId,
  initialLiked,
  initialCount,
}: {
  photoId: string
  initialLiked: boolean
  initialCount: number
}) {
  const { liked, count, animating, toggle, label } = useLike(photoId, initialLiked, initialCount)

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={liked}
      // The visible square stays 28px, 6px in from the corner; under a
      // finger the transparent button around it grows to 44px, down and to
      // the left, so the square does not move.
      className="absolute top-0 right-0 flex items-start justify-end p-1.5
                 pointer-coarse:min-h-11 pointer-coarse:min-w-11 transition-opacity
                 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-2px]
                 focus-visible:outline-white
                 opacity-100 [@media(hover:hover)]:opacity-0
                 [@media(hover:hover)]:group-hover:opacity-100
                 [@media(hover:hover)]:group-focus-within:opacity-100
                 [@media(hover:hover)]:focus-visible:opacity-100"
    >
      <span className="flex h-7 min-w-7 items-center justify-center gap-1 bg-black/45 px-1.5 text-white">
        <Heart filled={liked} className={`h-4 w-4 ${animating ? 'animate-heart-pop' : ''}`} />
        {count > 0 && <span className="text-xs font-semibold tabular-nums">{count}</span>}
      </span>
    </button>
  )
}
