'use client'

import { useState, useMemo } from 'react'
import Image from 'next/image'
import { FieldInput, FieldTextarea } from '@/components/ui/Field'
import FieldLabel, { FieldCaption } from '@/components/ui/FieldLabel'
import Button from '@/components/ui/Button'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Badge from '@/components/ui/Badge'
import SectionHeader from '@/components/ui/SectionHeader'
import { formatDate } from '@/lib/formatDate'
import { ADMIN_RESOURCES, CATALOG_RESOURCE, displayValue, type ResourceSpec } from '@/lib/admin/resources'

export type Submission = {
  submissionId: string
  id: string
  name: string
  brand: string | null
  resourceType: 'camera' | 'filmstock'
  originalImage: string | null
  originalData: Record<string, unknown>
  proposedImage: string | null
  proposedData: Record<string, unknown>
  submittedBy: string
  submitterName: string
  submittedAt: string
}

type Props = {
  submission: Submission
  onClose: () => void
  /** Each resolves true once the decision has landed. */
  onApprove: (editedData?: Record<string, unknown>) => Promise<boolean>
  onReject: () => Promise<boolean>
  /**
   * Which decision is running, not merely that one is.
   *
   * A single boolean lit both buttons: Approve read "Approving…" while Reject
   * beside it read "Rejecting…", so for the length of the request the screen
   * claimed it was doing two opposite things to somebody's submission.
   */
  processing: 'approve' | 'reject' | null
}

