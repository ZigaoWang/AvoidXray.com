'use client'

import { useState } from 'react'
import Link from 'next/link'
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/password'
import FieldLabel from '@/components/ui/FieldLabel'
import { checkboxClass, FieldError, FieldHint, FieldInput, PasswordInput } from '@/components/ui/Field'
import Button from '@/components/ui/Button'
import { apiErrorMessage } from '@/lib/apiError'
import { textLinkClass } from '@/components/ui/TextLink'
import { touchLink } from '@/components/ui/touch'
import Alert from '@/components/ui/Alert'
import ConfirmEmailNotice from './ConfirmEmailNotice'
import { VALIDATION_LIMITS } from '@/lib/validation'

/** The rules /api/register applies, stated before anyone types. */
const USERNAME_MIN = 3
const USERNAME_MAX = 20
const NAME_MAX = VALIDATION_LIMITS.MAX_NAME_LENGTH
const EMAIL_MAX = 254

type Field = 'username' | 'name' | 'email' | 'password' | 'confirm' | 'terms'

const OFFLINE = 'Could not reach the server. Check your connection and try again.'

/** The first thing wrong with each field, checked on press. */
function validate(form: { username: string; email: string; password: string }, confirm: string, terms: boolean) {
  const errors: Partial<Record<Field, string>> = {}
  if (!form.username) errors.username = 'Choose a username'
  else if (!/^[a-zA-Z0-9_-]+$/.test(form.username)) errors.username = 'Use only letters, numbers, _ and -'
  else if (form.username.length < USERNAME_MIN) errors.username = `Use ${USERNAME_MIN} to ${USERNAME_MAX} characters`
  if (!/^[^\s@]+@[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter an email address, like name@example.com'
  const problem = passwordProblem(form.password)
  if (problem) errors.password = problem
  else if (form.password !== confirm) errors.confirm = 'Passwords do not match'
  if (!terms) errors.terms = 'Tick the box to agree to the terms.'
  return errors
}

export default function RegisterForm() {
  const [form, setForm] = useState({ email: '', password: '', username: '', name: '' })
  // Held outside `form` because that object is sent as the request body.
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)
  /**
   * Null while the form is up. Once the account exists, whether the link
   * actually went out: sign-up answers 200 with an `emailWarning` when the
   * send fails, because the account is real even though the mail is not.
   */
  const [created, setCreated] = useState<{ emailSent: boolean } | null>(null)

  const set = (field: keyof typeof form, value: string) => {
    setForm(f => ({ ...f, [field]: value }))
    setErrors(e => ({ ...e, [field]: undefined }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const found = validate(form, confirmPassword, acceptedTerms)
    setErrors(found)
    setFormError('')
    if (Object.keys(found).length > 0) {
      document.getElementById(`register-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, email: form.email.trim(), acceptedTerms }),
      })
      if (res.ok) {
        const data = await res.json().catch(() => null)
        setCreated({ emailSent: !data?.emailWarning })
        return
      }
      const data = await res.clone().json().catch(() => null)
      const message = await apiErrorMessage(res, 'Could not create your account')
      const field = data?.field as Field | undefined
      if (field && field in { username: 1, name: 1, email: 1, password: 1, terms: 1 }) {
        setErrors({ [field]: message })
        document.getElementById(`register-${field}`)?.focus()
      } else {
        setFormError(message)
      }
    } catch {
      setFormError(OFFLINE)
    }
    setLoading(false)
  }

  // Replaces the form in place, so the shell stays put around it.
  if (created) {
    return (
      <ConfirmEmailNotice
        identifier={form.email.trim()}
        password={form.password}
        address={form.email.trim()}
        emailSent={created.emailSent}
        from="register"
      />
    )
  }

  const describe = (field: Field, hintId?: string) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `register-${field}-error` : hintId,
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Stacked on a narrow phone: side by side, Username and Name were
          about 130px each, which is not enough to read what you typed. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="register-username" required>Username</FieldLabel>
          <FieldInput
            id="register-username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={USERNAME_MAX}
            value={form.username}
            onChange={e => set('username', e.target.value)}
            {...describe('username', 'register-username-hint')}
          />
          {errors.username
            ? <FieldError id="register-username-error">{errors.username}</FieldError>
            : <FieldHint id="register-username-hint">Letters, numbers, _ or -.</FieldHint>}
        </div>
        <div>
          <FieldLabel htmlFor="register-name">Name</FieldLabel>
          <FieldInput
            id="register-name"
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            maxLength={NAME_MAX}
            counter
            value={form.name}
            onChange={e => set('name', e.target.value)}
            {...describe('name')}
          />
          {errors.name && <FieldError id="register-name-error">{errors.name}</FieldError>}
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="register-email" required>Email</FieldLabel>
        <FieldInput
          id="register-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={EMAIL_MAX}
          value={form.email}
          onChange={e => set('email', e.target.value)}
          {...describe('email')}
        />
        {errors.email && <FieldError id="register-email-error">{errors.email}</FieldError>}
      </div>

      <div>
        <FieldLabel htmlFor="register-password" required>Password</FieldLabel>
        <PasswordInput
          id="register-password"
          autoComplete="new-password"
          value={form.password}
          onChange={e => set('password', e.target.value)}
          {...describe('password', 'register-password-hint')}
        />
        {errors.password
          ? <FieldError id="register-password-error">{errors.password}</FieldError>
          : <FieldHint id="register-password-hint">At least {MIN_PASSWORD_LENGTH} characters.</FieldHint>}
      </div>

      {/* Sign-up is the one password form where a typo cannot be undone by the
          person who made it: the first sign-in fails for no visible reason. */}
      <div>
        <FieldLabel htmlFor="register-confirm" required>Confirm password</FieldLabel>
        <PasswordInput
          id="register-confirm"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={e => { setConfirmPassword(e.target.value); setErrors(er => ({ ...er, confirm: undefined })) }}
          {...describe('confirm')}
        />
        {errors.confirm && <FieldError id="register-confirm-error">{errors.confirm}</FieldError>}
      </div>

      {/* A real tick, not small print saying that continuing implies
          agreement: it is what the stored record refers to. The links open in
          a new tab so a half-filled form is not lost to reading them. */}
      <div className="pt-2">
        <div className="flex gap-3">
          <input
            id="register-terms"
            type="checkbox"
            checked={acceptedTerms}
            onChange={e => { setAcceptedTerms(e.target.checked); setErrors(er => ({ ...er, terms: undefined })) }}
            className={`mt-0.5 ${checkboxClass}`}
            {...describe('terms')}
          />
          <label htmlFor="register-terms" className="text-sm leading-relaxed text-neutral-400">
            {/* Age sits in the same tick rather than in a date-of-birth field,
                which would be more personal data kept for no other purpose. */}
            I&rsquo;m 14 or older and agree to the{' '}
            <Link href="/legal" target="_blank" rel="noopener noreferrer" className={textLinkClass}>
              terms and privacy policy
            </Link>{' '}
            and the{' '}
            <Link href="/guidelines" target="_blank" rel="noopener noreferrer" className={textLinkClass}>
              guidelines
            </Link>
            .
          </label>
        </div>
        {errors.terms && <FieldError id="register-terms-error">{errors.terms}</FieldError>}
      </div>

      {formError && <Alert className="mt-6">{formError}</Alert>}

      <Button type="submit" size="lg" disabled={loading} fullWidth className="mt-6">
        {loading ? 'Creating…' : 'Create account'}
      </Button>
    </form>
  )
}

/** The link under the form, rendered into the shell's footer slot. */
export function RegisterFooter() {
  return (
    <p>
      Have an account?{' '}
      <Link href="/login" className={`${textLinkClass} ${touchLink}`}>
        Sign in
      </Link>
    </p>
  )
}
