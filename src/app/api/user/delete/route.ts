import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { enforceLimit } from '@/lib/rateLimit'
import { LIMITS } from '@/lib/rateLimitPolicy'
import { readJsonObject, invalidBody, asString } from '@/lib/requestBody'
import { deleteOwnAccount } from '@/lib/accountDeletion'
import { refreshPublicCards } from '@/lib/seo/profileCard'

/**
 * Deletes the signed-in account, for good. See src/lib/accountDeletion.ts for
 * what goes and what stays.
 *
 * Nothing is done to the session cookie here. With the row gone, the next
 * read of the session finds no account and refuses it (the jwt callback in
 * src/lib/auth.ts), on this device and every other; the client signs out
 * through next-auth so the browser drops the cookie too.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })

  const userId = (session.user as { id: string }).id

  // The password form's counter: this checks the same password, and it is the
  // only thing between a borrowed session and the end of the account.
  const limited = enforceLimit(
    'password-change', userId, LIMITS.passwordChange.perUser,
    'Too many attempts. Please try again later.'
  )
  if (limited) return limited

  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const password = asString(body.password)
  if (!password) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  let result
  try {
    result = await deleteOwnAccount(userId, password)
  } catch (error) {
    console.error('[Account delete] failed:', error)
    return NextResponse.json({ error: 'Could not delete your account. Please try again later.' }, { status: 500 })
  }
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, ...(result.field ? { field: result.field } : {}) },
      { status: result.status }
    )
  }

  // The account's public photos were in cached cards and in the home page's
  // pool, as after an admin photo delete. Its profile is revalidated here
  // because the helper looks usernames up, and this one is already gone.
  await refreshPublicCards([userId])
  try {
    revalidatePath(`/${result.username}`, 'layout')
  } catch (error) {
    console.error('[Account delete] could not revalidate the profile:', error)
  }

  return NextResponse.json({ success: true })
}
