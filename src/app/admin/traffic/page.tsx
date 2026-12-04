import PageHeader from '@/components/ui/PageHeader'
import Stat from '@/components/ui/Stat'
import SegmentedLinks from '@/components/ui/SegmentedLinks'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import { requireAdminPage } from '@/lib/admin/auth'
import {
  getOverview,
  bounceRate,
  averageVisit,
  analyticsConfigured,
  type Overview,
} from '@/lib/analytics/umami'
import { readPopularity, popularityPath, type Ranked } from '@/lib/analytics/popularity'
import BarList, { type BarRow } from '../BarList'
import { formatDateTime } from '@/lib/formatDate'

/**
 * The site's traffic, from its two sources, one tab each.
 *
 * Visitors is Umami, running beside the site: sessions, bounce rate and
 * referrers, from the day it was installed. Access log is the nginx log, which
 * reaches further back and counts visitors Umami cannot see, but knows nothing
 * beyond "this page was served". Two tabs rather than one merged screen, so
 * neither number is read as the other.
 *
 * Checks access itself rather than trusting the layout's check, which a
 * crafted router-state header can skip (see requireAdminPage). Rendering on the
 * server is what keeps the Umami key out of the browser.
 */

/** Windows offered. Thirty is the default because a week is noisy at this volume. */
const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
] as const

const nf = new Intl.NumberFormat('en-US')

