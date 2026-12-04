'use client'

import { useFormStatus } from 'react-dom'
import Button from '@/components/ui/Button'

/**
 * The submit on /verify. That form posts to a server action, which gave no
 * sign of working on a slow connection, so a press looked like nothing.
 */
export default function ConfirmButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="lg" fullWidth disabled={pending}>
      {pending ? 'Confirming…' : 'Confirm email'}
    </Button>
  )
}
