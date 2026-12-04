'use client'

import { useEffect } from 'react'
import Button, { ButtonLink } from '@/components/ui/Button'
import ClientHeader from '@/components/ClientHeader'
import PageMessage from '@/components/ui/PageMessage'
import TextLink from '@/components/ui/TextLink'
import PageShell from '@/components/PageShell'

/**
 * What a reader sees when a page throws.
 *
 * There was no error boundary at the route level, so an unhandled server error
 * fell through to Next's own page: an unstyled message on a white background,
 * with no way back into the site. This keeps people inside it and offers the
 * one thing that usually works — trying again.
 */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('[page error]', error)
  }, [error])

  return (
    // The site's header, as the 404 page has, so a failed page still leaves a
    // way to search or move on. The page it replaces drew its own.
    <PageShell header={<ClientHeader />}>
      <PageMessage
        title="This page could not load"
        actions={
          <>
            <Button onClick={retry}>Try again</Button>
            <ButtonLink href="/" variant="secondary">Go home</ButtonLink>
          </>
        }
      >
        <p>
          The problem is on our side. Try again, and if it keeps happening,{' '}
          <TextLink href="/feedback">tell us</TextLink>
          {/* Only errors from the server carry a digest, which ties this to a
              line in the server log. A failure in the browser has none. */}
          {error.digest ? ' with the error ID below.' : '.'}
        </p>
        {error.digest && <p className="mt-6 font-mono text-xs text-neutral-400">Error ID: {error.digest}</p>}
      </PageMessage>
    </PageShell>
  )
}
