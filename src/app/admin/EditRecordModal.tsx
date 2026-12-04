'use client'

import { useState } from 'react'
import { ADMIN_RESOURCES, type FieldSpec, type ResourceName } from '@/lib/admin/resources'
import Button from '@/components/ui/Button'
import Modal, { ModalFooter, dialogTitleClass } from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Alert from '@/components/ui/Alert'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldHint } from '@/components/ui/Field'
import { FieldControl, ReferenceListError, groupFields, toInput, useReferenceOptions } from './fieldControls'

type Row = Record<string, unknown>

/**
 * Edits one record, or adds a new one, with a form built from the resource's
 * own field specs.
 *
 * Only fields the server will accept are rendered, so the form cannot offer
 * something the API then refuses: the allowlist in lib/admin/resources is the
 * single description of what is editable, used by both sides.
 *
 * `row: null` is create mode: every field starts empty and every value the
 * admin fills in is submitted, rather than only what changed against a
 * baseline that does not exist yet.
 */
export default function EditRecordModal({
  resource, row, busy, onClose, onSave,
}: {
  resource: ResourceName
  row: Row | null
  busy: boolean
  onClose: () => void
  /** Resolves to the server's reason when it refuses, or null once saved. */
  onSave: (changes: Record<string, unknown>) => Promise<string | null>
}) {
  const spec = ADMIN_RESOURCES[resource]
  const fields = Object.entries(spec.editable) as [string, FieldSpec][]
  const references = useReferenceOptions(resource)

  const groups = groupFields(resource, fields)

  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {}
    for (const [name, field] of fields) initial[name] = toInput(field, row?.[name])
    return initial
  })
  const [error, setError] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState(false)

  // Only what actually changed, so an untouched field is never rewritten and
  // a concurrent edit elsewhere is not silently reverted.
  const changes: Record<string, unknown> = {}
  for (const [name, field] of fields) {
    if (row ? values[name] !== toInput(field, row[name]) : values[name] !== toInput(field, undefined)) {
      changes[name] = values[name]
    }
  }
  const dirty = Object.keys(changes).length > 0

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dirty) return
    setError(null)
    setError(await onSave(row ? changes : values))
  }

  // Closing with edits asks first, so a stray Escape does not throw them away.
  const close = () => {
    if (dirty && !busy) setDiscarding(true)
    else onClose()
  }

  return (
    <>
      {/* Mounted only while it is open, so the dialog is open whenever it exists. */}
      <Modal
        open
        onClose={close}
        busy={busy || discarding}
        size="lg"
        title={row ? `Edit ${spec.label.toLowerCase()}` : `New ${spec.label.toLowerCase()}`}
        description={row ? <span className="font-mono">{String(row.id)}</span> : undefined}
      >
        <form onSubmit={submit}>
          <div className="space-y-6 p-6">
            {references.error && <ReferenceListError error={references.error} onRetry={references.retry} />}
            {groups.map((group, i) => (
              <div key={group.title ?? `_${i}`} className={i > 0 ? 'border-t border-neutral-800 pt-6' : ''}>
                {group.title && <h3 className={`mb-3 ${dialogTitleClass}`}>{group.title}</h3>}
                <div className="grid gap-4 sm:grid-cols-2">
                  {group.fields.map(([name, field]) => (
                    <div key={name} className={field.kind === 'longtext' ? 'sm:col-span-2' : ''}>
                      <FieldLabel htmlFor={`field-${name}`} required={!row && field.required}>
                        {field.label}
                      </FieldLabel>
                      <FieldControl
                        id={`field-${name}`}
                        column={name}
                        field={field}
                        value={values[name]}
                        options={field.source ? references.options[field.source] : undefined}
                        onChange={v => setValues(prev => ({ ...prev, [name]: v }))}
                      />
                      {field.help && <FieldHint>{field.help}</FieldHint>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {error && <Alert>{error}</Alert>}
          </div>

          <ModalFooter>
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !dirty}>
              {busy ? 'Saving…' : row ? 'Save changes' : `Create ${spec.label.toLowerCase()}`}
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
        Nothing you changed here has been saved.
      </ConfirmDialog>
    </>
  )
}
