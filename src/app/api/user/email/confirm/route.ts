import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit'
import { LIMITS, limitKey } from '@/lib/rateLimitPolicy'
import { readJsonObject, invalidBody } from '@/lib/requestBody'
import { isUniqueViolation } from '@/lib/prismaErrors'
import { emailChangeSecret, emailChangeStillBound, readEmailChange } from '@/lib/emailChange'

const DEAD_LINK = 'This link has expired or was already used. Your email has not changed.'

/**
 * Applies an email change, from the Confirm button on /confirm-email.
 *
 * No session is needed: the link is the proof, and it is usually opened in
 * whatever browser the mail client hands it to. The change happens on this
 * POST and never on opening the link, because mail scanners open every link.
 *
 * The token is checked, then the account is read again and the token's
 * binding compared with it, and the write itself is conditioned on the email
 * and session version the binding was checked against. So a link works once:
 * the write bumps the version, which is also what signs every session out.
 * Reset and verification tokens are cleared, since they were sent to the old
 * address.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers)
  const byIp = rateLimit(limitKey('email-confirm-ip', ip), LIMITS.emailChangeConfirm.perIp.limit, LIMITS.emailChangeConfirm.perIp.windowMs)
  if (!byIp.ok) return tooManyRequests(byIp, 'Too many requests. Please try again later.')

  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const secret = emailChangeSecret()
  if (!secret) {
    console.error('[Email change] NEXTAUTH_SECRET is not set')
    return NextResponse.json({ error: 'Could not change your email. Please try again later.' }, { status: 500 })
  }

  const request = readEmailChange(secret, body.token)
  if (!request) return NextResponse.json({ error: DEAD_LINK }, { status: 410 })

  const user = await prisma.user.findUnique({
    where: { id: request.userId },
    select: { id: true, email: true, sessionVersion: true },
  })
  if (!user || !emailChangeStillBound(secret, request, user)) {
    return NextResponse.json({ error: DEAD_LINK }, { status: 410 })
  }

  try {
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, email: user.email, sessionVersion: user.sessionVersion },
      data: {
        email: request.newEmail,
        // Opening the link from the new inbox is the proof a verification
        // link would have asked for.
        emailVerified: true,
        verificationToken: null,
        verificationTokenExpiry: null,
        resetToken: null,
        resetTokenExpiry: null,
        sessionVersion: { increment: 1 },
      },
    })
    // Changed between the read and the write: a double press, or a password
    // change that landed first.
    if (count === 0) return NextResponse.json({ error: DEAD_LINK }, { status: 410 })
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    // The holder of the link owns this inbox, so saying the address is taken
    // tells them nothing they could not learn by reading their mail.
    return NextResponse.json(
      { error: 'That email address now belongs to another account. Your email has not changed.' },
      { status: 409 }
    )
  }

  return NextResponse.json({ success: true })
}
