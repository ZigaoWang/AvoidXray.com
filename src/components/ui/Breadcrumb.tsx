import { Fragment } from 'react'
import Link from 'next/link'
import { focusRing } from './focus'
import { touchLink } from './touch'

/**
 * Where a page sits, as links back up the trail, ending on the page itself.
 *
 * Four pages each wrote their own. Two did not wrap, so a long film or camera
 * name ran off the side of a phone, and one sat further from its heading than
 * the rest.
 *
 * Always one line. On a phone the current page is left out: it is the title
 * printed directly under the trail, and a long one wrapped the trail onto a
 * second line that repeated it, which is why trails such as GOV.UK's never
 * carry the current page. From `sm` it is shown and is the part that
 * truncates. A step back up the trail is capped and truncates too, so a long
 * name cannot push the rest off the line.
 *
 * A trail of one step is not drawn on a phone at all: with the current page
 * left out it is a lone "Home" over the title, which says nothing the header's
 * logo does not.
 */
export default function Breadcrumb({
  trail,
  current,
}: {
  trail: { href: string; label: string }[]
  current: string
}) {
  return (
    <nav aria-label="Breadcrumb" className={`mb-6 text-sm ${trail.length < 2 ? 'hidden sm:block' : ''}`}>
      <ol className="flex min-w-0 items-center gap-x-2 whitespace-nowrap text-neutral-500">
        {trail.map((step, i) => (
          <Fragment key={step.href}>
            <li className="min-w-0 max-w-48 shrink-0">
              {/* py-1 lifts the 20px line of text to 28px under a mouse; under
                  a finger the link is 44px. The label is a span of its own so
                  it can truncate inside the flex box a finger gets. */}
              <Link href={step.href} className={`flex max-w-full py-1 hover:text-white ${touchLink} ${focusRing}`}>
                <span className="min-w-0 truncate">{step.label}</span>
              </Link>
            </li>
            <li aria-hidden className={`shrink-0 ${i === trail.length - 1 ? 'hidden sm:block' : ''}`}>/</li>
          </Fragment>
        ))}
        <li aria-current="page" className="hidden min-w-0 truncate text-neutral-300 sm:block">{current}</li>
      </ol>
    </nav>
  )
}
