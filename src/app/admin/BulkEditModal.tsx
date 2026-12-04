'use client'

import { useState } from 'react'
import { ADMIN_RESOURCES, UNIQUE_FIELDS, type FieldSpec, type ResourceName } from '@/lib/admin/resources'
import { plural } from '@/lib/plural'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Modal, { ModalFooter, dialogTitleClass } from '@/components/ui/Modal'
import Alert from '@/components/ui/Alert'
import { FieldHint, checkboxClass } from '@/components/ui/Field'
import { touchMinHeight } from '@/components/ui/touch'
import { FieldControl, ReferenceListError, groupFields, useReferenceOptions } from './fieldControls'

/**
 * Fields that hand out or take away privileges, and so are confirmed before
 * they are written across a selection.
 *
 * Deleting a selection makes the count be typed back, but editing one went
 * through on the first click whatever the field was, and `isAdmin` on users has
 * the same reach: one Apply grants or revokes administrator on every ticked
 * account. Named per resource, like UNIQUE_FIELDS, so the step stays on the few
 * fields that earn it and a caption or a visibility flag is still one click.
 */
const PRIVILEGE_FIELDS: Partial<Record<ResourceName, readonly string[]>> = {
  users: ['isAdmin'],
}

/**
 * Applies one set of changes to a whole selection.
 *
 * Every field carries its own "change this" tick, and only ticked fields are
 * sent. The single-record form can infer intent by diffing against the record
 * it opened; a selection has no such baseline — forty photos have forty
 * different captions — so an empty box would be ambiguous between "leave these
 * alone" and "clear them all". The tick makes that the admin's decision, and
 * makes clearing a field across a selection possible rather than unreachable.
 */
export default function BulkEditModal({
  resource, count, busy, onClose, onSave,
}: {
  resource: ResourceName
  count: number
  busy: boolean
  onClose: () => void
  /** Resolves to the server's reason when it refuses, or null once saved. */
  onSave: (changes: Record<string, unknown>) => Promise<string | null>
}) {
  const spec = ADMIN_RESOURCES[resource]
  // A unique field cannot be written across a selection — the server refuses
  // it — so it is not offered here either.
  const unique = UNIQUE_FIELDS[resource] ?? []
  const fields = (Object.entries(spec.editable) as [string, FieldSpec][])
    .filter(([name]) => !unique.includes(name))
  const groups = groupFields(resource, fields)

  const references = useReferenceOptions(resource)
  const [enabled, setEnabled] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {}
    for (const [name, field] of fields) initial[name] = field.kind === 'boolean' ? false : ''
    return initial
  })
  const [confirming, setConfirming] = useState(false)

  const chosen = fields.filter(([name]) => enabled[name])
  const privileged = PRIVILEGE_FIELDS[resource] ?? []
  const escalating = chosen.filter(([name]) => privileged.includes(name))

  const apply = async () => {
    const changes: Record<string, unknown> = {}
    for (const [name] of chosen) changes[name] = values[name]
    setError(null)
    const failure = await onSave(changes)
    // A save that failed leaves the form open with the reason above its
    // buttons, and takes the confirmation down so it can be read.
    if (failure) {
      setError(failure)
      setConfirming(false)
    }
  }

  // Closing with fields ticked asks first, so a stray Escape does not lose them.
  const close = () => {
    if (chosen.length > 0 && !busy) setDiscarding(true)
    else onClose()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (chosen.length === 0) {
      setError('Tick a field to change it')
      return
    }
    if (escalating.length > 0) {
      setConfirming(true)
      return
    }
    await apply()
  }

  const noun = count === 1 ? spec.label.toLowerCase() : spec.plural.toLowerCase()
  const counted = plural(count, spec.label.toLowerCase(), spec.plural.toLowerCase())

  return (
    <>
      {/* The table mounts this only while it is open, so there is no closed
          state to report. Every way out is shut while the confirmation is up:
          one press of Escape closing both would throw away the form behind
          it. */}
      <Modal
        open
        onClose={close}
        busy={busy || confirming || discarding}
        size="lg"
        title={`Edit ${counted}`}
        description="Only the fields you tick are changed."
      >
        <form onSubmit={submit}>
          <div className="space-y-6 p-6">
            {references.error && <ReferenceListError error={references.error} onRetry={references.retry} />}
            {groups.map((group, i) => (
              <div key={group.title ?? `_${i}`} className={i > 0 ? 'pt-6 border-t border-neutral-800' : ''}>
                {group.title && <h3 className={`mb-3 ${dialogTitleClass}`}>{group.title}</h3>}
                <div className="grid gap-4 sm:grid-cols-2">
                  {group.fields.map(([name, field]) => {
                    const on = enabled[name] === true
                    return (
                      <div key={name} className={field.kind === 'longtext' ? 'sm:col-span-2' : ''}>
                        {/* The single-record form gives this label to the control
                            that holds the value; here the label belongs to the
                            tick, which needs the field name and a target wider
                            than the box. So the value control is named by the
                            same visible words instead of going unnamed. */}
                        <label className={`mb-1 flex cursor-pointer select-none items-center gap-2 ${touchMinHeight}`}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={e => { setEnabled(prev => ({ ...prev, [name]: e.target.checked })); setError(null) }}
                            className={checkboxClass}
                          />
                          <span
                            id={`bulk-field-${name}-label`}
                            className={`text-xs font-medium ${on ? 'text-white' : 'text-neutral-400'}`}
                          >
                            {field.label}
                          </span>
                        </label>
                        <FieldControl
                          id={`bulk-field-${name}`}
                          labelledBy={`bulk-field-${name}-label`}
                          column={name}
                          field={field}
                          value={values[name]}
                          disabled={!on}
                          options={field.source ? references.options[field.source] : undefined}
                          onChange={v => setValues(prev => ({ ...prev, [name]: v }))}
                        />
                        {on && field.help && <FieldHint>{field.help}</FieldHint>}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}

            {error && <Alert>{error}</Alert>}
            {chosen.length > 0 && (
              <p className="text-xs text-neutral-400">
                {plural(chosen.length, 'field')} will be written to all {counted}.
              </p>
            )}
          </div>

          <ModalFooter>
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : `Apply to ${count}`}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={discarding}
        title="Discard your changes?"
        confirmLabel="Discard changes"
        onConfirm={() => { setDiscarding(false); onClose() }}
        onClose={() => setDiscarding(false)}
      >
        Nothing has been applied yet.
      </ConfirmDialog>

      {/* Beside the form rather than inside it, so it is not clipped by the
          panel's own scroll area. */}
      <ConfirmDialog
        open={confirming}
        title={`Change ${escalating.map(([, field]) => field.label.toLowerCase()).join(' and ')} for ${count} ${noun}?`}
        confirmLabel={`Apply to ${count}`}
        busyLabel="Saving…"
        onConfirm={apply}
        onClose={() => setConfirming(false)}
      >
        {escalating.map(([name, field]) => (
          <p key={name}>
            {field.label} will be {values[name] === true ? 'granted to' : 'removed from'} all {count} {noun}.
          </p>
        ))}
      </ConfirmDialog>
    </>
  )
}
