'use client'

import { useId, useState } from 'react'
import Combobox from '@/components/Combobox'
import { useAddCatalogItem } from '@/components/AddCatalogItem'
import { fieldsForNewItem, useCatalog, type CatalogType } from '@/components/useCatalog'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import SectionError from '@/components/ui/SectionError'
import { fieldClass, FieldTextarea } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import VisibilityToggle, { type VisibilityValue } from '@/components/ui/VisibilityToggle'
import { plural } from '@/lib/plural'
import { VALIDATION_LIMITS } from '@/lib/validation'

export type DetailField = 'film' | 'camera' | 'lab' | 'date' | 'caption' | 'visibility'

/**
 * The row that puts a field back to changing nothing. Combobox has no empty
 * state of its own, so without it a camera picked by mistake could not be
 * unpicked.
 */
const UNCHANGED = { id: '', name: 'No change' }
const COLUMN = { film: 'filmStockId', camera: 'cameraId', lab: 'labId' } as const
const LABEL = { film: 'Film', camera: 'Camera', lab: 'Lab' } as const

/** "film list", "film and camera lists", "film, camera and lab lists". */
function listNames(types: CatalogType[]) {
  const words = types.map(t => LABEL[t].toLowerCase())
  const named = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]
  return `${named} list${words.length > 1 ? 's' : ''}`
}

/**
 * Editing the details of a selection in Your photos. Only the fields filled
 * in are sent, so setting the film on forty photos does not also blank their
 * captions. The pickers open a list below themselves, which a scrolling
 * dialog would clip, so this one does not scroll.
 */
export default function EditDetailsDialog({ open, count, fields, inRolls = false, allowAdd = true, progress, onApply, onClose }: {
  open: boolean
  count: number
  /** The fields to offer; the pickers appear in this order. */
  fields: DetailField[]
  /** Whether a picker offers to add what is missing from the catalog. */
  allowAdd?: boolean
  /**
   * Some of the selection may be in a roll. The server takes a photo out of
   * its roll when it is given a camera or film the roll does not have
   * (leaveRollsForGear), so the dialog says so once one is chosen.
   */
  inRolls?: boolean
  /** Shown on the button while a large selection is applied in batches. */
  progress?: string
  /** Rejects with the message to show when the change, or part of it, did not apply. */
  onApply: (changes: Record<string, string | null>) => Promise<void>
  onClose: () => void
}) {
  const id = useId()
  const [catalog, addToCatalog, catalogFailed, retryCatalog] = useCatalog(open)
  const addItem = useAddCatalogItem()
  const [changes, setChanges] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (field: string, value: string) => { setError(null); setChanges(c => ({ ...c, [field]: value })) }
  const gearChosen = Boolean(changes.filmStockId || changes.cameraId)
  const chosen = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== ''))
  const close = () => { setChanges({}); setError(null); onClose() }
  const photos = plural(count, 'photo')
  const pickers = fields.filter((f): f is CatalogType => f === 'film' || f === 'camera' || f === 'lab')

  const apply = async () => {
    if (busy) return
    // Said on press, so the button is never dead without a reason.
    if (Object.keys(chosen).length === 0) { setError('Choose at least one thing to change.'); return }
    setBusy(true)
    setError(null)
    try {
      await onApply(chosen)
      setChanges({})
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not apply the changes')
    } finally {
      setBusy(false)
    }
  }

  const picker = (type: CatalogType) => {
    const options = type === 'film' ? catalog?.films : type === 'camera' ? catalog?.cameras : catalog?.labs
    return (
      <Combobox key={type} label={LABEL[type]} options={[UNCHANGED, ...(options ?? [])]} value={changes[COLUMN[type]] ?? ''}
        onChange={v => set(COLUMN[type], v)} placeholder="No change"
        onAddNewClick={allowAdd ? typed => addItem.start(type, typed, item => {
          addToCatalog(type, item)
          setChanges(c => ({ ...c, ...fieldsForNewItem(type, item, c) }))
        }) : undefined} />
    )
  }

  return (
    <>
      <Modal open={open} onClose={close} busy={busy || addItem.open} size="md" scrolls={false}
        title={`Edit ${photos}`}
        description="Only what you fill in changes.">
        <div className="space-y-4 p-4">
          {catalogFailed && pickers.length > 0 ? (
            <SectionError
              message={`Could not load the ${listNames(pickers)}.`}
              onRetry={retryCatalog}
              className="border border-dashed border-neutral-800 px-4 py-6 text-center"
            />
          ) : pickers.map(f => <div key={f}>{picker(f)}</div>)}
          {gearChosen && inRolls && (
            <p className="text-xs text-neutral-400">
              A photo in a roll with a different camera or film leaves that roll.
            </p>
          )}
          {fields.includes('date') && (
            <div>
              <FieldLabel htmlFor={`${id}-date`}>Date taken</FieldLabel>
              <input id={`${id}-date`} type="date" value={changes.takenDate ?? ''} onChange={e => set('takenDate', e.target.value)} className={fieldClass} />
            </div>
          )}
          {fields.includes('visibility') && (
            <VisibilityToggle
              label={count === 1 ? 'Who can see this photo' : 'Who can see these photos'}
              allowInherit
              inheritLabel="No change"
              value={(changes.visibility ?? '') as VisibilityValue}
              onChange={next => set('visibility', next)}
              disabled={busy}
              hint={
                changes.visibility === 'PUBLIC' ? 'Anyone can find them on AvoidXray.'
                : changes.visibility === 'PRIVATE' ? 'Only you can see them.'
                : 'Each photo stays as it is.'
              }
            />
          )}
          {fields.includes('caption') && (
            <div>
              <FieldLabel htmlFor={`${id}-caption`}>Caption</FieldLabel>
              <FieldTextarea id={`${id}-caption`} rows={2} maxLength={VALIDATION_LIMITS.MAX_CAPTION_LENGTH} counter value={changes.caption ?? ''}
                onChange={e => set('caption', e.target.value)} />
            </div>
          )}
          {error && <Alert>{error}</Alert>}
        </div>
        <ModalFooter stack>
          <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
          <Button disabled={busy} onClick={apply}>
            {busy ? progress ?? 'Applying…' : `Apply to ${photos}`}
          </Button>
        </ModalFooter>
      </Modal>
      {addItem.dialog}
    </>
  )
}
