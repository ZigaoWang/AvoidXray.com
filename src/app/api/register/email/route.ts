import { NextRequest, NextResponse, after } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit'
import { LIMITS, limitKey } from '@/lib/rateLimitPolicy'
import { sendAccountExistsEmail, sendVerificationEmail } from '@/lib/email'
import { readJsonObject, invalidBody, asString } from '@/lib/requestBody'
import { isUniqueViolation } from '@/lib/prismaErrors'
import { newToken } from '@/lib/tokens'

/**
 * Moves an unconfirmed account to a different address and sends the link
 * there.
 *
 * For someone who mistyped their address at sign-up: sign-in refuses an
 * unconfirmed account and the username is taken, so without this they were
 * locked out until staff changed it by hand.
 *
 * The caller proves the account is theirs with its password, which both
 * screens that offer this still hold: the sign-up form just sent it, and
 * sign-in only says an address is unconfirmed after the password matched.
 *
 * Answers the same for every request that passes validation and the limits,
 * as resend-verification does: the lookup, the password check and the mail
 * all run after the response. Whether the account exists, whether the
 * password was right, whether it is already confirmed and whether the new
 * address is taken are never told apart. A taken address gets the same mail
 * sign-up sends it, so its owner learns someone tried.
 */
export async function POST(req: NextRequest) {
  const body = await readJsonObject(req)
  if (!body) return invalidBody()
  const identifier = asString(body.identifier)?.trim().toLowerCase()
  const password = asString(body.password)
  const email = asString(body.email)?.trim().toLowerCase()
  if (!identifier || !password || !email) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  }
  // The same rule as sign-up, for the same reason: an "email" without an @
  // could be somebody's username.
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address', field: 'email' }, { status: 400 })
  }

  const ip = clientIp(req.headers)
  // A change is a resend to a new address, so it spends the resend allowance:
  // per caller, and per address that receives mail.
  const byIp = rateLimit(limitKey('resend-ip', ip), LIMITS.resendVerification.perIp.limit, LIMITS.resendVerification.perIp.windowMs)
  if (!byIp.ok) return tooManyRequests(byIp, 'Too many requests. Please try again later.')
  const byEmail = rateLimit(limitKey('resend-email', email), LIMITS.resendVerification.perEmail.limit, LIMITS.resendVerification.perEmail.windowMs)
  if (!byEmail.ok) return tooManyRequests(byEmail, 'Too many requests. Please try again later.')
  // It checks a password, so it shares sign-in's per-account guess budget
  // rather than adding a second one.
  const byAccount = rateLimit(
    limitKey('login-id', `${identifier}|${ip}`), LIMITS.login.perAccountPerIp.limit, LIMITS.login.perAccountPerIp.windowMs
  )
  if (!byAccount.ok) return tooManyRequests(byAccount, 'Too many requests. Please try again later.')

  after(async () => {
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
      omit: { passwordHash: false, email: false },
    })
    if (!user || user.emailVerified) return
    if (!(await bcrypt.compare(password, user.passwordHash))) return

    if (email !== user.email && (await prisma.user.findUnique({ where: { email }, select: { id: true } }))) {
      const sent = await sendAccountExistsEmail(email)
      if (!sent.success) console.error('[Change Email] Failed to send account-exists email:', sent.error)
      return
    }

    const { token, hash } = newToken()
    try {
      // Conditioned on still being unconfirmed, so a link opened meanwhile
      // cannot be undone by a change that was already in flight.
      const { count } = await prisma.user.updateMany({
        where: { id: user.id, emailVerified: false },
        data: { email, verificationToken: hash, verificationTokenExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000) },
      })
      if (count === 0) return
    } catch (error) {
      // Taken between the lookup and the write.
      if (!isUniqueViolation(error)) throw error
      const sent = await sendAccountExistsEmail(email)
      if (!sent.success) console.error('[Change Email] Failed to send account-exists email:', sent.error)
      return
    }
    const sent = await sendVerificationEmail(email, token)
    if (!sent.success) console.error('[Change Email] Failed to send verification email:', sent.error)
  })

  return NextResponse.json({ success: true })
}
