'use client'

import { useState, useEffect, useId, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useToast } from './ui/Toast'
import FieldLabel, { FieldCaption } from '@/components/ui/FieldLabel'
import { FieldHint, FieldInput, FieldTextarea } from '@/components/ui/Field'
import Button from '@/components/ui/Button'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import Alert from '@/components/ui/Alert'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import CatalogFields from '@/components/CatalogFields'
import {
  catalogFields,
  draftFromRecord,
  type CatalogDraft,
  type CatalogRecord,
} from '@/lib/catalogForm'
import { displayName } from '@/lib/seo/alt'
import { IMAGE_FILE_ACCEPT } from '@/lib/validation'
import { loginHrefHere } from '@/lib/loginHref'
import { ADMIN_RESOURCES, type FieldSpec } from '@/lib/admin/resources'
import { apiErrorMessage } from '@/lib/apiError'

/**
 * A lab's fields, from the allowlist its edit route and admin both use, so
 * the form cannot offer a field the route would refuse.
 */
const LAB_FIELDS = Object.entries(ADMIN_RESOURCES.labs.editable as Record<string, FieldSpec>)

/** A lab as the form holds it: every field as text, a list comma separated. */
function labDraft(record: CatalogRecord): Record<string, string> {
  return Object.fromEntries(LAB_FIELDS.map(([field]) => {
    const value = record[field]
    return [field, Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : '']
  }))
}


type SuggestEditModalProps = {
  type: 'camera' | 'filmstock' | 'lab'
  /**
   * The record itself, rather than a field at a time.
   *
   * Every value used to arrive as its own prop, be rebuilt into a draft in a
   * second list, and be compared in a third that had to spell each field the
   * way the server does. Adding a control meant editing five lists and a
   * dependency array, and missing one of them left a field that never
   * pre-filled or never submitted.
   */
  record: CatalogRecord
  /** Only when it has been approved, which is the page's own rule. */
  currentImage: string | null
  onClose: () => void
}