// Add cache-busting to image URL to prevent stale images
function getCacheBustedUrl(url: string | null): string | null {
  if (!url) return null
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}t=${Date.now()}`
}

export default function ModerationDetailModal({
  submission,
  onClose,
  onApprove,
  onReject,
  processing
}: Props) {
  // The edit form starts from the proposed data and diverges as the reviewer
  // types, so it is state rather than a derived value. Resetting it in an
  // effect rendered the previous submission's values for one frame when the
  // modal was reused; adjusting during render swaps them in the same pass.
  const [editedData, setEditedData] = useState<Record<string, unknown>>(
    () => submission.proposedData || {}
  )
  const [loadedFrom, setLoadedFrom] = useState(submission.proposedData)
  // Rejecting deletes the contributor's file, so it asks first, as every other
  // destructive action here does. It used to run on one click.
  const [confirmingReject, setConfirmingReject] = useState(false)

  if (submission.proposedData !== loadedFrom) {
    setLoadedFrom(submission.proposedData)
    setEditedData(submission.proposedData || {})
  }

  // Calculate what actually changed
  const { hasImageChange, dataChanges, allChanges } = useMemo(() => {
    const changes: string[] = []

    // Check if image actually changed (proposedImage exists AND is different from original)
    const imageChanged = !!(submission.proposedImage && submission.proposedImage !== submission.originalImage)
    if (imageChanged) {
      changes.push('image')
    }

    const dataFields: string[] = []
    Object.keys(submission.proposedData || {}).forEach(key => {
      const oldValue = submission.originalData?.[key]
      const newValue = submission.proposedData?.[key]
      // Only count as changed if new value exists and is different
      if (newValue !== undefined && newValue !== null && newValue !== '' && oldValue !== newValue) {
        changes.push(key)
        dataFields.push(key)
      }
    })

    return {
      hasImageChange: imageChanged,
      dataChanges: dataFields,
      allChanges: changes
    }
  }, [submission])

  // Cache-busted URLs for images
  const originalImageUrl = useMemo(() => getCacheBustedUrl(submission.originalImage), [submission.originalImage])
  const proposedImageUrl = useMemo(() => getCacheBustedUrl(submission.proposedImage), [submission.proposedImage])

  const handleFieldChange = (field: string, value: string) => {
    setEditedData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleApprove = () => {
    // Only send fields that were actually in proposedData
    const finalData: Record<string, unknown> = {}
    Object.keys(submission.proposedData || {}).forEach(key => {
      finalData[key] = editedData[key] !== undefined ? editedData[key] : submission.proposedData[key]
    })
    onApprove(finalData)
  }

  // Get all unique field keys from both original and proposed data
  const allFields = useMemo(() => {
    return Array.from(new Set([
      ...Object.keys(submission.originalData || {}),
      ...Object.keys(submission.proposedData || {})
    ]))
  }, [submission.originalData, submission.proposedData])

  /*
    The words the contributor was shown, not the column behind them.

    Every field here was named once in resources.ts — the same declaration the
    suggest-edit form, the create routes and the approval path read — so a
    reviewer decides about "Max aperture, wide" and approves it into a page
    that calls it that too, instead of weighing an `apertureMaxWide` nobody
    outside the schema has ever seen.

    A key the declaration does not carry falls back to itself. A column since
    retired still sits in some pending submission's JSON, and a field that
    renders as nothing is a field the reviewer cannot judge.
  */
  const spec: ResourceSpec = ADMIN_RESOURCES[CATALOG_RESOURCE[submission.resourceType]]
  const fieldLabel = (key: string) => spec.editable[key]?.label ?? key

  return (
    // The queue mounts this only for the submission being reviewed, so it is
    // open for as long as it exists. Every way out is held shut while a
    // decision is in flight, the same way the action buttons are disabled: the
    // modal is the only thing reporting that the approve or reject is still
    // running.
    <>
    <Modal
      open
      onClose={onClose}
      busy={processing !== null || confirmingReject}
      size="xl"
      title={submission.name}
      description={
        <>
          {submission.brand && <p>{submission.brand}</p>}
          <p className="mt-1">
            Submitted by @{submission.submitterName} · {formatDate(submission.submittedAt)}
          </p>
        </>
      }
    >
      {/* Changes Summary */}
      <div className="border-b border-neutral-800 p-6">
        <FieldCaption>Requested changes</FieldCaption>
        {allChanges.length === 0 ? (
          <p className="text-neutral-500 text-sm">No changes</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {hasImageChange && (
              <Badge tone="info">New image</Badge>
            )}
            {dataChanges.map(field => (
              <Badge key={field} tone="warning">{fieldLabel(field)}</Badge>
            ))}
          </div>
        )}
      </div>

      {/* Before/After Comparison */}
      <div className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* BEFORE */}
          <div className="space-y-4">
            <SectionHeader title="Current" className="mb-0" />

            <div>
              <FieldCaption>Image</FieldCaption>
              {originalImageUrl ? (
                <div className="relative aspect-square bg-neutral-800 border border-neutral-700">
                  <Image
                    src={originalImageUrl}
                    alt="Current image"
                    fill
                    className="object-contain"
                    unoptimized
                  sizes="(max-width: 768px) 100vw, 50vw" />
                </div>
              ) : (
                <div className="aspect-square bg-neutral-800 border border-neutral-700 flex items-center justify-center">
                  <span className="text-neutral-500">No image</span>
                </div>
              )}
            </div>

            {/* Data Fields */}
            <div className="space-y-3">
              {allFields.map(key => {
                const value = submission.originalData?.[key]
                return (
                  <div key={key} className="border-b border-neutral-800 pb-2">
                    <FieldCaption className="mb-1">{fieldLabel(key)}</FieldCaption>
                    <div className="text-neutral-400">
                      {value !== undefined && value !== null && value !== ''
                        ? displayValue(key, value)
                        : <span className="text-neutral-500">Empty</span>
                      }
                    </div>
                  </div>
                )
              })}
              {allFields.length === 0 && (
                <div className="text-neutral-500">No data</div>
              )}
            </div>
          </div>

          {/* AFTER (EDITABLE) */}
          <div className="space-y-4">
            <SectionHeader title="Proposed" className="mb-0" />

            {Object.keys(submission.proposedData || {}).length === 0 && (
              <p className="text-sm text-neutral-500">
                Only the image is proposed. Field edits are reviewed under Proposed changes.
              </p>
            )}

            <div>
              <FieldCaption>
                Image{hasImageChange && <span className="ml-1.5 text-warning-light">Changed</span>}
              </FieldCaption>
              {hasImageChange && proposedImageUrl ? (
                <div className="relative aspect-square bg-neutral-800 border border-warning">
                  <Image
                    src={proposedImageUrl}
                    alt="Proposed image"
                    fill
                    className="object-contain"
                    unoptimized
                  sizes="(max-width: 768px) 100vw, 50vw" />
                </div>
              ) : originalImageUrl ? (
                <div className="relative aspect-square bg-neutral-800 border border-neutral-700">
                  <Image
                    src={originalImageUrl}
                    alt="Current image, unchanged"
                    fill
                    className="object-contain"
                    unoptimized
                  sizes="(max-width: 768px) 100vw, 50vw" />
                </div>
              ) : (
                <div className="aspect-square bg-neutral-800 border border-neutral-700 flex items-center justify-center">
                  <span className="text-neutral-500">No image</span>
                </div>
              )}
            </div>

            {/* Editable Data Fields */}
            <div className="space-y-3">
              {allFields.map(key => {
                const oldValue = submission.originalData?.[key]
                const newValue = submission.proposedData?.[key]
                const hasChanged = oldValue !== newValue && newValue !== undefined && newValue !== null && newValue !== ''
                const currentValue = editedData[key] !== undefined
                  ? editedData[key]
                  : (newValue !== undefined ? newValue : oldValue)

                // Only a field this submission proposes can be saved.
                // Approving sends the proposed keys, so anything typed into
                // the rest was discarded without a word, and an image-only
                // submission proposes nothing at all, which is now every new
                // one. Writing them back is not the fix either: originalData
                // holds display-formatted values, and "C-41" or "Point &
                // shoot" is not what those columns take.
                if (!(key in (submission.proposedData || {}))) {
                  return (
                    <div key={key} className="border-b border-neutral-800 pb-3">
                      <FieldCaption className="mb-1">{fieldLabel(key)}</FieldCaption>
                      <div className="text-neutral-500">
                        {oldValue !== undefined && oldValue !== null && oldValue !== ''
                          ? displayValue(key, oldValue)
                          : <span className="text-neutral-500">Empty</span>}
                      </div>
                    </div>
                  )
                }

                return (
                  <div key={key} className={`border-b pb-3 ${hasChanged ? 'border-warning' : 'border-neutral-800'}`}>
                    <FieldLabel htmlFor={`field-${key}`}>
                      {fieldLabel(key)}
                      {hasChanged && <span className="ml-1.5 text-warning-light">Changed</span>}
                    </FieldLabel>

                    {/*
                      The box holds what will be written, so an enum member
                      stays as the column spells it. The readable form is
                      beside it in Before and under it in Original; putting
                      "Program" in here would mean translating it back on
                      approve, and the only thing that knows the mapping is
                      one direction of VALUE_LABELS.
                    */}
                    {key === 'description' ? (
                      <FieldTextarea
                        id={`field-${key}`}
                        value={currentValue !== undefined && currentValue !== null ? String(currentValue) : ''}
                        onChange={(e) => handleFieldChange(key, e.target.value)}
                        disabled={processing !== null}
                        maxLength={spec.editable[key]?.maxLength}
                        counter
                        rows={3}
                      />
                    ) : (
                      <FieldInput
                        id={`field-${key}`}
                        type={key === 'year' || key === 'iso' ? 'number' : 'text'}
                        inputMode={key === 'year' || key === 'iso' ? 'numeric' : undefined}
                        value={currentValue !== undefined && currentValue !== null ? String(currentValue) : ''}
                        onChange={(e) => handleFieldChange(key, e.target.value)}
                        disabled={processing !== null}
                        maxLength={spec.editable[key]?.maxLength}
                      />
                    )}

                    {hasChanged && oldValue !== undefined && oldValue !== null && oldValue !== '' && (
                      <div className="text-xs text-neutral-500 mt-1">
                        Original: <span className="line-through">{displayValue(key, oldValue)}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Sticky against the panel's own scroll area, so the decision stays
          reachable however long the comparison above runs. */}
      <div className="sticky bottom-0 bg-neutral-900">
        <ModalFooter>
          <Button onClick={onClose} disabled={processing !== null} variant="secondary">
            Cancel
          </Button>
          <Button onClick={() => setConfirmingReject(true)} disabled={processing !== null} variant="destructive">
            Reject
          </Button>
          <Button onClick={handleApprove} disabled={processing !== null}>
            {processing === 'approve' ? 'Approving…' : 'Approve'}
          </Button>
        </ModalFooter>
      </div>
    </Modal>

    <ConfirmDialog
      open={confirmingReject}
      title="Reject this submission?"
      confirmLabel="Reject submission"
      busyLabel="Rejecting…"
      onConfirm={async () => {
        // Closed by the queue on success, which unmounts this; left open with
        // the toast on failure.
        if (!(await onReject())) setConfirmingReject(false)
      }}
      onClose={() => setConfirmingReject(false)}
    >
      {submission.proposedImage
        ? `The proposed image is deleted from storage. ${submission.name} keeps its current image and details.`
        : `${submission.name} keeps its current details.`}
    </ConfirmDialog>
    </>
  )
}
