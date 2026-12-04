import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Header from '@/components/Header'
import PageHeader from '@/components/ui/PageHeader'
import ManagePhotos from './ManagePhotos'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import { loginHref } from '@/lib/loginHref'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Your photos',
  robots: { index: false, follow: false },
}

/**
 * The place to work on your own photos in bulk. It sits next to Your albums:
 * the two tabs are the whole of this area, and uploading and settings stay
 * where they already were.
 */
export default async function ManagePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect(loginHref('/manage'))

  return (
    <PageShell header={<Header />}>
      <PageMain>
        <PageHeader title="Your photos" />

        {/* No Upload link here: the header carries the Upload button on every page. */}
        <UnderlineTabs
          label="Your photos and albums"
          tabs={[
            { href: '/manage', label: 'Photos', current: true },
            { href: '/albums', label: 'Albums', current: false },
          ]}
        />

        <ManagePhotos />
      </PageMain>
    </PageShell>
  )
}
