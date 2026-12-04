import { requireAdminPage } from '@/lib/admin/auth'
import { prisma } from '@/lib/db'
import { FEEDBACK_STATUSES, feedbackKindLabel, isFeedbackStatus } from '@/lib/feedback'
import FeedbackItem, { type AdminFeedback } from './FeedbackItem'
import EmptyState from '@/components/ui/EmptyState'
import type { FeedbackStatus } from '@prisma/client'
import { formatDate } from '@/lib/formatDate'
import PageHeader from '@/components/ui/PageHeader'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import Pager from '@/components/ui/Pager'

export const dynamic = 'force-dynamic'

/** Newest first within a status: an unanswered report is worth more attention. */
const PAGE_SIZE = 50

export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  await requireAdminPage()
  const { status, page: rawPage } = await searchParams
  const page = Math.max(1, Number.parseInt(rawPage ?? '', 10) || 1)
  // 'ALL' is handled before the enum check rather than through it: it is a view
  // of the queue, not a status a report can hold, so isFeedbackStatus rejects
  // it and the Everything tab would have quietly rendered the open ones.
  const active: FeedbackStatus | 'ALL' =
    status === 'ALL' ? 'ALL' : isFeedbackStatus(status) ? status : 'OPEN'

  const [items, counts] = await Promise.all([
    prisma.feedback.findMany({
      where: active === 'ALL' ? {} : { status: active },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        kind: true,
        message: true,
        email: true,
        pageUrl: true,
        userAgent: true,
        status: true,
        createdAt: true,
        lastNudgeAt: true,
        user: { select: { username: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, body: true, author: true, createdAt: true },
        },
      },
    }),
    prisma.feedback.groupBy({ by: ['status'], _count: { _all: true } }),
  ])

  const countFor = (value: FeedbackStatus) =>
    counts.find((c) => c.status === value)?._count._all ?? 0
  const total = counts.reduce((sum, c) => sum + c._count._all, 0)
  const inView = active === 'ALL' ? total : countFor(active)
  const lastPage = Math.max(1, Math.ceil(inView / PAGE_SIZE))
  const statusHref = (value: FeedbackStatus | 'ALL') =>
    value === 'OPEN' ? '/admin/feedback' : `/admin/feedback?status=${value}`
  const pageHref = (to: number) => {
    const base = statusHref(active)
    if (to === 1) return base
    return `${base}${base.includes('?') ? '&' : '?'}page=${to}`
  }

  const rows: AdminFeedback[] = items.map((item) => ({
    id: item.id,
    reference: item.reference,
    kindLabel: feedbackKindLabel(item.kind),
    message: item.message,
    email: item.email,
    username: item.user?.username ?? null,
    pageUrl: item.pageUrl,
    userAgent: item.userAgent,
    status: item.status,
    messages: item.messages.map((m) => ({
      id: m.id,
      body: m.body,
      author: m.author,
      sentAt: formatDate(m.createdAt),
    })),
    createdAt: formatDate(item.createdAt),
    nudgedAt:
      item.lastNudgeAt ? formatDate(item.lastNudgeAt) : null,
  }))

  const tabs: { value: FeedbackStatus | 'ALL'; label: string; count: number }[] = [
    ...FEEDBACK_STATUSES.map((s) => ({
      value: s.value as FeedbackStatus,
      label: s.label,
      count: countFor(s.value),
    })),
    { value: 'ALL' as const, label: 'All', count: total },
  ]

  return (
    <div>
      <PageHeader title="Feedback" description={<>Sent through <span className="text-neutral-400">/feedback</span>.</>} />

      <UnderlineTabs
        label="Filter by status"
        tabs={tabs.map(tab => ({
          href: statusHref(tab.value),
          label: `${tab.label} ${tab.count}`,
          current: active === tab.value,
        }))}
      />

      {rows.length === 0 ? (
        <EmptyState
          size="compact"
          message={active === 'ALL' ? 'No feedback yet' : `No feedback marked ${tabs.find(t => t.value === active)?.label ?? ''}`.trim()}
        />
      ) : (
        <div className="space-y-4">
          {rows.map((item) => (
            <FeedbackItem key={item.id} item={item} />
          ))}
        </div>
      )}

      <Pager page={Math.min(page, lastPage)} lastPage={lastPage} hrefFor={pageHref} />
    </div>
  )
}
