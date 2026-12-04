'use client'
import { useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import ClientHeader from '@/components/ClientHeader'
import { AlbumFormSkeleton, PageSkeleton } from '@/components/ui/Skeleton'
import Breadcrumb from '@/components/ui/Breadcrumb'
import { useToast } from '@/components/ui/Toast'
import PageHeader from '@/components/ui/PageHeader'
import { loginHrefHere } from '@/lib/loginHref'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import { useLeaveGuard } from '@/components/useLeaveGuard'
import AlbumForm, { sameAlbum, type AlbumValues } from '../AlbumForm'
import { albumChunks, createAlbum, patchAlbum } from '../albumRequests'

const BLANK: AlbumValues = { name: '', description: '', isPublic: false, photoIds: [] }

export default function CreateAlbumPage() {
  const { status } = useSession()
  const router = useRouter()
  const { toast } = useToast()
  const [values, setValues] = useState<AlbumValues>(BLANK)
  const [nameError, setNameError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  /** Set once the album exists, so leaving for its page is not asked about. */
  const [created, setCreated] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.replace(loginHrefHere())
  }, [status, router])

  const leaveGuard = useLeaveGuard(!created && !sameAlbum(values, BLANK), 'This album has not been saved.')

  const change = (part: Partial<AlbumValues>) => {
    if ('name' in part) setNameError(null)
    setError(null)
    setValues(v => ({ ...v, ...part }))
  }

  const handleCreate = async () => {
    if (creating) return
    // Said under the field, which is focused so a phone scrolls back up to it
    // from the save bar at the foot of the screen.
    if (!values.name.trim()) {
      setNameError('Enter a name for the album')
      nameRef.current?.focus()
      return
    }

    setCreating(true)
    setError(null)

    // One request carries a limited number of photos. The album is created
    // with the first piece and the rest follow in order.
    const [first, ...rest] = albumChunks(values.photoIds)
    let album: { id: string }
    try {
      album = await createAlbum({
        name: values.name.trim(),
        description: values.description.trim() || null,
        public: values.isPublic,
        photoIds: first,
      })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create the album')
      setCreating(false)
      return
    }

    setCreated(true)
    try {
      for (const chunk of rest) await patchAlbum(album.id, { addPhotoIds: chunk })
      toast('Album saved', 'success')
    } catch (failure) {
      // The album exists, so the form must not offer to create it again.
      toast(`The album was created, but not every photo went in. ${failure instanceof Error ? failure.message : ''}`.trim(), 'error')
    }
    // Busy stays on: the navigation is in flight, and a second press would
    // make a second album.
    router.push(`/albums/${album.id}`)
  }

  if (status !== 'authenticated') {
    return (
      <PageSkeleton header={<ClientHeader />}><AlbumFormSkeleton /></PageSkeleton>
    )
  }

  return (
    <PageShell header={<ClientHeader />}>
      <PageMain>
        <Breadcrumb trail={[{ href: '/', label: 'Home' }, { href: '/albums', label: 'Your albums' }]} current="New album" />
        <PageHeader title="New album" />

        <AlbumForm
          values={values}
          onChange={change}
          startOn="all"
          saveLabel="Save album"
          busyLabel="Saving…"
          saving={creating}
          nameError={nameError}
          nameRef={nameRef}
          error={error}
          cancelHref="/albums"
          onSave={handleCreate}
        />
      </PageMain>
      {leaveGuard}
    </PageShell>
  )
}
