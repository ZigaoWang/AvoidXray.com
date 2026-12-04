'use client'

import { useState, Suspense } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldInput, PasswordInput } from '@/components/ui/Field'
import Button from '@/components/ui/Button'
import { textLinkClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import { sameOriginPath } from '@/lib/validation'
import Alert from '@/components/ui/Alert'
import ConfirmEmailNotice from './ConfirmEmailNotice'

/**
 * What confirming on /verify sends people back here with. It redirects instead
 * of rendering a result of its own, so this code is the only account of what
 * went wrong.
 */
const VERIFY_ERRORS: Record<string, string> = {
  invalid: 'That link is not valid. Sign in and we will offer to send a new one.',
  expired: 'That link has expired or was already used. Sign in, and if your email still needs confirming we will offer a new link.',
  rate: 'Too many attempts. Wait a few minutes and open the link again.',
}

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

function LoginFormFields() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Seeded once from the query string the confirmation link redirects back
  // with, and cleared by the first submit.
  const [error, setError] = useState(() => VERIFY_ERRORS[searchParams.get('error') ?? ''] ?? '')
  const [success, setSuccess] = useState(() =>
    searchParams.get('verified') === 'true' ? 'Email confirmed. You can sign in now.' : ''
  )
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [loading, setLoading] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)

  /**
   * Where to land after signing in: the page that sent the reader here. Only
   * same-origin paths, since an absolute URL here would be an open redirect
   * right after the reader typed their password into the real site.
   */
  const destination = sameOriginPath(searchParams.get('callbackUrl')) ?? '/'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const missing = {
      email: email.trim() ? undefined : 'Enter your email or username',
      password: password ? undefined : 'Enter your password',
    }
    setFieldErrors(missing)
    setError('')
    setSuccess('')
    if (missing.email || missing.password) {
      document.getElementById(missing.email ? 'login-identifier' : 'login-password')?.focus()
      return
    }
    setLoading(true)

    try {
      const res = await signIn('credentials', { email: email.trim(), password, redirect: false })
      if (!res?.error) {
        // Busy stays on while the next page loads, so the button cannot be
        // pressed a second time.
        router.push(destination)
        return
      }
      // authorize() throws these two rather than returning null, and only
      // reaches the unconfirmed check once the password has matched.
      if (res.error.includes('EMAIL_NOT_VERIFIED')) setUnconfirmed(true)
      else if (res.error.includes('RATE_LIMITED')) setError('Too many sign-in attempts. Wait a few minutes and try again.')
      else setError('That email, username or password is wrong.')
    } catch {
      setError(OFFLINE)
    }
    setLoading(false)
  }

  if (unconfirmed) {
    return (
      <ConfirmEmailNotice
        identifier={email.trim()}
        password={password}
        address={email.includes('@') ? email.trim() : null}
        emailSent
        from="login"
        onBack={() => { setUnconfirmed(false); setPassword('') }}
      />
    )
  }

  const forgotHref = email.includes('@') ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : '/forgot-password'

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {success && <Alert tone="success">{success}</Alert>}

      <div>
        <FieldLabel htmlFor="login-identifier" required>Email or username</FieldLabel>
        <FieldInput
          id="login-identifier"
          type="text"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          value={email}
          onChange={e => { setEmail(e.target.value); setFieldErrors(f => ({ ...f, email: undefined })) }}
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? 'login-identifier-error' : undefined}
        />
        {fieldErrors.email && <FieldError id="login-identifier-error">{fieldErrors.email}</FieldError>}
      </div>

      <div>
        {/* "Forgot" beside the field it is about, where people look for it. */}
        <div className="flex items-baseline justify-between gap-4">
          <FieldLabel htmlFor="login-password" required>Password</FieldLabel>
          <Link href={forgotHref} className={`mb-2 text-xs ${textLinkClass} ${touchLink}`}>
            Forgot your password?
          </Link>
        </div>
        <PasswordInput
          id="login-password"
          autoComplete="current-password"
          value={password}
          onChange={e => { setPassword(e.target.value); setFieldErrors(f => ({ ...f, password: undefined })) }}
          aria-invalid={fieldErrors.password ? true : undefined}
          aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
        />
        {fieldErrors.password && <FieldError id="login-password-error">{fieldErrors.password}</FieldError>}
      </div>

      {error && <Alert className="mt-6">{error}</Alert>}

      <Button type="submit" size="lg" disabled={loading} fullWidth className="mt-6">
        {loading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}

/**
 * Wrapped in Suspense because it reads the query string, which Next requires
 * a boundary for. The fallback matches the form's height so the panel does
 * not jump when it swaps in.
 */
export default function LoginForm() {
  return (
    <Suspense fallback={<div className="h-64" />}>
      <LoginFormFields />
    </Suspense>
  )
}

/** The link under the form, rendered into the shell's footer slot. */
export function LoginFooter() {
  return (
    <p>
      No account?{' '}
      <Link href="/register" className={`${textLinkClass} ${touchLink}`}>
        Create account
      </Link>
    </p>
  )
}
