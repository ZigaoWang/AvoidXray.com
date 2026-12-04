/**
 * How a date reads on this site.
 *
 * There were nine different calls. Five passed no locale at all, which formats
 * in whatever the machine is set to, so the same comment was dated 9/3/2026
 * for one reader and 03/09/2026 for another, and neither can tell which is the
 * month. Those five also sat in client components, where the browser's locale
 * need not match the server's and the two renders can disagree outright.
 *
 * Of the four that did pass one, three said en-US and one said en-GB, so the
 * admin's feedback queue was dating things "3 September 2026" while the photo
 * page beside it said "Sep 3, 2026".
 *
 * One locale, fixed, and one shape per purpose.
 *
 * And one time zone, fixed: UTC. A locale alone still formats in the zone of
 * the machine doing it, so a notification sent late on Oct 31 in UTC read
 * "Oct 31" on /notifications, drawn on the server, and "Nov 1" in the bell,
 * drawn in a browser east of it. A date drawn on the server and again in the
 * browser has to name the same day, or the two disagree on screen and React
 * reports a hydration mismatch. So every shape here names the UTC day, on
 * every machine. A row written late in the evening can carry the next day's
 * date for a reader far from UTC; that is the price of the same date
 * everywhere, and it is never off by more than a day.
 */

const LOCALE = 'en-US'
const TIME_ZONE = 'UTC'

/**
 * The default: "3 Sep 2026" is ambiguous to nobody and stays short enough for
 * a byline. Used for comments, notifications and anything in a list.
 */
export function formatDate(value: Date | string | number): string {
  return toDate(value).toLocaleDateString(LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  })
}

/**
 * For a date that describes the photograph rather than the record: when the
 * photo was taken.
 *
 * A capture date is a calendar date stored as midnight UTC, not an instant,
 * so reading it in UTC is the only correct way, not only the consistent one:
 * in the reader's zone, a photo taken on the 1st showed as the 31st to anyone
 * far enough west. The same shape as formatDate, kept apart for that reason.
 */
export function formatCaptureDate(value: Date | string | number): string {
  return toDate(value).toLocaleDateString(LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  })
}

/** "September 2026", for a join date where the day is noise. */
export function formatMonth(value: Date | string | number): string {
  return toDate(value).toLocaleDateString(LOCALE, { year: 'numeric', month: 'long', timeZone: TIME_ZONE })
}

/** "Wednesday, September 3, 2026", for a heading naming one day. */
export function formatLongDate(value: Date | string | number): string {
  return toDate(value).toLocaleDateString(LOCALE, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: TIME_ZONE,
  })
}

/**
 * "Sep 3, 2026, 14:05 UTC", for the exact moment behind a date, as a hover
 * title. Named as UTC because it is UTC, and a time without its zone reads as
 * the reader's own.
 */
export function formatDateTime(value: Date | string | number): string {
  const time = toDate(value).toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
  })
  return `${formatDate(value)}, ${time} UTC`
}

/**
 * A plain day ("2026-09-03", the profile heatmap's key) is that calendar day,
 * not an instant. The spec already parses a bare date as midnight UTC, which
 * the UTC formatting above names correctly; it is matched here so that stays
 * true by intent. Never add a time without a zone ("2026-09-03T12:00:00"):
 * that parses in the machine's zone, so server and browser read it apart.
 */
const PLAIN_DAY = /^\d{4}-\d{2}-\d{2}$/

function toDate(value: Date | string | number): Date {
  if (value instanceof Date) return value
  if (typeof value === 'string' && PLAIN_DAY.test(value)) return new Date(`${value}T00:00:00Z`)
  return new Date(value)
}
