import Link from 'next/link'
import { requireAdminPage } from '@/lib/admin/auth'
import { prisma } from '@/lib/db'
import { isResourceName } from '@/lib/admin/resources'
import { summarizeDetail } from '@/lib/admin/adminActionRow'
import { formatDateTime } from '@/lib/formatDate'
import { plural } from '@/lib/plural'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import Pager from '@/components/ui/Pager'
import AdminFilter from './AdminFilter'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 50

/** Target ids shown in a row before the rest are counted. */
const IDS_SHOWN = 3

/**
 * Where a target can be opened. The admin tables find a record by its id
 * through `?q=`, as /admin/find links to them; a held photo is a photo. Any
 * other resource has no page that takes an id, so its ids stay text.
 */
function targetHref(resource: string, id: string): string | null {
  const section = resource === 'screening' ? 'photos' : resource
  if (!isResourceName(section)) return null
  const q = encodeURIComponent(id)
  // Reports open on the open ones; a resolved report needs the full list.
  return section === 'reports' ? `/admin/reports?q=${q}&filter=all` : `/admin/${section}?q=${q}`
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ admin?: string; page?: string }>
}) {
  await requireAdminPage()
  const { admin: rawAdmin, page: rawPage } = await searchParams
  const page = Math.max(1, Number.parseInt(rawPage ?? '', 10) || 1)
  const adminId = rawAdmin?.trim() || ''
  const where = adminId ? { adminId } : {}

  const [rows, total, actors] = await Promise.all([
    prisma.adminAction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.adminAction.count({ where }),
    // Every admin with a row, for the filter. An account since deleted has no
    // id left to filter by; its rows still show under All admins.
    prisma.adminAction.groupBy({ by: ['adminId'], where: { adminId: { not: null } } }),
  ])
  const admins = await prisma.user.findMany({
    where: { id: { in: actors.map(a => a.adminId).filter((id): id is string => id !== null) } },
    select: { id: true, username: true },
    orderBy: { username: 'asc' },
  })

  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageHref = (to: number) => {
    const params = new URLSearchParams()
    if (adminId) params.set('admin', adminId)
    if (to > 1) params.set('page', String(to))
    const query = params.toString()
    return query ? `/admin/activity?${query}` : '/admin/activity'
  }

  return (
    <div>
      <PageHeader title="Activity" description="What each admin changed, newest first. Reads are not recorded." />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <AdminFilter admins={admins} active={adminId} />
        <span className="text-xs tabular-nums text-neutral-500">{plural(total, 'action')}</span>
      </div>

      {rows.length === 0 ? (
        <EmptyState size="compact" message="No admin actions recorded yet" />
      ) : (
        // Scrolls sideways inside its own border, so the page itself never does.
        <div className="overflow-x-auto overscroll-x-contain border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-neutral-900 text-left">
                {['When', 'Admin', 'Action', 'What', 'Details'].map(label => (
                  <th key={label} className="whitespace-nowrap px-3 py-2 text-xs font-medium text-neutral-400">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const summary = summarizeDetail(row.detail)
                const shown = row.targetIds.slice(0, IDS_SHOWN)
                const more = row.count - shown.length
                return (
                  <tr key={row.id} className="border-t border-neutral-900 hover:bg-neutral-900/50">
                    <td className="whitespace-nowrap px-3 py-2 align-top text-neutral-300">{formatDateTime(row.createdAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-neutral-300">{row.adminUsername}</td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-neutral-300">{row.action}</td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-neutral-300">
                      <div>{row.resource}{row.count > 0 && `, ${row.count.toLocaleString('en-US')}`}</div>
                      {shown.length > 0 && (
                        <div className="font-mono text-xs text-neutral-500">
                          {shown.map((id, i) => {
                            const href = targetHref(row.resource, id)
                            return (
                              <span key={id}>
                                {i > 0 && ', '}
                                {href ? <Link href={href} className="hover:text-white">{id}</Link> : id}
                              </span>
                            )
                          })}
                          {more > 0 && ` and ${more.toLocaleString('en-US')} more`}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top text-neutral-300">
                      <div className="max-w-56 truncate" title={summary || undefined}>{summary}</div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pager className="mt-4" page={Math.min(page, lastPage)} lastPage={lastPage} hrefFor={pageHref} />
    </div>
  )
}
