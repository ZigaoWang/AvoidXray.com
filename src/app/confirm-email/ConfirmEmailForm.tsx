'use client'

import { useState } from 'react'
import { signOut } from 'next-auth/react'
import Button, { ButtonLink } from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'
import AuthNotice from '@/components/auth/AuthNotice'
import { apiErrorMessage } from '@/lib/apiError'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'
const DEAD_LINK = 'This link has expired or was already used. Your email has not changed.'

/**
 * The button on /confirm-email, and what replaces it afterwards.
 *
 * `token` is null when the page could not read the link, so there is nothing
 * to confirm and the way on is Settings, where a new link can be asked for.
 */
export default function ConfirmEmailForm({ token, newEmail }: { token: string | null; newEmail: string | null }) {
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  // A link that cannot be used again, with the reason the server gave.
  const [refused, setRefused] = useState<string | null>(token ? null : DEAD_LINK)
  // Something that may pass on a second press: offline, or a rate limit.
  const [formError, setFormError] = useState('')

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setFormError('')
    try {
      const res = await fetch('/api/user/email/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      if (res.ok) {
        // The change ended every session. If this browser held one, drop its
        // cookie now so the sign-in page does not see a session that is gone.
        await signOut({ redirect: false }).catch(() => {})
        setDone(true)
        return
      }
      const message = await apiErrorMessage(res, 'Could not change your email')
      if (res.status === 410 || res.status === 409) setRefused(message)
      else setFormError(message)
    } catch {
      setFormError(OFFLINE)
    }
    setLoading(false)
  }

  if (done) {
    return (
      <AuthNotice
        title="Your email was changed"
        actions={<ButtonLink href="/login" size="lg" fullWidth>Sign in</ButtonLink>}
      >
        <p>Sign in with <span className="break-all text-white">{newEmail}</span> from now on. Every device was signed out.</p>
      </AuthNotice>
    )
  }

  if (refused) {
    return (
      <AuthNotice
        title="Your email was not changed"
        actions={<ButtonLink href="/settings" size="lg" fullWidth>Back to settings</ButtonLink>}
      >
        <p>{refused}</p>
      </AuthNotice>
    )
  }

  return (
    <form onSubmit={confirm} noValidate>
      <p className="text-sm text-neutral-400">
        Press the button to change your email to <span className="break-all text-white">{newEmail}</span>. You will
        sign in with it from then on, and every device will be signed out.
      </p>

      {formError && <Alert className="mt-6">{formError}</Alert>}

      <Button type="submit" size="lg" fullWidth disabled={loading} className="mt-6">
        {loading ? 'Confirming…' : 'Confirm new email'}
      </Button>
    </form>
  )
}
