import type { DatePrecision } from '@prisma/client'

/**
 * A roll's dates. Each is "YYYY-MM" for a month or "YYYY-MM-DD" for a day, as
 * the owner gave it; a month is stored as its 1st with the precision saying so.
 */

/** "2026-03" or "2026-03-14", as a date and how much of it was given. */
export function parseRollDate(value: string): { date: Date; precision: DatePrecision } | null {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value)
  if (!match) return null
  const [, y, m, d] = match
  const year = Number(y)
  const month = Number(m)
  const day = d ? Number(d) : 1
  const date = new Date(Date.UTC(year, month - 1, day))
  if (year < 1826 || month < 1 || month > 12 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null
  return { date, precision: d ? 'DAY' : 'MONTH' }
}

/** A stored date back in the form it was given. */
export function formatRollDate(date: Date | null, precision: DatePrecision | null): string | null {
  if (!date) return null
  const iso = date.toISOString().slice(0, 10)
  return precision === 'MONTH' ? iso.slice(0, 7) : iso
}
