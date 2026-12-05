import { NextRequest, NextResponse, after } from 'next/server'
import { getServerSession } from 'next-auth'
import bcrypt from 'bcryptjs'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { enforceLimit } from '@/lib/rateLimit'
import { LIMITS } from '@/lib/rateLimitPolicy'
import { readJsonObject, invalidBody, asString } from '@/lib/requestBody'
import { emailChangeSecret, signEmailChange } from '@/lib/emailChange'
import { sendAccountExistsEmail, sendEmailChangeConfirmEmail, sendEmailChangeRequestedEmail } from '@/lib/email'

/**
 * Asks to change the signed-in account's email address.
 *
 * Nothing is changed here. A confirmation link goes to the new address and a
 * notice to the current one, and the address moves when the button on the
 * page the link opens is pressed (POST /api/user/email/confirm). There is no
 * column for a pending address: the link carries the request, signed (see
 * src/lib/emailChange.ts).
 *
 * The current password is required, as for a password change and for the same
 * reason: a borrowed session must not be enough to take the account over.
 *
 * Once the password has matched, the answer is the same whether or not the
 * new address already has an account, and the lookup that tells them apart
 * runs after the response, so neither the body nor the timing says which
 * addresses are registered. A taken address gets the mail sign-up sends it.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })

  const userId = (session.user as { id: string }).id

  // The same counter as the password form: both check the current password,
  // and two counters would double the guesses a borrowed session gets.
  const guesses = enforceLimit(
    'password-change', userId, LIMITS.passwordChange.perUser,
    'Too many attempts. Please try again later.'
  )
  if (guesses) return guesses

  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const currentPassword = asString(body.currentPassword)
  const email = asString(body.email)?.trim().toLowerCase()
  if (!currentPassword || !email) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  }
  // The same rule as sign-up, for the same reason: an "email" without an @
  // could be somebody's username.
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address', field: 'email' }, { status: 400 })
  }

  const secret = emailChangeSecret()
  if (!secret) {
    console.error('[Email change] NEXTAUTH_SECRET is not set')
    return NextResponse.json({ error: 'Could not start the change. Please try again later.' }, { status: 500 })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, passwordHash: true, sessionVersion: true },
  })
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const valid = await bcrypt.compare(currentPassword, user.passwordHash)
  if (!valid) {
    return NextResponse.json({ error: 'That is not your current password', field: 'currentPassword' }, { status: 400 })
  }

  if (email === user.email.toLowerCase()) {
    return NextResponse.json({ error: 'That is already your email address', field: 'email' }, { status: 400 })
  }

  // Counted only once the password has matched, so wrong guesses cannot use
  // up the allowance of an address that belongs to someone else.
  const byUser = enforceLimit(
    'email-change', userId, LIMITS.emailChange.perUser,
    'Too many email change requests. Please try again later.'
  )
  if (byUser) return byUser
  const byEmail = enforceLimit(
    'email-change-email', email, LIMITS.emailChange.perEmail,
    'Too many email change requests. Please try again later.'
  )
  if (byEmail) return byEmail

  const account = { id: user.id, email: user.email, sessionVersion: user.sessionVersion }
  after(async () => {
    try {
      if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        const sent = await sendAccountExistsEmail(email)
        if (!sent.success) console.error('[Email change] Failed to send account-exists email:', sent.error)
        return
      }
      const confirmation = await sendEmailChangeConfirmEmail(email, signEmailChange(secret, account, email))
      if (!confirmation.success) {
        console.error('[Email change] Failed to send confirmation email:', confirmation.error)
        return
      }
      const notice = await sendEmailChangeRequestedEmail(account.email)
      if (!notice.success) console.error('[Email change] Failed to send notice email:', notice.error)
    } catch (error) {
      console.error('[Email change] Could not send the confirmation:', error)
    }
  })

  return NextResponse.json({ success: true })
}
