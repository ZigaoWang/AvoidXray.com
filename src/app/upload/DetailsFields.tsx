'use client'

import { useId } from 'react'
import Combobox from '@/components/Combobox'
import type { CameraOption } from '@/components/useCatalog'
import { FieldInput, fieldClass } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import SectionError from '@/components/ui/SectionError'
import VisibilityToggle from '@/components/ui/VisibilityToggle'
import type { FilmStockOption } from '@/lib/filmSearch'
import { formatCaptureDate } from '@/lib/formatDate'
import { VALIDATION_LIMITS } from '@/lib/validation'
import type { PhotoMeta } from './types'

/**
 * The details a photo publishes with: caption, date, camera, film and who can
 * see it. One set of fields for two jobs, so they cannot drift apart: the
 * roll's details, which every photo uses, and the details of the selected
 * photos, where a field left alone keeps using the roll's.
 *
 * Drawn in the page's panel and, on a phone, in the dialog that edits a
 * selection.
 */
export default function DetailsFields({
  scope,
  count = 0,
  meta,
  mixed,
  roll,
  onChange,
  cameras,
  films,
  gearFailed,
  onRetryGear,
  onAddNew,
}: {
  /** `roll`: every photo. `photos`: the selected ones only. */
  scope: 'roll' | 'photos'
  /** How many photos these details are for. */
  count?: number
  /** What the fields show: the roll's details, or what the selected photos share. */
  meta: PhotoMeta
  /** Fields the selected photos disagree on, so an empty field can say so. */
  mixed: ReadonlySet<string>
  /** The roll's details, which a selected photo's empty field falls back to. */
  roll: PhotoMeta
  onChange: (patch: Partial<PhotoMeta>) => void
  /** Null while loading. */
  cameras: CameraOption[] | null
  films: FilmStockOption[] | null
  gearFailed: boolean
  onRetryGear: () => void
  onAddNew: (type: 'camera' | 'film', typed: string) => void
}) {
  const fid = useId()
  const own = scope === 'photos'
  const loadingGear = !gearFailed && (cameras === null || films === null)

  /** What an empty field stands for. Never the field's name: the label says that. */
  const emptyMeans = (field: keyof PhotoMeta, otherwise?: string) =>
    mixed.has(field) ? 'Mixed' : own && roll[field] ? 'Same as the roll' : otherwise

  return (
    <div className="space-y-5">
      <div>
        <FieldLabel htmlFor={`${fid}-caption`}>Caption</FieldLabel>
        <FieldInput
          id={`${fid}-caption`}
          type="text"
          value={meta.caption}
          onChange={e => onChange({ caption: e.target.value })}
          placeholder={emptyMeans('caption')}
          maxLength={VALIDATION_LIMITS.MAX_CAPTION_LENGTH}
          counter
        />
      </div>

      <div>
        {/* What an empty date falls back to is said in the label: a date
            input never draws a placeholder. */}
        <FieldLabel
          htmlFor={`${fid}-taken-date`}
          hint={
            mixed.has('takenDate')
              ? '(mixed)'
              : own && roll.takenDate
                ? `(roll: ${formatCaptureDate(roll.takenDate)})`
                : undefined
          }
        >
          Date taken
        </FieldLabel>
        <input
          id={`${fid}-taken-date`}
          type="date"
          value={meta.takenDate}
          onChange={e => onChange({ takenDate: e.target.value })}
          className={fieldClass}
        />
      </div>

      {gearFailed ? (
        <SectionError
          message="Cameras and films could not be loaded."
          onRetry={onRetryGear}
          className="border border-neutral-800 px-4 py-5"
        />
      ) : (
        <>
          <Combobox
            options={cameras ?? []}
            value={meta.cameraId}
            onChange={id => {
              const camera = cameras?.find(c => c.id === id)
              onChange({
                cameraId: id,
                ...(camera?.defaultFilmStockId && { filmStockId: camera.defaultFilmStockId }),
              })
            }}
            placeholder={loadingGear ? 'Loading…' : emptyMeans('cameraId', 'Search…')}
            label="Camera"
            disabled={loadingGear}
            onAddNewClick={typed => onAddNew('camera', typed)}
          />
          <Combobox
            options={films ?? []}
            value={meta.filmStockId}
            onChange={id => onChange({ filmStockId: id })}
            placeholder={loadingGear ? 'Loading…' : emptyMeans('filmStockId', 'Search…')}
            label="Film"
            disabled={loadingGear}
            onAddNewClick={typed => onAddNew('film', typed)}
          />
        </>
      )}

      {/* Decided before publishing rather than after, so a photo never goes
          public on its way to being made private. A selected photo can follow
          the roll. */}
      <VisibilityToggle
        value={meta.visibility}
        onChange={visibility => onChange({ visibility })}
        allowInherit={own}
        inheritedValue={roll.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC'}
        label={count === 1 ? 'Who can see this photo' : 'Who can see these photos'}
        hint={
          mixed.has('visibility')
            ? 'Mixed. Choose one to set it for all of them.'
            : own && meta.visibility === ''
              ? `Same as the roll: ${roll.visibility === 'PRIVATE' ? 'private' : 'public'}.`
              : undefined
        }
      />
    </div>
  )
}
