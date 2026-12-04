import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import Button from '@/components/ui/Button'
import { FieldError, FieldHint, FieldInput } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import { normalizeFeedbackReference } from '@/lib/feedback'
import { textLinkClass } from '@/components/ui/TextLink'
import PageHeader from '@/components/ui/PageHeader'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

export const metadata: Metadata = {
  title: 'Find your message',
  robots: { index: false, follow: false },
}

/**
 * Finds a report from its reference.
 *
 * For the person who lost the link but still has the code — off a screenshot,
 * or copied onto paper. A server action rather than a fetch so it works with
 * JavaScript unavailable, which is the state some people reporting a broken
 * page are actually in.
 *
 * Note this is a static segment sitting beside `[reference]`. Next resolves
 * static segments first, and "lookup" can never be a valid reference anyway —
 * normalizeFeedbackReference requires ten characters after the prefix.
 */
export default async function ReportLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ref?: string }>
}) {
  const { error, ref } = await searchParams

  async function find(formData: FormData) {
    'use server'
    const raw = String(formData.get('reference') ?? '')
    const normalized = normalizeFeedbackReference(raw)
    // Deliberately not checked against the database here. Answering "that
    // reference does not exist" would turn this box into an oracle for
    // guessing them; an unknown-but-well-formed code lands on the same 404
    // page as a malformed one.
    // What was typed rides along, so a single wrong character can be fixed
    // rather than the whole code typed again.
    if (!normalized) redirect(`/feedback/lookup?error=1&ref=${encodeURIComponent(raw.slice(0, 64))}`)
    redirect(`/feedback/${normalized}`)
  }

  return (
    <PageShell header={<Header />}>

      {/* The feedback flow keeps one width from the form to the thread. */}
      <PageMain width="form">
        <PageHeader title="Find your message" description="Enter the reference you were given." />

        <form action={find} className="space-y-4">
          <div>
            <FieldLabel htmlFor="reference" required>Reference</FieldLabel>
            <FieldInput
              id="reference"
              name="reference"
              required
              // Focus only to fix a reference that was refused. On a fresh
              // page the focused field's brand-red ring is the only thing on
              // screen and reads as an error before anything was typed.
              autoFocus={Boolean(error)}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={64}
              defaultValue={ref}
              className="font-mono"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'reference-error' : 'reference-hint'}
            />
            {/* The example is a hint, not a placeholder: a placeholder shaped
                like a real code read as already filled in. */}
            {error
              ? <FieldError id="reference-error">That does not look like a reference. Check for a missing character.</FieldError>
              : <FieldHint id="reference-hint">It looks like <span className="font-mono">AX-7QK4M2XTB9</span>.</FieldHint>}
          </div>
          <Button type="submit" variant="primary" size="lg" fullWidth>
            Find it
          </Button>
        </form>

        <p className="mt-8 text-sm text-neutral-500">
          Don&apos;t have it?{' '}
          <Link
            href="/feedback"
            className={textLinkClass}
          >
            Send a new message
          </Link>
          .
        </p>
      </PageMain>

    </PageShell>
  )
}
