/**
 * The shape of one admin action log row, built without touching the database
 * so the rules about what may be stored can be tested on their own.
 *
 * recordAdminAction in ./adminLog writes what this returns.
 */

/** Who did it: the id for the relation, the username for reading the row later. */
export interface AdminActor {
  id: string
  username: string
}

export interface AdminActionInput {
  /** A short verb: 'update', 'delete', 'approve', 'run'. */
  action: string
  /** What it acted on: an admin section name, or 'maintenance', 'moderation'. */
  resource: string
  targetIds?: readonly string[]
  /**
   * How many things the action touched, when that is not the number of ids:
   * a maintenance run that names none. Defaults to the number of ids given.
   */
  count?: number
  /**
   * For an update, `changes` maps each field changed to its new value. Other
   * actions put their own facts here (a status, a number removed).
   */
  detail?: Record<string, unknown> | null
}

export type DetailValue = string | number | boolean | null | DetailValue[] | { [key: string]: DetailValue }

export interface AdminActionRow {
  adminId: string
  adminUsername: string
  action: string
  resource: string
  targetIds: string[]
  count: number
  detail: { [key: string]: DetailValue } | null
}

/**
 * Ids kept on a row. A bulk action can name a few hundred; the first fifty
 * are enough to find the records and keep the row small. `count` keeps the
 * true number.
 */
export const MAX_STORED_TARGET_IDS = 50

/** A long text value (a bio, a description) is cut to this many characters. */
export const MAX_DETAIL_STRING = 300

/** Items kept from any one array in the detail. */
const MAX_DETAIL_ARRAY = 50

/** Nesting followed before a value is dropped, so a cyclic object cannot hang the write. */
const MAX_DETAIL_DEPTH = 4

/**
 * Keys never stored, whatever the caller passes. The log is readable by every
 * admin and kept indefinitely, so secrets and email addresses stay out of it.
 * `emailVerified` is a yes or no, not an address, and is kept.
 */
function isForbiddenKey(key: string): boolean {
  if (/password|hash|token|secret/i.test(key)) return true
  return /email(s|address)?$/i.test(key)
}

/** Any string that contains something shaped like an email address. */
const EMAIL_IN_TEXT = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/**
 * A JSON-safe copy of one value, or undefined when it must not be stored.
 * A string carrying an email address is dropped rather than masked, since a
 * masked address still says that one was there.
 */
function cleanValue(value: unknown, depth: number): DetailValue | undefined {
  if (value === null) return null
  if (typeof value === 'string') return EMAIL_IN_TEXT.test(value) ? undefined : truncate(value, MAX_DETAIL_STRING)
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (depth >= MAX_DETAIL_DEPTH) return undefined
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_DETAIL_ARRAY)
      .map(item => cleanValue(item, depth + 1))
      .filter((item): item is DetailValue => item !== undefined)
  }
  if (typeof value === 'object') return cleanObject(value as Record<string, unknown>, depth + 1)
  return undefined
}

function cleanObject(value: Record<string, unknown>, depth: number): { [key: string]: DetailValue } {
  const out: { [key: string]: DetailValue } = {}
  for (const [key, item] of Object.entries(value)) {
    if (isForbiddenKey(key)) continue
    const cleaned = cleanValue(item, depth)
    if (cleaned !== undefined) out[key] = cleaned
  }
  return out
}

/** The detail as stored: forbidden fields gone, long values cut, null when nothing is left. */
export function cleanDetail(detail: Record<string, unknown> | null | undefined): { [key: string]: DetailValue } | null {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null
  const cleaned = cleanObject(detail, 0)
  return Object.keys(cleaned).length > 0 ? cleaned : null
}

/** The row to insert for an action that has already succeeded. */
export function buildAdminActionRow(admin: AdminActor, input: AdminActionInput): AdminActionRow {
  const ids = (input.targetIds ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0)
  const count = input.count !== undefined && Number.isFinite(input.count) ? Math.max(0, Math.trunc(input.count)) : ids.length
  return {
    adminId: admin.id,
    adminUsername: admin.username,
    action: input.action,
    resource: input.resource,
    targetIds: ids.slice(0, MAX_STORED_TARGET_IDS),
    count,
    detail: cleanDetail(input.detail),
  }
}

/**
 * The verb for an edit from the admin tables. A report whose only change is
 * its status was resolved, dismissed or reopened, and the log says so.
 */
export function updateVerb(resource: string, changes: Record<string, unknown>): string {
  const keys = Object.keys(changes)
  if (resource === 'reports' && keys.length === 1 && keys[0] === 'status') {
    if (changes.status === 'RESOLVED') return 'resolve'
    if (changes.status === 'DISMISSED') return 'dismiss'
    if (changes.status === 'OPEN') return 'reopen'
  }
  return 'update'
}

function inline(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'empty'
  if (Array.isArray(value)) return value.length ? value.map(inline).join(', ') : 'empty'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Longest a single value runs in the one-line summary before it is cut. */
const SUMMARY_VALUE_MAX = 40

/**
 * One line for the activity table: "status: RESOLVED, updated: 3". The
 * fields under `changes` read without a prefix, since they are what the
 * reader is looking for; anything else is named by its key.
 */
export function summarizeDetail(detail: unknown): string {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return ''
  const parts: string[] = []
  const add = (key: string, value: unknown) => parts.push(`${key}: ${truncate(inline(value), SUMMARY_VALUE_MAX)}`)
  for (const [key, value] of Object.entries(detail as Record<string, unknown>)) {
    if (key === 'changes' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [field, next] of Object.entries(value as Record<string, unknown>)) add(field, next)
    } else {
      add(key, value)
    }
  }
  return parts.join(', ')
}