export default function SuggestEditModal({
  type,
  record,
  currentImage,
  onClose
}: SuggestEditModalProps) {
  const kind = type === 'camera' ? 'camera' : 'film'
  const id = record.id
  const name = record.name
  const { data: session, status } = useSession()
  const router = useRouter()
  const { toast } = useToast()
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  /** Why the last Submit was refused, by this form or by the server. */
  const [problem, setProblem] = useState<string | null>(null)

  const fieldId = useId()

  /**
   * The record as it stands, and the same shape the add dialog holds.
   *
   * Kept beside the working copy so a change is a comparison rather than a
   * truthiness test. Asking "is this field filled in" instead proposed every
   * already-populated field as an edit, so correcting a description sent a
   * reviewer five fields nobody had touched.
   */
  const initial = useMemo<CatalogDraft>(() => draftFromRecord(kind, record), [kind, record])

  const [draft, setDraft] = useState<CatalogDraft>(initial)

  // A lab's form is its own fields; the rest of the dialog is the same.
  const isLab = type === 'lab'
  const labInitial = useMemo(() => labDraft(record), [record])
  const [labValues, setLabValues] = useState(labInitial)

  /**
   * Closing with changes asks first. Escape or a stray tap on the backdrop
   * otherwise threw away a description somebody had spent ten minutes on.
   */
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const dirty = Boolean(imageFile) || (isLab
    ? JSON.stringify(labValues) !== JSON.stringify(labInitial)
    : JSON.stringify(draft) !== JSON.stringify(initial))
  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose())

  // Released when it is replaced and when the dialog closes, as NewItemModal
  // already does. Without it every picture chosen here stayed in memory for
  // the life of the page.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  // The sign-in prompt stands in for the whole form, so only one of these two
  // dialogs is ever on screen and the other is not mounted at all. Not while
  // the session is still loading, when a signed-in reader would see it flash.
  if (!session && status !== 'loading') {
    return (
      <Modal open onClose={onClose} size="md" title="Sign in to suggest an edit">
        <div className="p-4 md:p-6">
          <p className="text-sm text-neutral-400">
            Every edit is reviewed before it goes live, so it needs an account.
          </p>
        </div>
        <ModalFooter>
          <Button onClick={onClose} variant="secondary">Cancel</Button>
          <Button onClick={() => router.push(loginHrefHere())}>Sign in</Button>
        </ModalFooter>
      </Modal>
    )
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setImageFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  /**
   * A lab's changed fields, as JSON to the lab's edit route, which queues a
   * revision or, for an admin, applies it, as the camera and film routes do.
   * An emptied field is sent empty, a proposal to clear it.
   */
  const submitLab = async () => {
    setProblem(null)
    if (!labValues.name?.trim()) {
      setProblem('Give this a name')
      return
    }
    const changed = Object.fromEntries(
      LAB_FIELDS
        .filter(([field]) => labValues[field].trim() !== labInitial[field].trim())
        .map(([field]) => [field, labValues[field].trim()])
    )
    if (Object.keys(changed).length === 0) {
      setProblem('Nothing has changed yet')
      return
    }
    setUploading(true)
    try {
      const res = await fetch(`/api/labs/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changed),
      })
      await finish(res)
    } catch {
      setProblem('Could not reach the server. Your edit is still here.')
      setUploading(false)
    }
  }

  /**
   * The answer to either submit. The refusal is said in the dialog, above
   * the button, where the edit still is. Busy stays on through success, so a
   * second tap cannot send it twice while the dialog closes.
   */
  const finish = async (res: Response) => {
    if (!res.ok) {
      setProblem(await apiErrorMessage(res, 'Could not send your edit'))
      setUploading(false)
      return
    }
    const data = (await res.json().catch(() => null)) as { message?: unknown } | null
    toast(typeof data?.message === 'string' && data.message ? data.message : 'Edit sent for review', 'success')
    onClose()
    router.refresh()
  }

  const handleSubmit = async () => {
    if (isLab) return submitLab()
    // Checked first, so somebody who picked Other and left the box empty is
    // told that rather than "make some changes".
    setProblem(null)
    if (draft.format.split(',').map(f => f.trim()).includes('Other') && !draft.customFormat.trim()) {
      setProblem('Name the format you picked Other for')
      return
    }

    if (!draft.name.trim()) {
      // Emptying the name would leave the record with nothing to be called and
      // no slug to live at, so it is refused here rather than at the database.
      setProblem('Give this a name')
      return
    }

    /**
     * Every field against the value the dialog opened with, both sides built
     * by the same function.
     *
     * The handler treats each field it receives as a proposed edit, so an
     * unchanged one becomes a no-op sitting in front of a reviewer. Comparing
     * the two maps rather than field by field is what lets a control that has
     * been emptied be told from one nobody touched: the key is sent with an
     * empty value, and the endpoint reads that as a proposal to clear it. A
     * contributor could previously set a wrong year and never remove it.
     */
    const proposed = catalogFields(kind, draft)
    if (proposed.errors.length > 0) {
      setProblem(proposed.errors[0])
      return
    }
    const before = catalogFields(kind, initial).fields
    const changed = Object.entries(proposed.fields)
      .filter(([field, value]) => value !== (before[field] ?? ''))

    const descriptionChanged = draft.description.trim() !== initial.description.trim()

    if (!imageFile && !descriptionChanged && changed.length === 0) {
      setProblem('Nothing has changed yet')
      return
    }

    setUploading(true)
    try {
      const formData = new FormData()
      if (imageFile) {
        formData.append('image', imageFile)
      }
      formData.append('description', draft.description)
      for (const [key, value] of changed) formData.append(key, value)

      const endpoint = type === 'camera' ? `/api/cameras/${id}/image` : `/api/filmstocks/${id}/image`
      const res = await fetch(endpoint, {
        method: 'POST',
        body: formData
      })
      if (res.status === 413) {
        setProblem('That image is too large. The limit is 10 MB.')
        setUploading(false)
        return
      }
      await finish(res)
    } catch {
      setProblem('Could not reach the server. Your edit is still here.')
      setUploading(false)
    }
  }

  return (
    <>
    <Modal
      open
      onClose={requestClose}
      busy={uploading || confirmDiscard}
      size="lg"
      title="Suggest an edit"
      description={displayName({
        name,
        brand: typeof record.brand === 'string' ? record.brand : null,
        manufacturer: typeof record.manufacturer === 'string' ? record.manufacturer : null,
      }) ?? name}
    >
      <div className="p-4 md:p-6 space-y-4 md:space-y-6">
          {isLab ? (
            LAB_FIELDS.map(([field, spec]) => {
              const inputId = `${fieldId}-${field}`
              const props = {
                id: inputId,
                value: labValues[field],
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                  setLabValues(v => ({ ...v, [field]: e.target.value })),
                disabled: uploading,
                maxLength: spec.maxLength,
                counter: true,
                'aria-describedby': spec.help ? `${inputId}-help` : undefined,
              }
              return (
                <div key={field}>
                  <FieldLabel htmlFor={inputId} required={spec.required}>{spec.label}</FieldLabel>
                  {spec.kind === 'longtext'
                    ? <FieldTextarea rows={5} {...props} />
                    : <FieldInput type={field === 'website' ? 'url' : 'text'} inputMode={field === 'website' ? 'url' : undefined} autoComplete="off" {...props} />}
                  {spec.help && <FieldHint id={`${inputId}-help`}>{spec.help}</FieldHint>}
                </div>
              )
            })
          ) : (
            <CatalogFields
              type={kind}
              draft={draft}
              onChange={patch => setDraft(d => ({ ...d, ...patch }))}
              disabled={uploading}
              idPrefix={fieldId}
              showRenameNote
            />
          )}

          {/* Picker first, then what you chose, matching the add dialog. The
              two forms share every other field and reordered only here, so
              adding a camera and then correcting it met the same step twice
              in two places. */}
          {!isLab && <>
          <div>
            <FieldLabel htmlFor={`${fieldId}-image`}>
              {currentImage ? 'Replace the photo' : `Photo of the ${type === 'camera' ? 'camera' : 'film'}`}
            </FieldLabel>
            <input
              id={`${fieldId}-image`}
              type="file"
              accept={IMAGE_FILE_ACCEPT}
              onChange={handleFileSelect}
              disabled={uploading}
              className="block w-full text-sm text-neutral-400
                file:mr-3 file:py-2 file:px-3
                file:border-0 file:text-sm file:font-medium
                file:bg-neutral-800 file:text-white
                hover:file:bg-neutral-700
                disabled:opacity-50"
            />
            <FieldHint>The product itself, not a photo taken with it. A plain background works best.</FieldHint>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {currentImage && (
              <div>
                <FieldCaption>Current image</FieldCaption>
                <div className="relative aspect-square w-full max-w-[200px] bg-neutral-800">
                  <Image src={currentImage} alt={name} fill className="object-contain" sizes="200px" />
                </div>
              </div>
            )}
            {previewUrl && (
              <div>
                <FieldCaption>Replacement</FieldCaption>
                <div className="relative aspect-square w-full max-w-[200px] bg-neutral-800">
                  <Image src={previewUrl} alt="" fill className="object-contain" sizes="200px" />
                </div>
              </div>
            )}
          </div>
          </>}

          {/* Beside the button that raised it, rather than in a toast over a
              dialog that may be scrolled away from the field in question. */}
          {problem && <Alert>{problem}</Alert>}
      </div>
      <ModalFooter>
        <Button onClick={requestClose} disabled={uploading} variant="secondary">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={uploading}>
          {uploading ? 'Sending…' : 'Send for review'}
        </Button>
      </ModalFooter>
    </Modal>
    <ConfirmDialog
      open={confirmDiscard}
      title="Discard this edit?"
      confirmLabel="Discard edit"
      onConfirm={onClose}
      onClose={() => setConfirmDiscard(false)}
    >
      What you changed here has not been sent.
    </ConfirmDialog>
    </>
  )
}
