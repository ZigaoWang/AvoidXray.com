'use client'

import { BRAND_RED } from '@/lib/constants'

/**
 * The last resort: an error thrown by the root layout itself, where the normal
 * error page cannot render because its surrounding chrome is what failed. This
 * one has to supply its own <html> and <body>.
 */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      {/* Metadata exports do not apply here, so the tab showed the bare URL. */}
      <title>Something went wrong</title>
      <body style={{ background: '#0a0a0a', color: '#e5e5e5', fontFamily: 'system-ui, sans-serif', margin: 0 }}>
        <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem', textAlign: 'center' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', margin: '0 0 0.75rem' }}>Something went wrong</h1>
            {/* #858585, the site's neutral-500: Tailwind's default gray fails
                contrast on this background. */}
            <p style={{ color: '#858585', margin: '0 0 1.5rem' }}>Something went wrong on our side. Try again in a moment.</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'center' }}>
              <button
                onClick={retry}
                style={{
                  background: BRAND_RED, color: '#fff', border: 0, padding: '0 1.25rem', minHeight: 44,
                  textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Try again
              </button>
              {/* A plain link and a full load: the root layout failed, so the
                  client router is the last thing to trust here. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" style={{ color: '#fff', textDecoration: 'underline', textUnderlineOffset: 2, padding: '0.75rem 0' }}>
                Go home
              </a>
            </div>
            {error.digest && (
              <p style={{ marginTop: '2rem', fontSize: 11, color: '#a3a3a3', fontFamily: 'monospace' }}>
                Error ID: {error.digest}
              </p>
            )}
          </div>
        </div>
      </body>
    </html>
  )
}
