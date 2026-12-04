'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  FEEDBACK_KINDS,
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_MESSAGE_MIN,
  feedbackKindPlaceholder,
} from '@/lib/feedback'
import { apiErrorMessage } from '@/lib/apiError'
import Button, { ButtonLink } from './ui/Button'
import { FieldError, FieldHint, FieldInput, FieldTextarea } from './ui/Field'
import FieldLabel, { FieldCaption } from './ui/FieldLabel'
import Alert from '@/components/ui/Alert'
import SegmentedButtons from './ui/SegmentedButtons'
import { eyebrowClass } from './ui/PageHeader'

/**
 * The feedback form: four chips, a box, an optional address.
 *
 * An earlier version explained every choice and field in prose, which made a
 * two-field form look like paperwork. Anything that still needs saying is one
 * line, and the rest is left to the labels.
 */
export default function FeedbackForm() {
  const { data: session, status: sessionStatus } = useSession()
  const [kind, setKind] = useState<string>('BUG')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  /** Honeypot. Never shown to a person; see the input at the end of the form. */
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reference, setReference] = useState<string | null>(null)
  const [page, setPage] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ message?: string; email?: string }>({})
  const kindLabelId = useId()
  const sentHeading = useRef<HTMLHeadingElement>(null)

  const signedIn = sessionStatus === 'authenticated'
  const accountEmail = (session?.user as { email?: string } | undefined)?.email ?? null

  // The Send button is gone once this appears, so focus would fall to the
  // page. It moves to the heading, which also has it read out.
  useEffect(() => { if (reference) sentHeading.current?.focus() }, [reference])

  // Read after mount: document.referrer does not exist on the server, and
  // reading it during render would disagree with the HTML that was sent.
  useEffect(() => {
    const referrer = document.referrer
    setPage(referrer.startsWith(window.location.origin) ? new URL(referrer).pathname : null)
  }, [])

  const trimmed = message.trim()
  const needed = FEEDBACK_MESSAGE_MIN - trimmed.length

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    // Checked on press and said under the field, rather than a Send button
    // that stays disabled. A signed-out sender must leave an address, since
    // there is otherwise no way to answer them.
    const found = {
      message: needed > 0 ? `Write at least ${FEEDBACK_MESSAGE_MIN} characters.` : undefined,
      email: !signedIn && !/^[^\s@]+@[^\s@]+$/.test(email.trim()) ? 'Enter an email address, like name@example.com' : undefined,
    }
    setFieldErrors(found)
    if (found.message || found.email) {
      document.getElementById(found.message ? 'feedback-message' : 'feedback-email')?.focus()
      return
    }
    setBusy(true)
    setError(null)

    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          message: trimmed,
          email: email.trim() || null,
          pageUrl: page,
          website,
        }),
      })
      if (!res.ok) {
        setError(await apiErrorMessage(res, 'Could not send that. Please try again.'))
        return
      }
      setReference((await res.json()).reference)
    } catch {
      setError('Could not reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (reference) {
    const willEmail = signedIn ? accountEmail : email.trim()
    return (
      <div role="status" className="border border-neutral-800 bg-neutral-900/50 p-6">
        <h2 ref={sentHeading} tabIndex={-1} className="text-white text-xl font-bold mb-4 outline-none">Sent</h2>

        <p className={`${eyebrowClass} mb-1`}>Reference</p>
        <p className="text-white text-2xl font-bold font-mono tracking-tight mb-4">{reference}</p>

        <p className="text-neutral-400 text-sm leading-relaxed mb-6">
          We&apos;ll email {willEmail} when the status changes.
        </p>

        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/feedback/${reference}`} variant="primary" size="md">
            View status
          </ButtonLink>
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              setReference(null)
              setMessage('')
              setKind('BUG')
            }}
          >
            Send another
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div>
        <FieldCaption id={kindLabelId}>What kind of message is this?</FieldCaption>
        <SegmentedButtons
          labelledBy={kindLabelId}
          options={FEEDBACK_KINDS}
          active={kind}
          onChange={setKind}
          size="md"
        />
      </div>

      <div>
        {/* The kind's own question is the label, so it stays in view while
            typing instead of vanishing as a placeholder did. */}
        <FieldLabel htmlFor="feedback-message" required>{feedbackKindPlaceholder(kind)}</FieldLabel>
        <FieldTextarea
          id="feedback-message"
          value={message}
          onChange={(e) => { setMessage(e.target.value); setFieldErrors(f => ({ ...f, message: undefined })) }}
          rows={6}
          maxLength={FEEDBACK_MESSAGE_MAX}
          counter
          aria-invalid={fieldErrors.message ? true : undefined}
          aria-describedby={fieldErrors.message ? 'feedback-message-error' : 'feedback-message-hint'}
        />
        {fieldErrors.message
          ? <FieldError id="feedback-message-error">{fieldErrors.message}</FieldError>
          : <FieldHint id="feedback-message-hint">At least {FEEDBACK_MESSAGE_MIN} characters.</FieldHint>}
      </div>

      <div>
        {/* Signed in, there is no box to fill in — the account's address is
            where replies go — so this is a statement, not a label. A label here
            named an input that only exists in the other branch. */}
        {signedIn ? (
          <FieldCaption>Replies go to {accountEmail}</FieldCaption>
        ) : (
          <>
            <FieldLabel htmlFor="feedback-email" required hint="(so we can reply)">
              Email
            </FieldLabel>
            <FieldInput
              id="feedback-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={254}
              value={email}
              onChange={(e) => { setEmail(e.target.value); setFieldErrors(f => ({ ...f, email: undefined })) }}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? 'feedback-email-error' : undefined}
            />
            {fieldErrors.email && <FieldError id="feedback-email-error">{fieldErrors.email}</FieldError>}
          </>
        )}
      </div>

      {/* Off-screen and hidden from assistive technology: a person never
          encounters this, a form-filling bot completes it, and the server
          answers those with a plausible success rather than an error. */}
      <div aria-hidden className="absolute left-[-9999px] w-px h-px overflow-hidden">
        <label htmlFor="website-url">Leave this field empty</label>
        <input
          id="website-url"
          name="website-url"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      {error && (
        <Alert>{error}</Alert>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
        <Button type="submit" variant="primary" size="md" disabled={busy} fullWidth="phone">
          {busy ? 'Sending…' : 'Send'}
        </Button>
        {/* One line rather than a panel. The request does carry the page and
            the browser string, so it has to be stated, but it is a footnote. */}
        <p className="text-xs text-neutral-500">Your browser and current page are included.</p>
      </div>
    </form>
  )
}
