import Link from 'next/link'
import { focusRingInset } from '@/components/ui/focus'

const nf = new Intl.NumberFormat('en-US')

export interface BarRow {
  key: string
  label: string
  sublabel?: string | null
  /** Where the row leads, when there is a page for it. */
  href?: string
  /** The figure the bar is drawn from. */
  value: number
  /** A second figure beside the first, such as views next to visitors. */
  secondary?: number
}

/**
 * A ranked list drawn as proportional bars, in a panel with a title.
 *
 * Widths are relative to the largest row rather than to the total: the top row
 * always fills the panel, which makes the shape of the distribution readable
 * even when one entry holds most of it. With `share`, each row also states its
 * percentage of the total, so the absolute share is said rather than implied.
 *
 * Both traffic views drew their own copy of this.
 */
export default function BarList({
  title,
  rows,
  empty,
  legend,
  share = false,
  numbered = false,
}: {
  title: string
  rows: BarRow[]
  empty: string
  /** What the figures on the right are, when there are two. */
  legend?: string
  share?: boolean
  numbered?: boolean
}) {
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const top = rows[0]?.value || 1
  const List = numbered ? 'ol' : 'ul'

  return (
    <section className="border border-neutral-800 bg-neutral-900">
      <h2 className="flex justify-between gap-3 border-b border-neutral-800 px-4 py-2.5 text-sm font-medium text-white">
        <span>{title}</span>
        {legend && <span className="text-xs font-normal text-neutral-500">{legend}</span>}
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-neutral-500">{empty}</p>
      ) : (
        <List className="divide-y divide-neutral-800/70">
          {rows.map((row, i) => {
            const body = (
              <>
                {numbered && <span className="w-5 shrink-0 text-xs tabular-nums text-neutral-500">{i + 1}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-neutral-200">{row.label}</span>
                  {row.sublabel && <span className="block truncate text-xs text-neutral-500">{row.sublabel}</span>}
                </span>
                <span className="shrink-0 text-sm tabular-nums text-neutral-400">
                  {nf.format(row.value)}
                  {row.secondary !== undefined && <span className="ml-2 text-neutral-500">{nf.format(row.secondary)}</span>}
                  {share && total > 0 && (
                    <span className="ml-2 text-neutral-500">{Math.round((row.value / total) * 100)}%</span>
                  )}
                </span>
              </>
            )
            const line = 'relative flex min-h-11 items-center gap-3 px-4 py-2'
            return (
              <li key={row.key} className="relative">
                <div
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-neutral-800/60"
                  style={{ width: `${Math.max(2, (row.value / top) * 100)}%` }}
                />
                {row.href ? (
                  <Link href={row.href} className={`${line} transition-colors hover:bg-neutral-800/60 ${focusRingInset}`}>
                    {body}
                  </Link>
                ) : (
                  <div className={line}>{body}</div>
                )}
              </li>
            )
          })}
        </List>
      )}
    </section>
  )
}
