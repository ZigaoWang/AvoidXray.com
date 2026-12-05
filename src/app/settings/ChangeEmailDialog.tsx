'use client'

import { useRef, useState } from 'react'
import { apiErrorMessage } from '@/lib/apiError'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { FieldError, FieldHint, FieldInput, PasswordInput } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import Modal, { ModalFooter } from '@/components/ui/Modal'

type Field = 'email' | 'currentPassword'

/**
 * Asks for a new email address and the current password, and sends them to
 * POST /api/user/email. The address does not change here: the server mails a
 * confirmation link to the new one, and `onSent` lets Settings say so.
 */
export default function ChangeEmailDialog({ open, currentEmail, onClose, onSent }: {
  open: boolean
  currentEmail: string
  onClose: () => void
  /** Called with the address the confirmation was sent to. */
  onSent: (email: string) => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const close = () => {
    // A password is not left sitting in a closed dialog.
    setEmail(''); setPassword(''); setErrors({}); setFormError('')
    onClose()
  }

  const focus = (field: Field) => document.getElementById(`change-email-${field}`)?.focus()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // The dialog sits inside the page, so without this the event would also
    // reach any form around it.
    e.stopPropagation()
    if (busy) return
    const address = email.trim().toLowerCase()
    const found: Partial<Record<Field, string>> = {
      // The server's rule, so the usual slips are caught before a request.
      email: !/^[^\s@]+@[^\s@]+$/.test(address) || address.length > 254
        ? 'Enter a valid email address'
        : address === currentEmail.toLowerCase() ? 'That is already your email address' : undefined,
      currentPassword: password ? undefined : 'Enter your current password',
    }
    setErrors(found)
    setFormError('')
    const first = (Object.keys(found) as Field[]).find(k => found[k])
    if (first) {
      focus(first)
      return
    }

    setBusy(true)
    try {
      const res = await fetch('/api/user/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, currentPassword: password }),
      })
      if (res.ok) {
        close()
        onSent(address)
        return
      }
      const data = await res.clone().json().catch(() => null)
      const message = await apiErrorMessage(res, 'Could not start the email change')
      const field = data?.field as Field | undefined
      if (field === 'email' || field === 'currentPassword') {
        setErrors({ [field]: message })
        focus(field)
      } else {
        setFormError(message)
      }
    } catch {
      setFormError('Could not reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={close} size="md" title="Change email" initialFocus={emailRef} busy={busy}>
      <form onSubmit={submit} noValidate>
        <div className="space-y-4 p-4">
          <div>
            <FieldLabel htmlFor="change-email-email" required>New email</FieldLabel>
            <FieldInput
              id="change-email-email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={254}
              value={email}
              onChange={e => { setEmail(e.target.value); setErrors(er => ({ ...er, email: undefined })) }}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'change-email-email-error' : 'change-email-email-hint'}
            />
            {errors.email
              ? <FieldError id="change-email-email-error">{errors.email}</FieldError>
              : <FieldHint id="change-email-email-hint">We will send a link to this address. Your email changes when you confirm it there.</FieldHint>}
          </div>

          <div>
            <FieldLabel htmlFor="change-email-currentPassword" required>Current password</FieldLabel>
            <PasswordInput
              id="change-email-currentPassword"
              autoComplete="current-password"
              value={password}
              onChange={e => { setPassword(e.target.value); setErrors(er => ({ ...er, currentPassword: undefined })) }}
              aria-invalid={errors.currentPassword ? true : undefined}
              aria-describedby={errors.currentPassword ? 'change-email-currentPassword-error' : undefined}
            />
            {errors.currentPassword && <FieldError id="change-email-currentPassword-error">{errors.currentPassword}</FieldError>}
          </div>

          {formError && <Alert>{formError}</Alert>}
        </div>
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send link'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
