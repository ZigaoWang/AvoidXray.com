'use client'
import { useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useParams } from 'next/navigation'
import ClientHeader from '@/components/ClientHeader'
import type { PickerPhoto } from '@/components/AlbumPhotoPicker'
import Breadcrumb from '@/components/ui/Breadcrumb'
import Button, { ButtonLink } from '@/components/ui/Button'
import { AlbumFormSkeleton, PageSkeleton } from '@/components/ui/Skeleton'
import { useToast } from '@/components/ui/Toast'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { apiErrorMessage } from '@/lib/apiError'
import PageHeader from '@/components/ui/PageHeader'
import { loginHrefHere } from '@/lib/loginHref'
import PageMessage from '@/components/ui/PageMessage'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import { useLeaveGuard } from '@/components/useLeaveGuard'
import AlbumForm, { sameAlbum, type AlbumValues } from '../../AlbumForm'
import { albumChunks, orderAlbum, patchAlbum } from '../../albumRequests'

type AlbumPhoto = { id: string; photo: PickerPhoto }

const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i])

export default function EditAlbumPage() {
  const params = useParams()
  const albumId = params?.id as string
  const { data: session, status } = useSession()
  const viewerId = (session?.user as { id?: string } | undefined)?.id ?? null
  const router = useRouter()
  const { toast } = useToast()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  /**
   * The photos the album holds, thumbnails and all. Handed to the picker so
   * every member has a tile whatever page of your photos it would fall on.
   * The album's own response carries them, so this costs no extra request.
   */
  const [albumPhotos, setAlbumPhotos] = useState<PickerPhoto[]>([])
  /** The album as the server has it, which is what "unsaved" is measured against. */
  const [saved, setSaved] = useState<AlbumValues | null>(null)
  const [values, setValues] = useState<AlbumValues | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  // Which kind of failure, not only that there was one. "It may have been
  // deleted" and "the server did not answer" are different sentences, and
  // only one of them is worth pressing Try again on.
  const [loadFailed, setLoadFailed] = useState<'missing' | 'unreachable' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  /** Set once the album is saved or deleted, so leaving is not asked about. */
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(loginHrefHere())
      return
    }
    if (status !== 'authenticated' || !albumId) return

    let live = true
    // The status rides along on the rejection. A 404 or a 403 is the server
    // answering; a 5xx or a dropped connection is not, and telling somebody
    // their album may have been deleted when the server fell over sends them
    // looking for something that is still there.
    fetch(`/api/albums/${albumId}`).then(r =>
      r.ok ? r.json() : Promise.reject(new Error(r.status >= 500 ? 'unreachable' : 'missing'))
    ).then(albumData => {
      if (!live) return
      // A public album answers to anyone who asks for it, so loading one is
      // not permission to change it.
      if (albumData.userId !== viewerId) {
        setLoadFailed('missing')
        return
      }
      const members: PickerPhoto[] = Array.isArray(albumData.photos)
        ? albumData.photos.map((p: AlbumPhoto) => p.photo)
        : []
      const loaded: AlbumValues = {
        name: albumData.name || '',
        description: albumData.description || '',
        isPublic: albumData.public || false,
        photoIds: members.map(p => p.id),
      }
      setAlbumPhotos(members)
      setSaved(loaded)
      setValues(loaded)
      setLoadFailed(null)
    }).catch((err: unknown) => {
      if (!live) return
      setLoadFailed(err instanceof Error && err.message === 'missing' ? 'missing' : 'unreachable')
    })
    return () => { live = false }
  }, [status, albumId, router, viewerId, attempt])

  const dirty = Boolean(saved && values && !sameAlbum(saved, values))
  const leaveGuard = useLeaveGuard(dirty && !done)

  const change = (part: Partial<AlbumValues>) => {
    if ('name' in part) setNameError(null)
    setError(null)
    setValues(v => (v ? { ...v, ...part } : v))
  }

  /**
   * One Save for the whole form: the details, the photos added and removed,
   * and the order. The details and the membership go first; the order is sent
   * only when it differs from what those requests leave behind, which is the
   * old photos in their old order with the new ones after them.
   */
  const handleSave = async () => {
    if (!saved || !values || saving) return
    // Said under the field, which is focused so a phone scrolls back up to it
    // from the save bar at the foot of the screen.
    if (!values.name.trim()) {
      setNameError('Enter a name for the album')
      nameRef.current?.focus()
      return
    }

    setSaving(true)
    setError(null)

    const before = new Set(saved.photoIds)
    const after = new Set(values.photoIds)
    const adds = albumChunks(values.photoIds.filter(id => !before.has(id)))
    const removes = albumChunks(saved.photoIds.filter(id => !after.has(id)))

    // What the server holds after each request, so a save that stops partway
    // leaves the form knowing what is still unsaved.
    let applied: AlbumValues = saved
    try {
      for (let i = 0; i < Math.max(adds.length, removes.length); i++) {
        const add = adds[i] ?? []
        const remove = removes[i] ?? []
        const gone = new Set(remove)
        await patchAlbum(albumId, {
          // The details ride on the first request.
          ...(i === 0 ? { name: values.name.trim(), description: values.description.trim() || null, public: values.isPublic } : {}),
          ...(add.length ? { addPhotoIds: add } : {}),
          ...(remove.length ? { removePhotoIds: remove } : {}),
        })
        applied = {
          name: values.name,
          description: values.description,
          isPublic: values.isPublic,
          photoIds: [...applied.photoIds.filter(id => !gone.has(id)), ...add],
        }
      }
      if (!sameOrder(applied.photoIds, values.photoIds)) {
        await orderAlbum(albumId, values.photoIds)
        applied = { ...applied, photoIds: values.photoIds }
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Could not save the album'
      setSaved(applied)
      setError(sameAlbum(applied, saved) ? message : `Only part of your changes was saved. ${message}`)
      setSaving(false)
      return
    }

    // Busy stays on while the album's page loads, so a second press cannot
    // send the save again.
    setDone(true)
    toast('Album saved', 'success')
    router.push(`/albums/${albumId}`)
    router.refresh()
  }

  const handleDelete = async () => {
    try {
      const res = await fetch(`/api/albums/${albumId}`, { method: 'DELETE' })
      if (res.ok) {
        setDone(true)
        toast('Album deleted', 'success')
        router.push('/albums')
        return
      }
      toast(await apiErrorMessage(res, 'Could not delete the album'), 'error')
    } catch {
      toast('Could not reach the server', 'error')
    }
    setConfirmingDelete(false)
  }

  // Inside the site's header and footer, the way the settings page fails.
  if (loadFailed) {
    return (
      <PageShell header={<ClientHeader />}>
        {loadFailed === 'missing' ? (
          <PageMessage
            title="This album could not be opened"
            actions={<ButtonLink href="/albums" variant="secondary">Your albums</ButtonLink>}
          >
            It may have been deleted, or it may not be yours to edit.
          </PageMessage>
        ) : (
          <PageMessage
            title="This album could not be loaded"
            actions={<Button onClick={() => { setLoadFailed(null); setAttempt(n => n + 1) }}>Try again</Button>}
          >
            Could not reach the server. Nothing has been changed.
          </PageMessage>
        )}
      </PageShell>
    )
  }

  if (!saved || !values) {
    return (
      <PageSkeleton header={<ClientHeader />}><AlbumFormSkeleton /></PageSkeleton>
    )
  }

  return (
    <PageShell header={<ClientHeader />}>
      <PageMain>
        <Breadcrumb
          trail={[
            { href: '/', label: 'Home' },
            { href: '/albums', label: 'Your albums' },
            { href: `/albums/${albumId}`, label: saved.name },
          ]}
          current="Edit"
        />
        <PageHeader title="Edit album" />

        <AlbumForm
          values={values}
          onChange={change}
          pinned={albumPhotos}
          // An empty album opens on what there is to add.
          startOn={saved.photoIds.length > 0 ? 'album' : 'all'}
          saveLabel="Save changes"
          busyLabel="Saving…"
          saving={saving}
          canSave={dirty}
          nameError={nameError}
          nameRef={nameRef}
          error={error}
          cancelHref={`/albums/${albumId}`}
          onSave={handleSave}
          // Away from Save and Cancel, and it says what it deletes.
          danger={
            <Button variant="destructive" size="sm" fullWidth onClick={() => setConfirmingDelete(true)} disabled={saving}>
              Delete album
            </Button>
          }
        />
      </PageMain>

      <ConfirmDialog
        open={confirmingDelete}
        title={`Delete “${saved.name}”?`}
        confirmLabel="Delete album"
        busyLabel="Deleting…"
        onConfirm={handleDelete}
        onClose={() => setConfirmingDelete(false)}
      >
        The photos in it are not deleted.
      </ConfirmDialog>
      {leaveGuard}
    </PageShell>
  )
}
