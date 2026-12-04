'use client'

import { useState } from 'react'
import Link from 'next/link'
import SectionHeader from '@/components/ui/SectionHeader'
import { focusRing } from '@/components/ui/focus'
import { touchLink } from '@/components/ui/touch'

/** How many links show before "Show all". */
const SHOWN = 10

/**
 * A titled list of links to related pages, each with how many photos it has:
 * the cameras a film was shot with, the films a camera used, a lab's films and
 * cameras, and the other pairings on a pairing page.
 *
 * Drawn as links, not chips. They used the filter chip's look, so a list of
 * cameras read as a way to narrow the photos below when every one of them
 * leaves the page. Capped, because a popular film's list filled a phone
 * screen above the photos. The rest are hidden with CSS rather than left out,
 * so every link is still in the page for search engines.
 */
export default function GearLinks({
  heading,
  items,
}: {
  heading: string
  items: { href: string; label: string; count: number }[]
}) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  const more = items.length - SHOWN

  return (
    <section className="mb-10">
      <SectionHeader title={heading} className="mb-4" />
      {/* One link per row on a phone. Wrapped, the names of different
          lengths left a ragged run with some links alone between pairs. */}
      <ul className="flex flex-col gap-y-2 text-sm pointer-coarse:gap-y-0 sm:flex-row sm:flex-wrap sm:gap-x-6">
        {items.map((item, i) => (
          <li key={item.href} className={i >= SHOWN && !open ? 'hidden' : undefined}>
            <Link
              href={item.href}
              className={`group inline-flex items-baseline gap-1.5 ${touchLink} ${focusRing}`}
            >
              <span className="text-neutral-200 underline decoration-neutral-700 underline-offset-4 transition-colors group-hover:text-white group-hover:decoration-white">
                {item.label}
              </span>
              <span className="tabular-nums text-neutral-500">
                {item.count.toLocaleString('en-US')}
                <span className="sr-only"> {item.count === 1 ? 'photo' : 'photos'}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className={`mt-3 inline-flex min-h-8 items-center text-sm font-medium text-neutral-400 underline decoration-neutral-700 underline-offset-4 transition-colors hover:text-white ${touchLink} ${focusRing}`}
        >
          {open ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  )
}
