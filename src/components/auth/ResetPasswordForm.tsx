'use client'

import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/password'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldHint, PasswordInput } from '@/components/ui/Field'
import Button, { ButtonLink } from '@/components/ui/Button'
import { apiErrorMessage } from '@/lib/apiError'
import { textLinkClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import Alert from '@/components/ui/Alert'
import AuthNotice from './AuthNotice'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

function ResetPasswordFields() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  // Missing from the address, or expired or used, which only the server can
  // tell. Either way the way on is a new link, not this form.
  const [linkDead, setLinkDead] = useState<string | null>(token ? null : 'This link is missing its code.')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const problem = passwordProblem(password)
    const found = {
      password: problem ?? undefined,
      confirm: !problem && password !== confirmPassword ? 'Passwords do not match' : undefined,
    }
    setErrors(found)
    setFormError('')
    if (found.password || found.confirm) {
      document.getElementById(found.password ? 'new-password' : 'confirm-password')?.focus()
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      if (res.ok) {
        setSuccess(true)
        setTimeout(() => router.push('/login'), 2000)
        return
      }
      const message = await apiErrorMessage(res, 'Could not save your new password')
      if (res.status === 410) setLinkDead(message)
      else setFormError(message)
    } catch {
      setFormError(OFFLINE)
    }
    setLoading(false)
  }

  if (success) {
    return (
      <AuthNotice
        title="Password saved"
        actions={<p className="text-sm text-neutral-500"><Link href="/login" className={`${textLinkClass} ${touchLink}`}>Sign in now</Link></p>}
      >
        <p>Taking you to sign in…</p>
      </AuthNotice>
    )
  }

  if (linkDead) {
    return (
      <AuthNotice
        title="This link does not work"
        actions={<ButtonLink href="/forgot-password" size="lg" fullWidth>Get a new link</ButtonLink>}
      >
        <p>{linkDead}</p>
      </AuthNotice>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <FieldLabel htmlFor="new-password" required>New password</FieldLabel>
        <PasswordInput
          id="new-password"
          autoComplete="new-password"
          value={password}
          onChange={e => { setPassword(e.target.value); setErrors(er => ({ ...er, password: undefined })) }}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'new-password-error' : 'new-password-hint'}
        />
        {errors.password
          ? <FieldError id="new-password-error">{errors.password}</FieldError>
          : <FieldHint id="new-password-hint">At least {MIN_PASSWORD_LENGTH} characters.</FieldHint>}
      </div>

      <div>
        <FieldLabel htmlFor="confirm-password" required>Confirm password</FieldLabel>
        <PasswordInput
          id="confirm-password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={e => { setConfirmPassword(e.target.value); setErrors(er => ({ ...er, confirm: undefined })) }}
          aria-invalid={errors.confirm ? true : undefined}
          aria-describedby={errors.confirm ? 'confirm-password-error' : undefined}
        />
        {errors.confirm && <FieldError id="confirm-password-error">{errors.confirm}</FieldError>}
      </div>

      {formError && <Alert className="mt-6">{formError}</Alert>}

      <Button type="submit" size="lg" disabled={loading} fullWidth className="mt-6">
        {loading ? 'Saving…' : 'Save new password'}
      </Button>
    </form>
  )
}

export default function ResetPasswordForm() {
  return (
    <Suspense fallback={<div className="h-64" />}>
      <ResetPasswordFields />
    </Suspense>
  )
}

/** The link under the form, rendered into the shell's footer slot. */
export function ResetPasswordFooter() {
  return (
    <p>
      Remembered it?{' '}
      <Link href="/login" className={`${textLinkClass} ${touchLink}`}>
        Sign in
      </Link>
    </p>
  )
}
