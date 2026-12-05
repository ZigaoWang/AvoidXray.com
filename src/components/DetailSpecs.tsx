import type { ReactNode } from 'react'

/**
 * The labeled facts on a camera's or a film stock's own page.
 *
 * Deliberately not the table this replaces. That one printed a row for every
 * column whether or not it held anything, hung a source link off each value
 * and closed with a note grading its own coverage — a wiki's editing furniture
 * on a page somebody opened to look at a camera. It was removed, and the data
 * behind it stayed unreachable.
 *
 * This renders only what is recorded, with no heading, no citations and no
 * coverage note. A stock with two known properties gets two lines and takes up
 * two lines' worth of the page.
 */
export default function DetailSpecs({
  specs,
}: {
  /**
   * `value` is a node, not a string: the rows that used to be laid out by
   * hand above the prose — the manufacturer, the respool lineage, the single
   * use cameras a stock arrives in — carry links and a note of their own, and
   * folding them in here is what stopped six label-and-value pairs from
   * standing between a reader and the first sentence about the thing.
   */
  specs: Array<{ label: string; value: ReactNode }>
}) {
  if (specs.length === 0) return null

  return (
    // Under a finger every row is 44px, not only the ones whose value is a
    // link, so the list keeps one rhythm; the rows then need no gap.
    <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 pointer-coarse:gap-y-0 border-t border-neutral-800 pt-4 text-sm">
      {specs.map((spec) => (
        <div key={spec.label} className="contents">
          <dt className="flex items-center text-neutral-500 pointer-coarse:min-h-11">{spec.label}</dt>
          {/* The value in one box, so a mix of links and words keeps its
              spaces instead of each piece becoming its own flex item. */}
          <dd className="flex items-center text-neutral-200 pointer-coarse:min-h-11"><div>{spec.value}</div></dd>
        </div>
      ))}
    </dl>
  )
}
