'use client'
import { useState, useEffect, useId } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import ClientHeader from '@/components/ClientHeader'
import Combobox from '@/components/Combobox'
import { useAddCatalogItem } from '@/components/AddCatalogItem'
import { useLeaveGuard } from '@/components/useLeaveGuard'
import FieldLabel from '@/components/ui/FieldLabel'
import { fieldClass, FieldTextarea } from '@/components/ui/Field'
import Alert from '@/components/ui/Alert'
import Breadcrumb from '@/components/ui/Breadcrumb'
import Button, { ButtonLink } from '@/components/ui/Button'
import { PhotoFormSkeleton, PageSkeleton } from '@/components/ui/Skeleton'
import type { FilmStockOption } from '@/lib/filmSearch'
import VisibilityToggle, { type Visibility } from '@/components/ui/VisibilityToggle'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { VALIDATION_LIMITS } from '@/lib/validation'
import PageHeader from '@/components/ui/PageHeader'
import { loginHrefHere } from '@/lib/loginHref'
import PageMessage from '@/components/ui/PageMessage'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

type Camera = {
  id: string
  name: string
  brand: string | null
  imageUrl?: string | null
  cameraType?: string | null
  defaultFilmStockId?: string | null
}
type Photo = {
  id: string
  userId: string
  thumbnailPath: string
  width: number
  height: number
  caption: string | null
  cameraId: string | null
  filmStockId: string | null
  takenDate: string | null
  visibility: Visibility
  /** Set by the API: the owner, or an admin fixing someone else's details. */
  canEdit?: boolean
}

/** What the form holds, compared against what it opened with. */
type Fields = { caption: string; cameraId: string; filmStockId: string; takenDate: string; visibility: Visibility }

