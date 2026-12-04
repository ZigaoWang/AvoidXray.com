'use client'

import { useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { REPORT_REASONS, REPORT_TARGET_NOUNS, type ReportTarget } from '@/lib/reportTypes'
import { apiErrorMessage } from '@/lib/apiError'
import { useToast } from './ui/Toast'
import Button, { ButtonLink } from './ui/Button'
import { fieldClass, FieldError, FieldHint, FieldTextarea } from './ui/Field'
import FieldLabel from './ui/FieldLabel'
import Modal, { ModalFooter } from './ui/Modal'
import { loginHref } from '@/lib/loginHref'
import { usePathname } from 'next/navigation'

/**
 * The report dialog, opened from an item's overflow menu.
 *
 * Was a component that owned both a text trigger and this dialog. The trigger
 * moved into OverflowMenu so that Report, Block and Delete sit together
 * instead of each adding its own link beside the content.
 */
export default function ReportDialog({
  targetType,
  targetId,
  open,
  onClose,
}: {
  targetType: ReportTarget
  targetId: string
  open: boolean
  onClose: () => void
}) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { toast } = useToast()
  const [reason, setReason] = useState<string>('')
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  /** Set when Send is pressed with no reason chosen. */
  const [missingReason, setMissingReason] = useState(false)
  const firstFieldRef = useRef<HTMLSelectElement>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    // Said beside the field rather than by a Send button that will not press.
    if (!reason) {
      setMissingReason(true)
      firstFieldRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, reason, detail: detail.trim() || null }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not send that report'), 'error')
        return
      }
      const data = await res.json()
      // Re-reporting is not an error worth explaining as one; the outcome the
      // reporter wanted has already happened.
      toast(
        data.alreadyReported
          ? 'You have already reported this. Thank you.'
          : 'Thank you. A moderator will take a look.',
        'success'
      )
      onClose()
      setReason('')
      setDetail('')
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`Report this ${REPORT_TARGET_NOUNS[targetType]}`}
      description="Reports are private. The person you are reporting is not told who filed it."
      // The reason is the whole report, so the cursor starts in it rather than
      // on the close button.
      initialFocus={firstFieldRef}
      busy={busy}
    >
      {session ? (
        <form onSubmit={submit} noValidate>
          <div className="p-4 space-y-4">
            <div>
              <FieldLabel htmlFor="report-reason" required>Reason</FieldLabel>
              <select
                id="report-reason"
                ref={firstFieldRef}
                value={reason}
                onChange={e => { setReason(e.target.value); setMissingReason(false) }}
                aria-invalid={missingReason || undefined}
                aria-describedby={missingReason ? 'report-reason-error' : undefined}
                className={fieldClass}
              >
                <option value="">Choose one…</option>
                {REPORT_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              {missingReason && <FieldError id="report-reason-error">Choose a reason.</FieldError>}
            </div>

            <div>
              <FieldLabel htmlFor="report-detail" optional>Anything else?</FieldLabel>
              <FieldTextarea
                id="report-detail"
                rows={3}
                maxLength={1000}
                counter
                value={detail}
                onChange={e => setDetail(e.target.value)}
                autoCapitalize="sentences"
              />
              {/* A hint rather than a placeholder: the one piece of guidance
                  here used to vanish the moment somebody started typing. */}
              <FieldHint>Context that would help a moderator.</FieldHint>
            </div>
          </div>
          <ModalFooter>
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send report'}
            </Button>
          </ModalFooter>
        </form>
      ) : (
        <div className="p-4">
          <p className="text-neutral-400 text-sm mb-4">
            You need an account to report something, so moderators can follow up.
          </p>
          <ButtonLink href={loginHref(pathname)} size="sm">
            Sign in
          </ButtonLink>
        </div>
      )}
    </Modal>
  )
}
