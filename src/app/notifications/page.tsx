import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { hiddenUserIds } from '@/lib/blocks'
import { loginHref } from '@/lib/loginHref'
import { decodeCursor, notificationPage } from '@/lib/notifications'
import Header from '@/components/Header'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import Pager from '@/components/ui/Pager'
import NotificationItem from '@/components/NotificationItem'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Notifications',
  robots: { index: false, follow: false },
}

/** Rows per page, after grouping. */
const PAGE_SIZE = 30

/**
 * The address of a page. Paged by cursor, so to step back the address carries
 * the cursors of the pages before it (`back`); page 1 has none.
 */
function pageHref(before: string | null, back: string[]): string {
  if (!before) return '/notifications'
  const params = new URLSearchParams({ before })
  if (back.length > 0) params.set('back', back.join(','))
  return `/notifications?${params}`
}

/**
 * Every notification, a page at a time. The bell holds the latest twenty, and
 * anything older had nowhere to be read.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; back?: string }>
}) {
  const { before: beforeParam, back: backParam } = await searchParams
  const before = decodeCursor(beforeParam)
  // Malformed entries are dropped rather than trusted.
  const back = before ? (backParam ?? '').split(',').filter(c => decodeCursor(c)) : []
  const here = before ? pageHref(beforeParam!, back) : '/notifications'
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect(loginHref(here))
  const userId = (session.user as { id: string }).id

  const hidden = await hiddenUserIds(userId)
  const { rows, next } = await notificationPage(userId, hidden, { before, groups: PAGE_SIZE })

  // Opening the list reads it, as opening the bell does. The rows above were
  // read first, so they still say which ones were new.
  if (rows.some(n => !n.read)) {
    await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } })
  }

  return (
    <PageShell header={<Header />}>
      <PageMain width="prose">
        <PageHeader title="Notifications" />

        {rows.length === 0 ? (
          before ? (
            <EmptyState message="No older notifications" action={{ href: '/notifications', label: 'Back to page 1' }} />
          ) : (
            <EmptyState
              message="No notifications yet"
              hint="Likes, comments and follows show up here."
              action={{ href: '/explore', label: 'Explore photos' }}
            />
          )
        ) : (
          <ul className="divide-y divide-neutral-800 border border-neutral-800">
            {rows.map(n => (
              <li key={n.id}>
                <NotificationItem n={n} fresh={!n.read} />
              </li>
            ))}
          </ul>
        )}

        {rows.length > 0 && (
          <Pager
            page={before ? back.length + 2 : 1}
            hasNext={Boolean(next)}
            hrefFor={to => to > (before ? back.length + 2 : 1)
              ? pageHref(next, before ? [...back, beforeParam!] : [])
              : pageHref(back.at(-1) ?? null, back.slice(0, -1))}
          />
        )}
      </PageMain>
    </PageShell>
  )
}
