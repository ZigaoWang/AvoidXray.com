import type { Metadata } from 'next'
import AuthShell from '@/components/auth/AuthShell'
import { getAuthShowcase } from '@/lib/authShowcase'
import { emailChangeSecret, readEmailChange } from '@/lib/emailChange'
import ConfirmEmailForm from './ConfirmEmailForm'

export const metadata: Metadata = {
  title: 'Confirm your new email',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/**
 * The page an email-change link opens.
 *
 * Opening it changes nothing, as on /verify and for the same reason: mail
 * scanners open every link in a message. Here the token's signature and
 * expiry are checked, which needs no database, so the page can show the
 * address it would switch to. The change happens when the button is pressed
 * (POST /api/user/email/confirm), which checks everything again.
 */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams
  const showcase = await getAuthShowcase()
  const secret = emailChangeSecret()
  const request = secret && typeof token === 'string' ? readEmailChange(secret, token) : null

  return (
    <AuthShell title="Confirm your new email" showcase={showcase}>
      <ConfirmEmailForm token={request && typeof token === 'string' ? token : null} newEmail={request?.newEmail ?? null} />
    </AuthShell>
  )
}