function duration(seconds: number | null): string {
  if (seconds === null) return 'No data'
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** Direction against the previous window of the same length. */
function Delta({ now, before }: { now: number; before: number | undefined }) {
  if (before === undefined || before === 0) return null
  const change = Math.round(((now - before) / before) * 100)
  if (change === 0) return <span>No change</span>
  const up = change > 0
  return (
    <span className={`tabular-nums ${up ? 'text-success-light' : ''}`}>
      {up ? '↑' : '↓'} {Math.abs(change)}%
    </span>
  )
}

/** The daily series, as bars. No chart library: this is one dimension over time. */
function Series({ series }: { series: Overview['series'] }) {
  const peak = Math.max(1, ...series.map(p => p.pageviews))

  return (
    <section className="border border-neutral-800 bg-neutral-900">
      <h2 className="border-b border-neutral-800 px-4 py-2.5 text-sm font-medium text-white">Pageviews over time</h2>
      {series.length === 0 ? (
        <p className="px-4 py-6 text-sm text-neutral-500">Nothing recorded in this window yet</p>
      ) : (
        <div className="flex h-36 items-end gap-[3px] px-4 py-4">
          {series.map(point => {
            const date = new Date(point.date).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              timeZone: 'UTC',
            })
            return (
              <div
                key={point.date}
                className="min-w-[2px] flex-1 bg-brand/70 transition-colors hover:bg-brand"
                style={{ height: `${Math.max(2, (point.pageviews / peak) * 100)}%` }}
                title={`${date}: ${nf.format(point.pageviews)} views, ${nf.format(point.sessions)} visits`}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}

/** Something this tab cannot show, and where to go about it. */
function Unavailable({ children }: { children: React.ReactNode }) {
  return <div className="max-w-2xl space-y-2 text-sm text-neutral-400">{children}</div>
}

async function Visitors({ days }: { days: number }) {
  if (!analyticsConfigured) {
    return (
      <Unavailable>
        <p>
          Not configured on this deploy. It needs <code className="text-neutral-300">UMAMI_API_KEY</code>{' '}
          and <code className="text-neutral-300">UMAMI_WEBSITE_ID</code> in the environment. See{' '}
          <code className="text-neutral-300">/opt/umami/README-deploy.md</code> on the server.
        </p>
      </Unavailable>
    )
  }

  let data: Overview
  try {
    data = await getOverview(days)
  } catch (error) {
    // Said plainly rather than thrown. Umami being down is an operational
    // detail of one tab; it should not take out the admin area, and the
    // person reading this is the one who can go and restart it.
    return (
      <Unavailable>
        <p>
          Could not reach Umami. It runs on this server under pm2 as{' '}
          <code className="text-neutral-300">umami</code>; check{' '}
          <code className="text-neutral-300">pm2 logs umami</code>.
        </p>
        <p className="font-mono text-xs text-neutral-500">
          {error instanceof Error ? error.message : String(error)}
        </p>
      </Unavailable>
    )
  }

  const { summary, previous } = data
  const rate = bounceRate(summary)
  const metricRows = (rows: Overview['countries']): BarRow[] =>
    rows.map(row => ({ key: row.label, label: row.label, value: row.value }))

  return (
    <div className="space-y-6">
      <SegmentedLinks
        label="Date range"
        options={RANGES.map(r => ({ value: String(r.days), label: r.label }))}
        active={String(days)}
        hrefFor={value => `/admin/traffic?days=${value}`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Visitors" value={summary.visitors}>
          <Delta now={summary.visitors} before={previous?.visitors} />
        </Stat>
        <Stat label="Pageviews" value={summary.pageviews}>
          <Delta now={summary.pageviews} before={previous?.pageviews} />
        </Stat>
        <Stat label="Bounce rate" value={rate === null ? 'No data' : `${rate}%`} />
        <Stat label="Average visit" value={duration(averageVisit(summary))} />
      </div>

      <Series series={data.series} />

      <div className="grid gap-3 md:grid-cols-2">
        <BarList title="Countries" rows={metricRows(data.countries)} share empty="No visits recorded yet" />
        <BarList title="Pages" rows={metricRows(data.pages)} share empty="No pageviews recorded yet" />
        <BarList title="Referrers" rows={metricRows(data.referrers)} share empty="Nothing has linked here in this window" />
        <BarList title="Browsers" rows={metricRows(data.browsers)} share empty="No visits recorded yet" />
      </div>

      <p className="text-xs text-neutral-500">
        Collected by Umami on this server through <code>/s.js</code>. Umami leaves bots out, so these counts run
        lower than the access log. The full dashboard, with sessions and funnels, is at <code>localhost:3001</code>{' '}
        over an SSH tunnel.
      </p>
    </div>
  )
}

/**
 * Ranked by distinct addresses, not requests. Both are shown, because the gap
 * says something: many views from few addresses is one person returning.
 */
function rankedRows(rows: Ranked[]): BarRow[] {
  return rows.map(row => ({
    key: row.key,
    label: row.label,
    sublabel: row.sublabel,
    href: row.href,
    value: row.visitors,
    secondary: row.views,
  }))
}

async function AccessLog() {
  const report = await readPopularity()

  if (!report) {
    return (
      <Unavailable>
        <p>No report has been generated yet. It is built from the nginx access log on the server:</p>
        <pre className="overflow-x-auto border border-neutral-800 bg-neutral-900 p-3 text-xs text-neutral-400">
          npx tsx scripts/build-popularity.ts
        </pre>
        <p className="text-xs text-neutral-500">
          It writes to <code>{popularityPath}</code> and runs nightly by cron.
        </p>
      </Unavailable>
    )
  }

  const window =
    report.from && report.to
      ? `${report.from.slice(0, 11).replace(/\//g, ' ')} to ${report.to.slice(0, 11).replace(/\//g, ' ')}`
      : 'an unknown range'

  // Photos are not ranked. Visitors open the grid and pick a few more or less
  // at random, so a ranking would report grid position and recency while
  // looking like a judgment about the pictures.
  return (
    <div className="space-y-6">
      <p className="text-neutral-400">
        {nf.format(report.totals.people)} people opened a photo, film, camera or profile, {window}. Read from{' '}
        {nf.format(report.totals.lines)} log lines.
      </p>

      <div className="grid gap-3 lg:grid-cols-2">
        <BarList title="Cameras" rows={rankedRows(report.cameras)} legend="visitors, views" numbered empty="No camera pages served yet" />
        <BarList title="Films" rows={rankedRows(report.films)} legend="visitors, views" numbered empty="No film pages served yet" />
        <BarList title="Profiles" rows={rankedRows(report.users)} legend="visitors, views" numbered empty="No profile pages served yet" />
      </div>

      <p className="text-xs text-neutral-500">
        Counted from <code>{report.source}</code>, successful page loads only, with crawlers and scanners left
        out. Ranked by distinct addresses rather than requests, so one person reloading does not outrank an
        audience. Generated {formatDateTime(report.generatedAt)}.
      </p>
    </div>
  )
}

export default async function TrafficPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; days?: string }>
}) {
  await requireAdminPage()
  const { view, days: raw } = await searchParams
  const log = view === 'log'
  const parsed = Number(raw)
  // Only the offered windows. A hand-edited ?days=100000 would otherwise ask
  // Umami to aggregate the whole table on every load of an admin page.
  const days = RANGES.some(r => r.days === parsed) ? parsed : 30

  return (
    <div>
      <PageHeader title="Traffic" />
      <UnderlineTabs
        label="Traffic source"
        tabs={[
          { href: '/admin/traffic', label: 'Visitors', current: !log },
          { href: '/admin/traffic?view=log', label: 'Access log', current: log },
        ]}
      />
      {log ? <AccessLog /> : <Visitors days={days} />}
    </div>
  )
}
