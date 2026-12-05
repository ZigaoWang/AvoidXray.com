/**
 * A field that sits in a toolbar row: the search over a profile's photos, the
 * camera and film pickers over Your photos.
 *
 * h-9 including the border, the outer height of the sort control, the Filters
 * button and the filter chips it shares a row with. At the form height it stood
 * a step taller than the row, and the hand-made copies of this had dropped the
 * brand focus ring along the way. Still text-base on a phone, for the iOS zoom
 * described on BASE, and 44px under a finger like the rest of that row.
 *
 * A function rather than a constant because the left padding depends on what
 * sits inside the field (a search glyph, a thumbnail), and there is no class
 * merging here to let a later `pl-8` beat an earlier `px-3`.
 */
export function toolbarFieldClass(padding = 'px-3') {
  return (
    `h-9 pointer-coarse:h-11 w-full bg-transparent text-white text-base sm:text-[13px] ${padding} ` +
    'border border-line-control placeholder:text-neutral-500 hover:border-neutral-500 ' +
    'focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand ' +
    'disabled:text-neutral-500 disabled:cursor-not-allowed transition-colors'
  )
}
