'use client'

import { useState } from 'react'
import Link from 'next/link'
import SectionHeader from '@/components/ui/SectionHeader'
import { filterPillClass } from '@/components/ui/FilterPill'
import { focusRing } from '@/components/ui/focus'
import { touchLink } from '@/components/ui/touch'

/**
 * The boxes stay 32px under a finger, where other pills grow to 44px: at that
 * height a film's ten cameras filled a phone screen above the photos. The hit
 * area extends 4px past the box on each side, into the 8px gap between rows.
 */
const COMPACT = 'relative pointer-coarse:h-8! before:absolute before:-inset-y-1 before:inset-x-0 before:content-[""]'

/** How many links show before "Show all". */
const SHOWN = 10

/**
 * A titled list of links to related pages, each with how many photos it has:
 * the cameras a film was shot with, the films a camera used, a lab's films and
 * cameras, and the other pairings on a pairing page.
 *
 * Each link is a bordered box, so where one ends and the next begins is
 * plain and the whole box is the tap target. Capped, because a popular film's
 * list filled a phone screen above the photos. The rest are hidden with CSS
 * rather than left out, so every link is still in the page for search engines.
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
      <ul className="flex flex-wrap gap-2">
        {items.map((item, i) => (
          <li key={item.href} className={i >= SHOWN && !open ? 'hidden' : undefined}>
            <Link href={item.href} className={`${filterPillClass(false)} ${COMPACT}`}>
              {item.label}
              <span className="tabular-nums text-neutral-500">
                ({item.count.toLocaleString('en-US')})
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
