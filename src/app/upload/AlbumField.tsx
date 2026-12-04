'use client'

import { useId, type RefObject } from 'react'
import { FieldCounter, FieldError, fieldClass } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import SectionError from '@/components/ui/SectionError'
import VisibilityToggle from '@/components/ui/VisibilityToggle'
import { ALBUM_NAME_MAX } from '@/lib/validation'
import { NEW_ALBUM, type Album, type AlbumChoice } from './types'

/**
 * Where the photos go besides the owner's own page: no album, a new one, or
 * one they already have.
 *
 * One field. It was a checkbox that revealed a select whose first option
 * made a new album, so putting photos in an album took a tick and then a
 * choice, and an album asked for with no name looked the same as none.
 */
export default function AlbumField({
  choice,
  onChoice,
  albums,
  albumsFailed,
  onRetryAlbums,
  name,
  onName,
  nameMissing,
  nameRef,
  isPublic,
  onPublic,
  disabled,
}: {
  choice: AlbumChoice
  onChoice: (choice: AlbumChoice) => void
  /** Null while loading. */
  albums: Album[] | null
  albumsFailed: boolean
  onRetryAlbums: () => void
  name: string
  onName: (name: string) => void
  /** Publish was pressed with a new album and no name for it. */
  nameMissing: boolean
  nameRef: RefObject<HTMLInputElement | null>
  isPublic: boolean
  onPublic: (isPublic: boolean) => void
  disabled: boolean
}) {
  const fid = useId()
  return (
    <div className="space-y-5">
      <div>
        <FieldLabel htmlFor={`${fid}-album`} optional>Add to album</FieldLabel>
        <select
          id={`${fid}-album`}
          value={choice}
          onChange={e => onChoice(e.target.value)}
          disabled={disabled}
          className={fieldClass}
        >
          <option value="">No album</option>
          <option value={NEW_ALBUM}>New album</option>
          {albums && albums.length > 0 && (
            <optgroup label="Your albums">
              {albums.map(album => (
                <option key={album.id} value={album.id}>{album.name}</option>
              ))}
            </optgroup>
          )}
        </select>
        {/* Said, with a way to ask again: a failed load used to look the
            same as having no albums. A new album can still be made. */}
        {albumsFailed && (
          <SectionError
            message="Your albums could not be loaded."
            onRetry={onRetryAlbums}
            className="mt-3 border border-neutral-800 px-4 py-4"
          />
        )}
      </div>

      {choice === NEW_ALBUM && (
        <>
          <div>
            <FieldLabel htmlFor={`${fid}-album-name`} required>Album name</FieldLabel>
            {/* A plain input: the page focuses it when the name is missing. */}
            <input
              ref={nameRef}
              id={`${fid}-album-name`}
              type="text"
              value={name}
              onChange={e => onName(e.target.value)}
              placeholder="e.g. Lisbon, or street portraits"
              maxLength={ALBUM_NAME_MAX}
              aria-invalid={nameMissing || undefined}
              aria-describedby={nameMissing ? `${fid}-album-name-error` : undefined}
              className={fieldClass}
            />
            <FieldCounter length={name.length} max={ALBUM_NAME_MAX} />
            {nameMissing && <FieldError id={`${fid}-album-name-error`}>Name the album, or choose No album.</FieldError>}
          </div>
          {/* The same control and the same sentence as the other album forms. */}
          <VisibilityToggle
            value={isPublic ? 'PUBLIC' : 'PRIVATE'}
            onChange={next => onPublic(next === 'PUBLIC')}
            label="Who can see this album"
            hint={isPublic ? 'Anyone can find this album on AvoidXray.' : 'Only you can see this album.'}
          />
        </>
      )}
    </div>
  )
}
