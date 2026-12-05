import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { focusRing } from '@/components/ui/focus'
import { sunkenSurface } from '@/components/ui/surface'

/**
 * The grid selectable tiles sit in. Row major, and deliberately not the
 * masonry the public wall uses: CSS columns flow down the first column and then
 * the second, so a shift-clicked range would take a column rather than the run
 * anybody could see. Here the order is the interface.
 */
export const TILE_GRID = 'grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6'

/**
 * The one control a tile carries in its top right corner: open the photo,
 * remove the file. Drawn on any device without hover, revealed on hover or
 * focus where there is one. 36px under a mouse, 44px under a finger.
 */
export const tileCornerClass =
  'absolute top-0.5 right-0.5 z-10 grid h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11 place-items-center text-white ' +
  'drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-opacity ' +
  'opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 ' +
  `[@media(hover:hover)]:group-focus-within:opacity-100 disabled:invisible ${focusRing}`

/**
 * A photo that can be picked: Your photos, the upload grid, an album's picker.
 *
 * Selection is a white ring and a filled box in the corner, never brand red:
 * red is kept for the one action a screen wants.
 *
 * Two modes, chosen by whether the tile can open anything.
 *
 * 1. Select only (no `onOpen`, no `href`). The whole tile is the select
 *    control and the box in the corner is its picture. This is the upload
 *    grid, where there is no photo page to open yet.
 *
 * 2. A tap opens, a checkbox selects (`onOpen` or `href` given). The tile's
 *    main area opens the photo. The box in the top left corner is its own
 *    button with a 44px hit area: shown on hover or focus with a mouse, always
 *    on a touch screen, and always once the tile is selected. Pass
 *    `selecting` as true while anything in the grid is selected, and a tap
 *    anywhere on the tile toggles it instead of opening, so a second and
 *    third photo are one tap each.
 *
 * Both controls report through `onSelect` with the click event, so the grid
 * reads `event.shiftKey` for a range in either mode.
 *
 * Anything else on the tile (the corner control, a retry) is its own button
 * above the main area.
 */
export default function SelectableTile({
  selected,
  onSelect,
  onOpen,
  href,
  openLabel,
  selecting = false,
  label,
  image,
  corner,
  badges,
  overlay,
  below,
  dimmed = false,
  photoId,
}: {
  selected: boolean
  /** Toggle this tile. Read `event.shiftKey` to take a range. */
  onSelect: (event: MouseEvent<HTMLElement>) => void
  /** Open the photo in place, such as in a dialog. Turns on mode 2. */
  onOpen?: (event: MouseEvent<HTMLElement>) => void
  /** Open the photo's page, in the same tab. Turns on mode 2. */
  href?: string
  /** What the open control is called. Defaults to "Open" and the label. */
  openLabel?: string
  /** Mode 2 only: something in the grid is selected, so a tap toggles. */
  selecting?: boolean
  /**
   * Names the photo. In mode 1 it is the whole tile's name; in mode 2 the
   * checkbox is "Select" and this, and the open control is `openLabel`.
   */
  label: string
  /** The picture, filling the square. */
  image: ReactNode
  corner?: ReactNode
  /** Small states in the bottom left: Private, Not finished. */
  badges?: ReactNode
  /** Over the whole frame: progress, a spinner, an error strip. */
  overlay?: ReactNode
  /** A line under the tile, for what needs words. */
  below?: ReactNode
  /** Skipped or refused: still shown, drawn back. */
  dimmed?: boolean
  /** For a drag-select box to find the tile. */
  photoId?: string
}) {
  const opens = Boolean(onOpen || href)
  const selectLabel = `Select ${label}`

  const mainClass =
    'absolute inset-0 z-0 cursor-pointer focus-visible:outline focus-visible:outline-2 ' +
    'focus-visible:outline-offset-[-2px] focus-visible:outline-white'

  let main: ReactNode
  if (!opens) {
    main = (
      <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={label} className={mainClass} />
    )
  } else {
    // One element whether or not the grid is selecting, so focus is not lost
    // when the first photo is ticked. While selecting it is a pointer
    // shortcut for the checkbox, which stays the control in the tab order.
    const mainProps = {
      onClick: (event: MouseEvent<HTMLElement>) => {
        if (!selecting) {
          onOpen?.(event)
          return
        }
        event.preventDefault()
        onSelect(event)
      },
      'aria-label': selecting ? selectLabel : openLabel ?? `Open ${label}`,
      tabIndex: selecting ? -1 : undefined,
      className: mainClass,
    }
    main = href ? <Link href={href} {...mainProps} /> : <button type="button" {...mainProps} />
  }

  // A picture that fails to load leaves the plain tile rather than the
  // browser's broken image glyph. The picture is the caller's, so its error
  // is caught on the way down: an image's error does not bubble, but the
  // capture phase still passes every ancestor.
  // Hidden straight on the element rather than through state: nothing else
  // on the tile depends on it.
  const imageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const frame = imageRef.current
    if (!frame) return
    const hide = () => { frame.style.visibility = 'hidden' }
    const onError = (event: Event) => {
      if (event.target instanceof HTMLImageElement) hide()
    }
    frame.addEventListener('error', onError, true)
    // One that failed before this ran, such as during hydration.
    const img = frame.querySelector('img')
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) hide()
    return () => frame.removeEventListener('error', onError, true)
  }, [])

  const box = (
    <span
      className={`grid h-5 w-5 place-items-center border transition-colors ${
        selected ? 'bg-white border-white' : 'bg-black/60 border-white/80'
      }`}
    >
      {selected && (
        <svg className="h-3 w-3 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
        </svg>
      )}
    </span>
  )

  return (
    <div className={dimmed ? 'opacity-50' : undefined} data-photo-id={photoId}>
      <div
        // The sunken fill is what shows beside a photo that does not fill the
        // square, so the bars fade into the page instead of framing it.
        className={`group relative aspect-square overflow-hidden ${sunkenSurface} transition-opacity duration-200 ${
          selected ? 'ring-2 ring-white' : 'hover:opacity-90 active:opacity-80'
        }`}
      >
        {main}
        <div ref={imageRef} className="pointer-events-none absolute inset-0">
          {image}
        </div>
        {opens ? (
          // 44px around a 20px box that sits where it always has, 6px in from
          // the corner. Hidden only where there is a mouse to reveal it.
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={selectLabel}
            onClick={onSelect}
            className={`absolute left-0 top-0 z-10 grid h-11 w-11 cursor-pointer place-items-start p-1.5 transition-opacity
                        focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]
                        focus-visible:outline-white ${
              selected || selecting
                ? 'opacity-100'
                : 'opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 ' +
                  '[@media(hover:hover)]:group-focus-within:opacity-100'
            }`}
          >
            {box}
          </button>
        ) : (
          <span className="pointer-events-none absolute left-1.5 top-1.5 z-10" aria-hidden>
            {box}
          </span>
        )}
        {corner}
        {overlay}
        {badges && (
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 flex flex-wrap items-end gap-1">
            {badges}
          </span>
        )}
      </div>
      {below}
    </div>
  )
}
