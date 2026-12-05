import crypto from 'crypto'

/**
 * The token in an email-change confirmation link.
 *
 * There is no column to hold a pending address, so the link carries the
 * request itself, signed: which account, which new address, when it expires,
 * and a binding to the account as it was when the link was made. The binding
 * is an HMAC over the account's current email and session version, so the
 * link stops working the moment either changes: a confirmed change, a password
 * change or a password reset each kill every link issued before.
 *
 * The payload is signed, not encrypted. It holds nothing the recipient of the
 * link does not already know: the new address is their own, and the old one
 * only goes in as an HMAC.
 *
 * Pure, so scripts/test/emailChange.test.ts can run it without a database.
 * Nothing here throws on bad input; a token that cannot be read is null.
 */

/** How long a confirmation link works. */
export const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000

/** Longer than any token this module issues; anything bigger is not one. */
const MAX_TOKEN_LENGTH = 1024

const BASE64URL = /^[A-Za-z0-9_-]+$/

export interface EmailChangeAccount {
  id: string
  email: string
  sessionVersion: number
}

export interface EmailChangeRequest {
  userId: string
  newEmail: string
  /** Milliseconds since the epoch. */
  expiresAt: number
  binding: string
}

/** The site secret, or null when the server is not configured with one. */
export function emailChangeSecret(): string | null {
  return process.env.NEXTAUTH_SECRET || null
}

/**
 * A key for one purpose, derived from the site secret. The secret itself
 * signs session cookies, so it is never used directly here: a signature made
 * for one purpose must not be valid for another.
 */
function derivedKey(secret: string, purpose: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', secret, '', `avoidxray:email-change:${purpose}:v1`, 32))
}

function hmac(key: Buffer, value: string): Buffer {
  return crypto.createHmac('sha256', key).update(value).digest()
}

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/** The value that ties a link to the account as it is now. */
export function emailChangeBinding(secret: string, account: EmailChangeAccount): string {
  // JSON keeps the three parts apart, so no choice of email can make one
  // account's input read as another's.
  const input = JSON.stringify([account.id, account.email.toLowerCase(), account.sessionVersion])
  return hmac(derivedKey(secret, 'binding'), input).toString('base64url')
}

/** A signed token asking to move `account` to `newEmail`. */
export function signEmailChange(
  secret: string,
  account: EmailChangeAccount,
  newEmail: string,
  now: number = Date.now()
): string {
  const request: EmailChangeRequest = {
    userId: account.id,
    newEmail: newEmail.toLowerCase(),
    expiresAt: now + EMAIL_CHANGE_TTL_MS,
    binding: emailChangeBinding(secret, account),
  }
  const payload = Buffer.from(JSON.stringify(request)).toString('base64url')
  const signature = hmac(derivedKey(secret, 'token'), payload).toString('base64url')
  return `${payload}.${signature}`
}

/**
 * The request a token carries, or null when the token is malformed, was not
 * signed by this site, or has expired. It does not say the request may still
 * be applied: check `emailChangeStillBound` against the account as read from
 * the database.
 */
export function readEmailChange(secret: string, token: unknown, now: number = Date.now()): EmailChangeRequest | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, signature] = parts
  if (!BASE64URL.test(payload) || !BASE64URL.test(signature)) return null

  // The signature is checked before the payload is parsed, so nothing an
  // outsider wrote reaches JSON.parse.
  const expected = hmac(derivedKey(secret, 'token'), payload)
  if (!sameBytes(Buffer.from(signature, 'base64url'), expected)) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const { userId, newEmail, expiresAt, binding } = parsed as Record<string, unknown>
  if (typeof userId !== 'string' || !userId) return null
  if (typeof newEmail !== 'string' || !newEmail) return null
  if (typeof binding !== 'string' || !binding) return null
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null
  if (expiresAt <= now) return null

  return { userId, newEmail, expiresAt, binding }
}

/**
 * Whether the account is still as it was when the link was made: the same
 * email and the same session version.
 */
export function emailChangeStillBound(secret: string, request: EmailChangeRequest, account: EmailChangeAccount): boolean {
  if (request.userId !== account.id) return false
  return sameBytes(Buffer.from(request.binding), Buffer.from(emailChangeBinding(secret, account)))
}
