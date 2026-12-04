'use client'

import { useId, type ReactNode, type RefObject } from 'react'
import AlbumPhotoPicker, { type PickerPhoto } from '@/components/AlbumPhotoPicker'
import AlbumSaveBar from '@/components/AlbumSaveBar'
import Alert from '@/components/ui/Alert'
import Button, { ButtonLink } from '@/components/ui/Button'
import { FieldCounter, FieldError, FieldTextarea, fieldClass } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import SectionHeader from '@/components/ui/SectionHeader'
import VisibilityToggle from '@/components/ui/VisibilityToggle'
import { ALBUM_DESCRIPTION_MAX, ALBUM_NAME_MAX } from '@/lib/validation'

/** Everything an album form holds. `photoIds` is the album in its own order. */
export interface AlbumValues {
  name: string
  description: string
  isPublic: boolean
  photoIds: string[]
}

/** Whether two sets of values would save the same album. */
export function sameAlbum(a: AlbumValues, b: AlbumValues) {
  return a.name.trim() === b.name.trim()
    && a.description.trim() === b.description.trim()
    && a.isPublic === b.isPublic
    && a.photoIds.length === b.photoIds.length
    && a.photoIds.every((id, i) => id === b.photoIds[i])
}

/**
 * The album form, for a new album and for an existing one: the details in a
 * panel, the photos beside it, and one Save for all of it, the photo order
 * included.
 *
 * The Save is drawn once at any width. From lg it is in the panel, which
 * stays in view beside the photos. Below lg the panel is above the photos, so
 * the Save moves to a bar at the foot of the screen (AlbumSaveBar).
 */
export default function AlbumForm({
  values,
  onChange,
  pinned,
  startOn,
  saveLabel,
  busyLabel,
  saving,
  canSave = true,
  nameError,
  nameRef,
  error,
  cancelHref,
  onSave,
  danger,
}: {
  values: AlbumValues
  onChange: (part: Partial<AlbumValues>) => void
  /** The album's current members with their thumbnails, when it has any. */
  pinned?: PickerPhoto[]
  startOn: 'album' | 'all'
  saveLabel: string
  busyLabel: string
  saving: boolean
  /** False while an existing album has no unsaved change. */
  canSave?: boolean
  nameError: string | null
  nameRef: RefObject<HTMLInputElement | null>
  /** Why the last save failed. */
  error: string | null
  cancelHref: string
  onSave: () => void
  /** Set apart at the foot of the panel: deleting the album. */
  danger?: ReactNode
}) {
  const fid = useId()
  const count = values.photoIds.length

  return (
    <>
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-1">
          {/* Clear of the 64px sticky header, so the form does not slide
              under it as the photos scroll. */}
          <div className="space-y-5 border border-neutral-800 bg-neutral-900/50 p-5 lg:sticky lg:top-[calc(4rem+1.5rem+env(safe-area-inset-top))]">
            <div>
              <FieldLabel htmlFor={`${fid}-name`} required>Album name</FieldLabel>
              <input
                id={`${fid}-name`}
                type="text"
                ref={nameRef}
                value={values.name}
                maxLength={ALBUM_NAME_MAX}
                autoComplete="off"
                onChange={e => onChange({ name: e.target.value })}
                placeholder="e.g. Lisbon, or street portraits"
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? `${fid}-name-error` : undefined}
                className={fieldClass}
              />
              <FieldCounter length={values.name.length} max={ALBUM_NAME_MAX} />
              {nameError && <FieldError id={`${fid}-name-error`}>{nameError}</FieldError>}
            </div>

            <div>
              <FieldLabel htmlFor={`${fid}-description`} optional>Description</FieldLabel>
              <FieldTextarea
                id={`${fid}-description`}
                value={values.description}
                maxLength={ALBUM_DESCRIPTION_MAX}
                counter
                onChange={e => onChange({ description: e.target.value })}
                rows={3}
              />
            </div>

            {/* An album is public or private the same way a photo is, so it
                uses the same control. The album API stores a boolean. */}
            <VisibilityToggle
              value={values.isPublic ? 'PUBLIC' : 'PRIVATE'}
              onChange={next => onChange({ isPublic: next === 'PUBLIC' })}
              label="Who can see this album"
              hint={values.isPublic ? 'Anyone can find this album on AvoidXray.' : 'Only you can see this album.'}
              disabled={saving}
            />

            {/* From lg only. Below it the same Save is the bar at the foot of
                the screen, so there is never a second one. */}
            <div className="hidden space-y-3 border-t border-neutral-800 pt-4 lg:block">
              {error && <Alert>{error}</Alert>}
              <Button onClick={onSave} disabled={saving || !canSave} fullWidth>
                {saving ? busyLabel : saveLabel}
              </Button>
              <ButtonLink href={cancelHref} variant="ghost" fullWidth>
                Cancel
              </ButtonLink>
            </div>

            {danger && <div className="border-t border-neutral-800 pt-4">{danger}</div>}
          </div>
        </div>

        <div className="lg:col-span-2">
          <SectionHeader title="Photos" className="mb-4" />
          <AlbumPhotoPicker
            photoIds={values.photoIds}
            onChange={photoIds => onChange({ photoIds })}
            pinned={pinned}
            startOn={startOn}
          />
        </div>
      </div>

      <AlbumSaveBar
        photoCount={count}
        label={saveLabel}
        busyLabel={busyLabel}
        busy={saving}
        disabled={!canSave}
        error={error}
        cancelHref={cancelHref}
        onSave={onSave}
      />
    </>
  )
}
