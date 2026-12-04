import Link from 'next/link'
import { focusRing } from './focus'
import { eyebrowClass } from './PageHeader'

/**
 * A number and what it counts, in a panel: a profile's stats, the admin
 * overview, analytics, the moderation queue.
 *
 * There were four looks for this: 24px and 30px figures, the label above or
 * below in three greys, panels on neutral-900 and neutral-950 or none.
 */
export default function Stat({ label, value, href, children }: {
  label: string
  value: number | string
  /** Where the number leads, when there is a page of what it counts. */
  href?: string
  /** A line under the label: a change against last week, a note. */
  children?: React.ReactNode
}) {
  const body = (
    <>
      <div className="text-2xl font-black tracking-tight text-white tabular-nums">
        {typeof value === 'number' ? value.toLocaleString('en-US') : value}
      </div>
      <div className={`mt-1 ${eyebrowClass}`}>{label}</div>
      {children && <div className="mt-1 text-xs text-neutral-500">{children}</div>}
    </>
  )
  const panel = 'block border border-neutral-800 bg-neutral-900 p-4'
  return href
    ? <Link href={href} className={`${panel} transition-colors hover:border-neutral-600 ${focusRing}`}>{body}</Link>
    : <div className={panel}>{body}</div>
}

/**
 * One of the counts under a profile's name ("12 photos", "3 followers"), the
 * plain numbers and the Followers and Following buttons alike.
 *
 * On a phone the counts share one row in equal columns, the number over its
 * word, each 44px tall. As a wrapping line of "12 photos" pairs, two of them
 * 44px tap targets, five counts broke over two lines 50px apart with one or
 * two left on the second.
 */
export const profileCountsClass =
  'flex flex-wrap items-center gap-x-6 gap-y-2 max-sm:grid max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:gap-x-2'
export const profileCountClass =
  'max-sm:flex max-sm:min-h-11 max-sm:min-w-0 max-sm:flex-col max-sm:items-center max-sm:justify-center max-sm:text-center'
/** The word under a count's number on a phone, beside it from sm. */
export const profileCountWordClass = 'ml-1 text-sm text-neutral-500 max-sm:ml-0 max-sm:text-xs'
