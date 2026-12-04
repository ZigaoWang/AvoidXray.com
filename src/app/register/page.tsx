import type { Metadata } from 'next'
import AuthShell from '@/components/auth/AuthShell'
import RegisterForm, { RegisterFooter } from '@/components/auth/RegisterForm'
import { getAuthShowcase } from '@/lib/authShowcase'

export const metadata: Metadata = {
  title: 'Create account',
  description:
    'Create an AvoidXray account to share your film photos, tag the film and camera you shot on, and see how every roll renders.',
  robots: { index: false, follow: true },
}

export const dynamic = 'force-dynamic'

export default async function RegisterPage() {
  const showcase = await getAuthShowcase()

  return (
    <AuthShell
      title="Create account"
      subtitle="Share what you shot, tag the film and the camera, and show people how a roll renders."
      showcase={showcase}
      footer={<RegisterFooter />}
    >
      <RegisterForm />
    </AuthShell>
  )
}
