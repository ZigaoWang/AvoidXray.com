'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ADMIN_RESOURCES } from '@/lib/admin/resources'
import { focusRing, focusRingInset } from '@/components/ui/focus'
import { touchMinHeight } from '@/components/ui/touch'

interface NavItem {
  href: string
  label: string
}

const content = (name: keyof typeof ADMIN_RESOURCES): NavItem => ({
  href: `/admin/${name}`,
  label: ADMIN_RESOURCES[name].plural,
})

/**
 * The admin sections, work first.
 *
 * The queues are what gets opened every day, so they lead; they used to be
 * split between Content and Operations, with Reports in one and the other four
 * in the other.
 */
const GROUPS: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [{ href: '/admin', label: 'Overview' }] },
  {
    title: 'Queues',
    items: [
      content('reports'),
      { href: '/admin/revisions', label: 'Proposed changes' },
      // Product images proposed for cameras and films. Field edits are
      // reviewed under Proposed changes; an image is a file, which a revision
      // cannot carry. See docs/db-objects.md.
      { href: '/admin/moderation', label: 'Catalog images' },
      { href: '/admin/screening', label: 'Waiting for review' },
      { href: '/admin/feedback', label: 'Feedback' },
    ],
  },
  {
    title: 'Content',
    items: (['photos', 'users', 'comments', 'cameras', 'films', 'brands', 'labs', 'albums', 'notes'] as const).map(content),
  },
  {
    title: 'Site',
    items: [
      { href: '/admin/traffic', label: 'Traffic' },
      { href: '/admin/maintenance', label: 'Maintenance' },
      { href: '/admin/activity', label: 'Activity' },
    ],
  },
]

/** A section stays lit on the pages beneath it; Overview only on itself. */
function isCurrent(pathname: string, href: string) {
  return href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
}

function Links({ pathname }: { pathname: string }) {
  return (
    <>
      {GROUPS.map(group => (
        <div key={group.title ?? 'top'} className="flex flex-col gap-0.5">
          {group.title && <p className="px-3 pb-1 pt-4 text-xs font-medium text-neutral-500">{group.title}</p>}
          {group.items.map(item => {
            const current = isCurrent(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`flex items-center border-l-2 px-3 py-2 text-sm transition-colors ${touchMinHeight} ${focusRingInset} ${
                  current
                    ? 'border-brand bg-neutral-900 text-white'
                    : 'border-transparent text-neutral-400 hover:bg-neutral-900/60 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </div>
      ))}
    </>
  )
}

/**
 * On a phone the sections fold into one control that names where you are.
 * Remounted on every navigation (see the key below), so it is closed again on
 * the page it led to.
 */
function PhoneNav({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false)
  const here = GROUPS.flatMap(g => g.items).find(item => isCurrent(pathname, item.href))?.label ?? 'Find'
  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="admin-sections"
        onClick={() => setOpen(o => !o)}
        className={`flex h-11 w-full items-center justify-between border border-neutral-800 px-3 text-sm text-white ${focusRing}`}
      >
        <span>
          <span className="text-neutral-500">Admin: </span>
          {here}
        </span>
        <svg className={`h-4 w-4 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div id="admin-sections" className="border border-t-0 border-neutral-800 pb-2">
          <Links pathname={pathname} />
        </div>
      )}
    </div>
  )
}

export default function AdminNav() {
  const pathname = usePathname() ?? ''
  return (
    <nav aria-label="Admin sections" className="flex-shrink-0 lg:w-52">
      <PhoneNav key={pathname} pathname={pathname} />
      <div className="hidden border-r border-neutral-900 pr-4 lg:block">
        <Links pathname={pathname} />
      </div>
    </nav>
  )
}
