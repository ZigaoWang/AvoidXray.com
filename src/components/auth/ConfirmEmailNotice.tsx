'use client'

import { useId, useState } from 'react'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldInput } from '@/components/ui/Field'
import { textLinkClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import { apiErrorMessage } from '@/lib/apiError'
import AuthNotice from './AuthNotice'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

/** The longest address mail can be delivered to, as sign-up enforces. */
const MAX_EMAIL_LENGTH = 254

/**
 * "Confirm your email", after signing up or after signing in to an account
 * that is not confirmed yet.
 *
 * Both places hold the account's password, which is what lets this offer to
 * change a mistyped address: without it the account sat unconfirmed, the
 * username was taken, and the only way out was asking staff.
 */
export default function ConfirmEmailNotice({
  identifier: initialIdentifier,
  password,
  address: initialAddress,
  emailSent,
  from,
  onBack,
}: {
  /** What the account was named by: the address from sign-up, or what was typed at sign-in. */
  identifier: string
  password: string
  /** The address the link went to, when it is known. Sign-in by username does not know it. */
  address: string | null
  /** False when sign-up created the account but the first mail failed. */
  emailSent: boolean
  from: 'register' | 'login'
  /** Sign-in only: back to the form. */
  onBack?: () => void
}) {
  const fid = useId()
  const [identifier, setIdentifier] = useState(initialIdentifier)
  const [address, setAddress] = useState(initialAddress)
  const [sent, setSent] = useState(emailSent)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)

  const [changing, setChanging] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)

  const resend = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch('/api/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: identifier }),
      })
      if (res.ok) {
        setSent(true)
        setNotice({ tone: 'success', text: 'Sent again. It can take a few minutes, and may land in spam.' })
      } else {
        setNotice({ tone: 'error', text: await apiErrorMessage(res, 'Could not send that email. Try again shortly.') })
      }
    } catch {
      setNotice({ tone: 'error', text: OFFLINE })
    } finally {
      setBusy(false)
    }
  }

  const change = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = newEmail.trim()
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
      setEmailError('Enter an email address, like name@example.com')
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch('/api/register/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, email }),
      })
      if (res.ok) {
        setIdentifier(email)
        setAddress(email)
        setSent(true)
        setChanging(false)
        setNewEmail('')
        setNotice({ tone: 'success', text: `Sent to ${email}. It can take a few minutes, and may land in spam.` })
        return
      }
      const data = await res.clone().json().catch(() => null)
      const message = await apiErrorMessage(res, 'Could not change the address. Try again shortly.')
      if (data?.field === 'email') setEmailError(message)
      else setNotice({ tone: 'error', text: message })
    } catch {
      setNotice({ tone: 'error', text: OFFLINE })
    } finally {
      setBusy(false)
    }
  }

  const to = address ? <span className="text-white">{address}</span> : 'your email'
  const title = from === 'login' ? 'Confirm your email first' : sent ? 'Check your email' : 'Your account is ready'
  const body = from === 'login'
    ? <p>We sent a link to {to} when you signed up. Open it, then sign in.</p>
    : sent
      ? <p>We sent a link to {to}. Open it to finish. It works for 24 hours.</p>
      : <p>We could not send the link to {to} just now. Your account is saved, so send it again.</p>

  return (
    <AuthNotice
      title={title}
      actions={
        <>
          {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

          {changing ? (
            <form onSubmit={change} noValidate className="space-y-4">
              <div>
                <FieldLabel htmlFor={`${fid}-email`} required>New email</FieldLabel>
                <FieldInput
                  id={`${fid}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={MAX_EMAIL_LENGTH}
                  value={newEmail}
                  onChange={e => { setNewEmail(e.target.value); setEmailError(null) }}
                  aria-invalid={emailError ? true : undefined}
                  aria-describedby={emailError ? `${fid}-email-error` : undefined}
                  autoFocus
                />
                {emailError && <FieldError id={`${fid}-email-error`}>{emailError}</FieldError>}
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row">
                <Button type="button" variant="secondary" size="lg" onClick={() => { setChanging(false); setEmailError(null) }} disabled={busy}>
                  Cancel
                </Button>
                <Button type="submit" size="lg" disabled={busy} className="sm:flex-1">
                  {busy ? 'Sending…' : 'Send link to this address'}
                </Button>
              </div>
            </form>
          ) : (
            <>
              <Button onClick={resend} disabled={busy} variant={sent ? 'outline' : 'primary'} size="lg" fullWidth>
                {busy ? 'Sending…' : 'Send the link again'}
              </Button>
              <p className="text-sm text-neutral-500">
                Wrong address?{' '}
                <button type="button" onClick={() => { setChanging(true); setNotice(null) }} className={`${textLinkClass} ${touchLink}`}>
                  Change it
                </button>
              </p>
            </>
          )}

          {onBack && !changing && (
            <Button type="button" variant="ghost" size="md" onClick={onBack} className="-ml-5">
              Back to sign in
            </Button>
          )}
        </>
      }
    >
      {body}
    </AuthNotice>
  )
}
