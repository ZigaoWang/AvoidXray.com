'use client'

import { useEffect } from 'react'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import PageHeader from '@/components/ui/PageHeader'

/**
 * A failed admin page, inside the admin frame so the sections and the find box
 * are still there. It used to fall through to the site's error page, which
 * dropped the navigation along with the page.
 */
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('[admin error]', error)
  }, [error])

  return (
    <div>
      <PageHeader title="This page could not load" />
      <Alert className="mb-4">
        {/* The server's message is withheld in production; the digest ties
            this to the line in the server log. */}
        {error.digest ? <>Error ID <span className="font-mono">{error.digest}</span>. Check the server log.</> : error.message}
      </Alert>
      <Button onClick={retry}>Try again</Button>
    </div>
  )
}
