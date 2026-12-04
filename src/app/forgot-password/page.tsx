import type { Metadata } from 'next'
import AuthShell from '@/components/auth/AuthShell'
import ForgotPasswordForm, { ForgotPasswordFooter } from '@/components/auth/ForgotPasswordForm'
import { getAuthShowcase } from '@/lib/authShowcase'

export const metadata: Metadata = {
  title: 'Forgot your password?',
  robots: { index: false, follow: true },
}

export const dynamic = 'force-dynamic'

export default async function ForgotPasswordPage() {
  const showcase = await getAuthShowcase()

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="We will email you a link to set a new one."
      showcase={showcase}
      footer={<ForgotPasswordFooter />}
    >
      <ForgotPasswordForm />
    </AuthShell>
  )
}
