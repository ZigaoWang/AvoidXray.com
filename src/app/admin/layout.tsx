import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Header from '@/components/Header'
import AdminNav from './AdminNav'
import FindBox from './FindBox'
import { isAdminSession } from '@/lib/admin/auth'
import PageShell from '@/components/PageShell'
import { pageColumnClass, pagePaddingClass } from '@/components/PageMain'

export const dynamic = 'force-dynamic'

/**
 * Never indexed. robots.txt refuses the crawl, but a URL that is merely
 * disallowed can still be listed from a link somewhere else.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

/**
 * One gate and one frame for every admin page.
 *
 * The permission check lived in each page separately, which meant a new page
 * was unprotected until someone remembered to add it. A layout cannot be
 * bypassed by adding a route beneath it.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdminSession())) redirect('/')

  return (
    <PageShell header={<Header />}>
      <div className={`flex-1 ${pageColumnClass()} ${pagePaddingClass}`}>
        {/* On every admin page, so an id is one paste from its record. */}
        {/* Lined up with the content column: the nav's w-52 plus the gap-8. */}
        <div className="mb-6 lg:ml-60 lg:max-w-md">
          <FindBox />
        </div>
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
          <AdminNav />
          <main id="main-content" tabIndex={-1} className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </PageShell>
  )
}
