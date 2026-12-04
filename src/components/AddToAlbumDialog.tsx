'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldCounter, FieldError, fieldClass } from '@/components/ui/Field'
import SectionError from '@/components/ui/SectionError'
import { Bar } from '@/components/ui/Skeleton'
import VisibilityToggle from '@/components/ui/VisibilityToggle'
import { useToast } from '@/components/ui/Toast'
import { focusRingInset } from '@/components/ui/focus'
import { apiErrorMessage } from '@/lib/apiError'
import { MAX_ALBUM_PHOTO_IDS } from '@/lib/albumLimits'
import { plural } from '@/lib/plural'
import { ALBUM_NAME_MAX } from '@/lib/validation'

/**
 * Adding photos to an album from wherever they are being looked at: one
 * photo's page, or a selection in Your photos.
 *
 * A tap on an album adds the photos at once. A new album is named in the
 * same dialog and created with its first photos, so a failure cannot leave an
 * empty album behind.
 */

/**
 * How many ids one album request may carry, which is what the endpoints cap
 * at. A larger selection goes in several requests and is not cut short.
 */
const ALBUM_CHUNK = MAX_ALBUM_PHOTO_IDS

type MyAlbum = { id: string; name: string; public: boolean; _count?: { photos: number } }

export default function AddToAlbumDialog({
  open,
  onClose,
  photoIds,
  /** Albums these photos are already in, offered as done and not hidden. */
  memberAlbumIds = [],
  onAdded,
}: {
  open: boolean
  onClose: () => void
  photoIds: string[]
  memberAlbumIds?: string[]
  /** Called once the photos are in, with the album's name. */
  onAdded?: (albumName: string) => void
}) {
  const fid = useId()
  const router = useRouter()
  const { toast } = useToast()

  const [albums, setAlbums] = useState<MyAlbum[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  /** The album being added to, or 'new' while one is created. */
  const [busy, setBusy] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [newPublic, setNewPublic] = useState(false)
  const loadId = useRef(0)
  /** Back from the new album form, focus goes to the button that opened it. */
  const newButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  useEffect(() => {
    if (!creating && returnFocus.current) {
      returnFocus.current = false
      newButton.current?.focus()
    }
  }, [creating])

  const them = photoIds.length === 1 ? 'the photo' : plural(photoIds.length, 'photo')

  const load = useCallback(async () => {
    const id = ++loadId.current
    setAlbums(null)
    setLoadError(null)
    try {
      const res = await fetch('/api/albums')
      if (id !== loadId.current) return
      if (!res.ok) {
        const message = await apiErrorMessage(res, 'Could not load your albums')
        if (id === loadId.current) setLoadError(message)
        return
      }
      const data = await res.json()
      if (id === loadId.current) setAlbums(Array.isArray(data) ? data : [])
    } catch {
      if (id === loadId.current) setLoadError('Could not reach the server')
    }
  }, [])

  /** Makes a load still in flight report to nobody, as when the dialog closes. */
  const abandon = useCallback(() => { loadId.current += 1 }, [])

  // Loaded when the dialog opens and not with the page: most people looking
  // at a photo never open this, and it is a list that changes.
  useEffect(() => {
    if (!open) return
    setCreating(false)
    setNewName('')
    setNameError(null)
    setNewPublic(false)
    load()
    return abandon
  }, [open, load, abandon])

  async function addTo(album: MyAlbum) {
    if (busy) return
    setBusy(album.id)
    try {
      for (let at = 0; at < photoIds.length; at += ALBUM_CHUNK) {
        const res = await fetch(`/api/albums/${album.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ addPhotoIds: photoIds.slice(at, at + ALBUM_CHUNK) }),
        })
        if (!res.ok) {
          toast(await apiErrorMessage(res, `Could not add ${them} to ${album.name}`), 'error')
          return
        }
      }
      toast(`Added ${them} to ${album.name}`, 'success')
      onAdded?.(album.name)
      router.refresh()
      onClose()
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(null)
    }
  }

  async function createAndAdd() {
    if (busy) return
    const name = newName.trim()
    if (!name) {
      setNameError('Enter a name for the album')
      nameRef.current?.focus()
      return
    }
    setBusy('new')
    try {
      // The album is created with its first batch, so a failure cannot leave
      // an empty album behind. Anything past one request's worth follows into
      // the album just made.
      const res = await fetch('/api/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, public: newPublic, photoIds: photoIds.slice(0, ALBUM_CHUNK) }),
      })
      if (!res.ok) {
        setNameError(await apiErrorMessage(res, 'Could not create the album'))
        return
      }
      const album = await res.json()
      for (let at = ALBUM_CHUNK; at < photoIds.length; at += ALBUM_CHUNK) {
        const more = await fetch(`/api/albums/${album.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ addPhotoIds: photoIds.slice(at, at + ALBUM_CHUNK) }),
        })
        if (!more.ok) {
          toast(await apiErrorMessage(more, `Created ${name}, but not every photo went in`), 'error')
          router.refresh()
          onClose()
          return
        }
      }
      toast(`Added ${them} to ${name}`, 'success')
      onAdded?.(name)
      router.refresh()
      onClose()
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy !== null}
      title={photoIds.length === 1 ? 'Add to album' : `Add ${plural(photoIds.length, 'photo')} to an album`}
    >
      {/* Naming a new album replaces the list rather than opening under it.
          Under a long list the name field opened below the fold on a phone,
          with its buttons further down still. Cancel is the way back. */}
      {creating ? null : loadError ? (
        <SectionError message={loadError} onRetry={load} className="px-4 py-6 text-center" />
      ) : albums === null ? (
        <div className="space-y-4 px-4 py-4" role="status" aria-label="Loading your albums">
          {[0, 1, 2].map(i => (
            <div key={i}>
              <Bar className="h-5 w-40" delay={i * 160} />
              <Bar className="mt-1 h-4 w-16" delay={i * 160 + 80} />
            </div>
          ))}
        </div>
      ) : albums.length === 0 ? (
        <p className="px-4 py-6 text-sm text-neutral-500">You have no albums yet.</p>
      ) : (
        <ul>
          {albums.map(album => {
            const alreadyIn = memberAlbumIds.includes(album.id)
            return (
              <li key={album.id}>
                <button
                  type="button"
                  onClick={() => addTo(album)}
                  // Present but inert, so the album you were looking for is
                  // never missing from the list.
                  disabled={alreadyIn || busy !== null}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors
                              enabled:hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60
                              ${focusRingInset}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-white">{album.name}</span>
                      {!album.public && <Badge>Private</Badge>}
                    </span>
                    {album._count && (
                      <span className="mt-0.5 block text-xs text-neutral-500">
                        {plural(album._count.photos, 'photo')}
                      </span>
                    )}
                  </span>
                  {alreadyIn ? (
                    <span className="flex-shrink-0 text-xs text-neutral-500">Added</span>
                  ) : busy === album.id ? (
                    <span className="flex-shrink-0 text-xs text-neutral-300" role="status">Adding…</span>
                  ) : (
                    <svg className="h-4 w-4 flex-shrink-0 text-neutral-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {creating ? (
        <>
          <div className="space-y-4 border-t border-neutral-800 p-4">
            <div>
              <FieldLabel htmlFor={`${fid}-name`} required>Album name</FieldLabel>
              <input
                id={`${fid}-name`}
                className={fieldClass}
                type="text"
                ref={nameRef}
                autoFocus
                autoComplete="off"
                value={newName}
                maxLength={ALBUM_NAME_MAX}
                onChange={event => { setNewName(event.target.value); setNameError(null) }}
                onKeyDown={event => { if (event.key === 'Enter') createAndAdd() }}
                placeholder="e.g. Lisbon, or street portraits"
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? `${fid}-name-error` : undefined}
              />
              <FieldCounter length={newName.length} max={ALBUM_NAME_MAX} />
              {nameError && <FieldError id={`${fid}-name-error`}>{nameError}</FieldError>}
            </div>

            <VisibilityToggle
              value={newPublic ? 'PUBLIC' : 'PRIVATE'}
              onChange={next => setNewPublic(next === 'PUBLIC')}
              hint={newPublic ? 'Anyone can find this album on AvoidXray.' : 'Only you can see this album.'}
              disabled={busy !== null}
            />
          </div>
          <ModalFooter stack>
            <Button variant="secondary" onClick={() => { setCreating(false); setNameError(null); returnFocus.current = true }} disabled={busy !== null}>
              Cancel
            </Button>
            <Button onClick={createAndAdd} disabled={busy !== null}>
              {busy === 'new' ? 'Adding…' : 'Add to new album'}
            </Button>
          </ModalFooter>
        </>
      ) : !loadError && (
        <div className="border-t border-neutral-800 p-4">
          <Button ref={newButton} variant="outline" onClick={() => setCreating(true)} disabled={busy !== null || albums === null} fullWidth>
            New album
          </Button>
        </div>
      )}
    </Modal>
  )
}
