'use client'

import { useState } from 'react'
import { apiErrorMessage } from '@/lib/apiError'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { FieldError, FieldInput, PasswordInput } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'

/**
 * The body of the Delete account section: what goes, and the button that
 * opens the confirmation. The dialog asks for the password, which the server
 * checks, and for the username typed back, which is there so the button
 * cannot be pressed by reflex.
 *
 * An admin sees the reason instead of the button: the server refuses them, so
 * offering it would only lead to an error.
 */
export default function DeleteAccount({ username, isAdmin, onDeleted }: {
  username: string
  isAdmin: boolean
  /** The account is gone. Settings signs out and leaves. */
  onDeleted: () => void | Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [typed, setTyped] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [formError, setFormError] = useState('')

  if (isAdmin) {
    return <p className="text-sm text-neutral-400">Admin accounts cannot be deleted here.</p>
  }

  const close = () => {
    setOpen(false)
    setPassword(''); setTyped(''); setPasswordError(''); setFormError('')
  }

  const confirm = async () => {
    setPasswordError('')
    setFormError('')
    try {
      const res = await fetch('/api/user/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (res.ok) {
        await onDeleted()
        return
      }
      const data = await res.clone().json().catch(() => null)
      const message = await apiErrorMessage(res, 'Could not delete your account')
      if (data?.field === 'password') {
        setPasswordError(message)
        document.getElementById('delete-account-password')?.focus()
      } else {
        setFormError(message)
      }
    } catch {
      setFormError('Could not reach the server. Nothing has been deleted.')
    }
  }

  return (
    <>
      <p className="mb-4 text-sm text-neutral-400">
        Deleting your account removes your photos, albums, comments, likes and follows. This cannot be undone.
      </p>
      <Button type="button" variant="destructive" size="md" fullWidth="phone" onClick={() => setOpen(true)}>
        Delete account
      </Button>

      <ConfirmDialog
        open={open}
        title="Delete your account?"
        confirmLabel="Delete account"
        busyLabel="Deleting…"
        confirmDisabled={!password || typed !== username}
        onConfirm={confirm}
        onClose={close}
      >
        <p className="mb-4">
          Your photos, albums, comments, likes and follows will be deleted. This cannot be undone.
        </p>

        <div className="space-y-4">
          <div>
            <FieldLabel htmlFor="delete-account-password" required>Current password</FieldLabel>
            <PasswordInput
              id="delete-account-password"
              autoComplete="current-password"
              value={password}
              onChange={e => { setPassword(e.target.value); setPasswordError('') }}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'delete-account-password-error' : undefined}
            />
            {passwordError && <FieldError id="delete-account-password-error">{passwordError}</FieldError>}
          </div>

          <div>
            <FieldLabel htmlFor="delete-account-username">
              Type <span className="font-mono text-white">{username}</span> to confirm
            </FieldLabel>
            <FieldInput
              id="delete-account-username"
              value={typed}
              onChange={e => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>

          {formError && <Alert>{formError}</Alert>}
        </div>
      </ConfirmDialog>
    </>
  )
}