export default function EditPhotoPage({ params }: { params: Promise<{ id: string }> }) {
  // Prefix for this form's control ids, so a label points at its own field
  // even when the page renders the form twice.
  const fid = useId()

  const { data: session, status } = useSession()
  const viewerId = (session?.user as { id?: string } | undefined)?.id ?? null
  const router = useRouter()
  const { toast } = useToast()
  const addItem = useAddCatalogItem()
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [initial, setInitial] = useState<Fields | null>(null)
  const [caption, setCaption] = useState('')
  const [cameraId, setCameraId] = useState('')
  const [filmStockId, setFilmStockId] = useState('')
  const [takenDate, setTakenDate] = useState('')
  const [visibility, setVisibility] = useState<Visibility>('PUBLIC')
  const [cameras, setCameras] = useState<Camera[]>([])
  const [filmStocks, setFilmStocks] = useState<FilmStockOption[]>([])
  const [catalog, setCatalog] = useState<'loading' | 'ready' | 'failed'>('loading')
  /** Bumped by Try again on the pickers, to ask for the lists once more. */
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  /** Bumped by Try again on the page, to ask for the photo once more. */
  const [photoAttempt, setPhotoAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  // Set once the save has gone through, so leaving for the photo is not asked about.
  const [saved, setSaved] = useState(false)
  const [photoId, setPhotoId] = useState<string>('')
  // 'missing' is an answer from the server — no such photo, or not yours.
  // 'unavailable' is the site failing to answer at all, which is worth
  // distinguishing: see the two failure screens below.
  const [loadError, setLoadError] = useState<'missing' | 'unavailable' | null>(null)

  useEffect(() => {
    params.then(p => setPhotoId(p.id))
  }, [params])

  // None of these checked the response. A 401, a 404 or a 500 came back as
  // `{ error: '…' }`, which was then handed to setPhoto — truthy, so the form
  // rendered with every field blank as though the photo had no caption, no
  // camera and no film.
  useEffect(() => {
    // Waits for the session. On a hard load the photo could answer first,
    // while viewerId was still null, and the owner was told it was not theirs.
    if (!photoId || !viewerId) return
    let canceled = false

    fetch(`/api/photos/${photoId}`)
      // The endpoint answers 404 both for a photo that is not there and for one
      // you may not see, so that is the only status that means "gone". A 500 or
      // a dropped connection used to land on the same screen, which told people
      // their photo may have been deleted when it was sitting there untouched.
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? 'missing' : 'unavailable'))))
      .then((data: Photo) => {
        if (canceled) return
        // A public photo answers to anyone, so loading one is not permission
        // to edit it. The API says whether this viewer may: its owner, or an
        // admin, whom the PATCH also lets fix someone else's details.
        if (data.userId !== viewerId && !data.canEdit) {
          setLoadError('missing')
          return
        }
        const fields: Fields = {
          caption: data.caption || '',
          cameraId: data.cameraId || '',
          filmStockId: data.filmStockId || '',
          visibility: data.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
          // As the date input wants it (YYYY-MM-DD).
          takenDate: data.takenDate ? new Date(data.takenDate).toISOString().split('T')[0] : '',
        }
        setPhoto(data)
        setInitial(fields)
        setCaption(fields.caption)
        setCameraId(fields.cameraId)
        setFilmStockId(fields.filmStockId)
        setVisibility(fields.visibility)
        setTakenDate(fields.takenDate)
      })
      .catch((err: Error) => { if (!canceled) setLoadError(err.message === 'missing' ? 'missing' : 'unavailable') })

    return () => { canceled = true }
  }, [photoId, viewerId, photoAttempt])

  // The camera and film lists. A failure used to be swallowed into two empty
  // pickers, which read as "there are no cameras" rather than as an error.
  useEffect(() => {
    if (!viewerId) return
    let canceled = false
    const list = (url: string) =>
      fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error()))).then(d => {
        if (!Array.isArray(d)) throw new Error()
        return d
      })
    Promise.all([list('/api/cameras'), list('/api/filmstocks')])
      .then(([c, f]) => {
        if (canceled) return
        setCameras(c)
        setFilmStocks(f)
        setCatalog('ready')
      })
      .catch(() => { if (!canceled) setCatalog('failed') })
    return () => { canceled = true }
  }, [viewerId, catalogAttempt])

  // A navigation belongs in an effect, not in the render body, where React is
  // free to run it more than once or throw the result away.
  useEffect(() => {
    if (status === 'unauthenticated') router.replace(loginHrefHere())
  }, [status, router])

  const dirty = initial !== null && (
    caption !== initial.caption ||
    cameraId !== initial.cameraId ||
    filmStockId !== initial.filmStockId ||
    takenDate !== initial.takenDate ||
    visibility !== initial.visibility
  )
  const leaveGuard = useLeaveGuard(dirty && !saved)

  // Both of these sat on a bare black page with no header and no footer, so a
  // photo that would not open dropped you out of the site entirely.
  if (loadError) return (
    <PageShell header={<ClientHeader />}>
      {loadError === 'missing' ? (
        <PageMessage
          title="This photo could not be opened"
          actions={<ButtonLink href="/manage" variant="secondary">Back to your photos</ButtonLink>}
        >
          It may have been deleted, or it may not be yours to edit.
        </PageMessage>
      ) : (
        // The photo is fine, the request was not, so the useful control is
        // the one that asks again.
        <PageMessage
          title="This photo could not be loaded"
          actions={<Button onClick={() => { setLoadError(null); setPhotoAttempt(n => n + 1) }}>Try again</Button>}
        >
          Nothing has been changed.
        </PageMessage>
      )}
    </PageShell>
  )

  // The pickers wait for their lists rather than opening empty.
  if (status === 'loading' || status === 'unauthenticated' || !photo || !initial || catalog === 'loading') return (
    <PageSkeleton header={<ClientHeader />}><PhotoFormSkeleton /></PageSkeleton>
  )

  const isOwner = photo.userId === viewerId

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || !dirty) return
    setSaving(true)

    // The result was discarded and the page navigated to the photo either way,
    // so an edit the server refused looked exactly like one that was saved.
    try {
      const res = await fetch(`/api/photos/${photoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caption,
          cameraId: cameraId || null,
          filmStockId: filmStockId || null,
          takenDate: takenDate || null,
          // Only the owner decides who can see a photo; the API refuses an
          // admin who sends it at all.
          ...(isOwner ? { visibility } : {}),
        })
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not save your changes'), 'error')
        setSaving(false)
        return
      }
      // Busy stays on through the navigation, so a second tap cannot send
      // the form again while the photo page loads.
      setSaved(true)
      toast('Saved', 'success')
      router.push(`/photos/${photoId}`)
      router.refresh()
    } catch {
      toast('Could not reach the server. Your changes are still here.', 'error')
      setSaving(false)
    }
  }

  const addCamera = (typed: string) => addItem.start('camera', typed, item => {
    setCameras(prev => (prev.some(c => c.id === item.id) ? prev : [...prev, { id: item.id, name: item.name, brand: null, defaultFilmStockId: item.defaultFilmStockId }]))
    setCameraId(item.id)
    if (item.defaultFilmStockId) setFilmStockId(item.defaultFilmStockId)
  })

  const addFilm = (typed: string) => addItem.start('film', typed, item => {
    setFilmStocks(prev => (prev.some(f => f.id === item.id) ? prev : [...prev, { id: item.id, name: item.name, brand: null }]))
    setFilmStockId(item.id)
  })

  return (
    <PageShell header={<ClientHeader />}>
      <PageMain width="form">
        <Breadcrumb
          trail={[
            { href: '/', label: 'Home' },
            ...(isOwner ? [{ href: '/manage', label: 'Your photos' }] : []),
            { href: `/photos/${photoId}`, label: 'Photo' },
          ]}
          current="Edit"
        />
        <PageHeader title="Edit photo" />

        {/* The photo being edited, so moving through a roll does not mean
            editing a caption without seeing which photo it belongs to. */}
        <div className="mb-8 flex justify-center bg-neutral-900 border border-neutral-800 p-3">
          <Image unoptimized
            src={photo.thumbnailPath}
            alt=""
            width={photo.width}
            height={photo.height}
            sizes="(max-width: 640px) 100vw, 36rem"
            className="max-h-64 w-auto object-contain"
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <FieldLabel htmlFor={`${fid}-caption`}>Caption</FieldLabel>
            <FieldTextarea
              id={`${fid}-caption`}
              rows={3}
              value={caption}
              onChange={e => setCaption(e.target.value)}
              maxLength={VALIDATION_LIMITS.MAX_CAPTION_LENGTH}
              counter
              autoCapitalize="sentences"
              disabled={saving}
            />
          </div>

          <div>
            <FieldLabel htmlFor={`${fid}-taken-date`}>Date taken</FieldLabel>
            <input
              id={`${fid}-taken-date`}
              type="date"
              value={takenDate}
              onChange={e => setTakenDate(e.target.value)}
              disabled={saving}
              className={fieldClass}
            />
          </div>

          {catalog === 'failed' ? (
            <Alert>
              <p>The camera and film lists could not be loaded.</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => { setCatalog('loading'); setCatalogAttempt(n => n + 1) }}>
                Try again
              </Button>
            </Alert>
          ) : (
            <>
              <Combobox
                options={cameras}
                value={cameraId}
                onChange={(id) => {
                  setCameraId(id)
                  const selected = cameras.find(c => c.id === id)
                  if (selected?.defaultFilmStockId) {
                    setFilmStockId(selected.defaultFilmStockId)
                  }
                }}
                onAddNewClick={addCamera}
                placeholder="Search…"
                label="Camera"
                disabled={saving}
              />

              <Combobox
                options={filmStocks}
                value={filmStockId}
                onChange={setFilmStockId}
                onAddNewClick={addFilm}
                placeholder="Search…"
                label="Film"
                disabled={saving}
              />
            </>
          )}

          {/* An admin fixing someone else's details leaves this to the owner. */}
          {isOwner && (
            <VisibilityToggle value={visibility} onChange={v => setVisibility(v as Visibility)} disabled={saving} />
          )}

          {/* Save waits for a change, and Cancel asks before throwing one away. */}
          <div className="flex flex-col gap-2 pt-4 sm:flex-row sm:items-center">
            <Button type="submit" disabled={saving || !dirty} size="md" fullWidth="phone">
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <ButtonLink href={`/photos/${photoId}`} variant="ghost" fullWidth="phone">
              Cancel
            </ButtonLink>
          </div>
        </form>
      </PageMain>

      {addItem.dialog}
      {leaveGuard}
    </PageShell>
  )
}
