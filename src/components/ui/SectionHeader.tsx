import Link from 'next/link'
import { focusRing } from './focus'
import { sectionHeadingClass } from './PageHeader'
import { touchLink } from './touch'

/**
 * A section's heading with, opposite it, the link to the rest: "Latest
 * frames · See all", "More like this · More on Portra 400".
 *
 * Written out on the home page, the photo page and search, in two link
 * styles (gray to red, and lighter gray to white) and with or without an
 * arrow.
 */
export default function SectionHeader({ title, link, className = 'mb-6' }: {
  title: React.ReactNode
  link?: { href: string; label: string }
  className?: string
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${className}`}>
      <h2 className={`shrink-0 ${sectionHeadingClass}`}>{title}</h2>
      {link && (
        <Link href={link.href} className={`flex min-w-0 text-sm text-neutral-500 transition-colors hover:text-white ${touchLink} ${focusRing}`}>
          {/* The heading keeps its line on a phone and a long link gives way,
              cut with an ellipsis. In a span, since an ellipsis does not
              draw on a flex container, which touchLink makes the link. */}
          <span className="truncate">{link.label} &rarr;</span>
        </Link>
      )}
    </div>
  )
}
