'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldInput } from '@/components/ui/Field'
import Button from '@/components/ui/Button'
import { textLinkClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import Alert from '@/components/ui/Alert'
import { apiErrorMessage } from '@/lib/apiError'
import AuthNotice from './AuthNotice'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

function ForgotPasswordFields() {
  // Carried over from the sign-in form, so the address is not typed twice.
  const searchParams = useSearchParams()
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')

  const send = async () => {
    setLoading(true)
    setError('')
    try {
      // A 2xx says nothing about whether the address has an account: the
      // endpoint answers the same either way. Anything else is a real refusal,
      // usually the rate limit, and is shown.
      const res = await fetch('/api/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      if (res.ok) setSent(true)
      else setError(await apiErrorMessage(res, 'Could not send the link. Try again shortly.'))
    } catch {
      setError(OFFLINE)
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) {
      setFieldError('Enter an email address, like name@example.com')
      document.getElementById('forgot-email')?.focus()
      return
    }
    send()
  }

  if (sent) {
    return (
      <AuthNotice
        title="Check your email"
        actions={
          <>
            {error && <Alert>{error}</Alert>}
            <Button onClick={send} disabled={loading} variant="outline" size="lg" fullWidth>
              {loading ? 'Sending…' : 'Send the link again'}
            </Button>
            <p className="text-sm text-neutral-500">
              Wrong address?{' '}
              <button type="button" onClick={() => { setSent(false); setError('') }} className={`${textLinkClass} ${touchLink}`}>
                Use a different one
              </button>
            </p>
          </>
        }
      >
        <p>
          If <span className="text-white">{email.trim()}</span> has an account, a link to set a new password is on its
          way. It works for an hour.
        </p>
      </AuthNotice>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <FieldLabel htmlFor="forgot-email" required>Email</FieldLabel>
        <FieldInput
          id="forgot-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          value={email}
          onChange={e => { setEmail(e.target.value); setFieldError('') }}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? 'forgot-email-error' : undefined}
        />
        {fieldError && <FieldError id="forgot-email-error">{fieldError}</FieldError>}
      </div>

      {error && <Alert className="mt-6">{error}</Alert>}

      <Button type="submit" size="lg" disabled={loading} fullWidth className="mt-6">
        {loading ? 'Sending…' : 'Send link'}
      </Button>
    </form>
  )
}

/** Suspense, because it reads the query string. */
export default function ForgotPasswordForm() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <ForgotPasswordFields />
    </Suspense>
  )
}

/** The link under the form, rendered into the shell's footer slot. */
export function ForgotPasswordFooter() {
  return (
    <p>
      Remembered it?{' '}
      <Link href="/login" className={`${textLinkClass} ${touchLink}`}>
        Sign in
      </Link>
    </p>
  )
}
