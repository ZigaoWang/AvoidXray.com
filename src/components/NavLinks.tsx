'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { isCurrentSection, PRIMARY_NAV } from '@/lib/nav'
import { focusRing } from '@/components/ui/focus'
import { touchLink } from '@/components/ui/touch'

/**
 * The primary links, with the current section marked.
 *
 * Nothing in the header used to indicate where you were, so on a site that is
 * mostly grids of photographs every page looked alike. `aria-current` carries
 * the same information to a screen reader as the underline does visually.
 */
export default function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() ?? ''

  return (
    <>
      {PRIMARY_NAV.map(item => {
        const current = isCurrentSection(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={current ? 'page' : undefined}
            // 44px tall under a finger, for a touch laptop wide enough to
            // show this nav.
            className={`relative text-xs uppercase tracking-wide font-medium transition-colors ${touchLink} ${focusRing}
              ${current ? 'text-white' : 'text-neutral-400 hover:text-white'}
              after:absolute after:left-0 after:right-0 after:-bottom-1.5 after:h-px after:transition-colors
              ${current ? 'after:bg-brand' : 'after:bg-transparent'}`}
          >
            {item.label}
          </Link>
        )
      })}
    </>
  )
}
