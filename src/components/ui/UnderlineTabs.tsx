import Link from 'next/link'
import { focusRingInset } from './focus'
import TabScroller from './TabScroller'

/**
 * The look of one tab in a row of underlined tabs, for the rows built from
 * buttons rather than links.
 *
 * Every inactive tab carries a transparent border so the row does not shift
 * by 2px when the selection moves, and the padding gives a short label such
 * as "All" a target wider than its letters.
 */
export function underlineTabClass(current: boolean) {
  return `block whitespace-nowrap border-b-2 px-2 py-3 text-sm font-medium transition-colors ${focusRingInset} ${
    current ? 'border-brand text-white' : 'border-transparent text-neutral-500 hover:text-white'
  }`
}

/**
 * A row of underlined tabs that are links: Explore's feeds, search result
 * types, and the Photos and Albums halves of Your work.
 *
 * Each page had its own copy, and they had drifted: different gaps and
 * padding, a 2px jump on two of them, and no aria-current on those two.
 */
export default function UnderlineTabs({
  label,
  tabs,
  trailing,
  className = 'mb-8',
}: {
  label: string
  /**
   * Links, or buttons where the choice is a client component's state (a
   * profile's sections): give `onSelect` instead of `href`, plus a `key`.
   */
  tabs: ({ label: string; current: boolean } & (
    | { href: string; onSelect?: never; key?: string }
    | { onSelect: () => void; href?: never; key: string }
  ))[]
  /** Something to sit at the far end of the row, such as a create button. */
  trailing?: React.ReactNode
  /** The row's outer spacing; a row stuck under the header wants none. */
  className?: string
}) {
  return (
    <nav aria-label={label} className={`flex items-center gap-4 border-b border-neutral-800 ${className}`}>
      {/* Pulled left by the tab padding, so the first label lines up with the
          page heading above it. */}
      <TabScroller className="-ml-2 flex min-w-0 gap-2">
        {tabs.map(tab => tab.href !== undefined ? (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.current ? 'page' : undefined}
            className={underlineTabClass(tab.current)}
          >
            {tab.label}
          </Link>
        ) : (
          // aria-pressed rather than a tab list: these switch what the page
          // shows without the arrow-key contract role="tablist" promises.
          <button
            key={tab.key}
            type="button"
            aria-pressed={tab.current}
            onClick={tab.onSelect}
            className={underlineTabClass(tab.current)}
          >
            {tab.label}
          </button>
        ))}
      </TabScroller>
      {trailing && <div className="ml-auto shrink-0">{trailing}</div>}
    </nav>
  )
}
