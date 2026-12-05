'use client'
import { useState, useCallback, useEffect, useId, useRef, useSyncExternalStore, Suspense } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import ClientHeader from '@/components/ClientHeader'
import { useAddCatalogItem } from '@/components/AddCatalogItem'
import { fieldsForNewItem } from '@/components/useCatalog'
import Button, { ButtonLink, buttonClass } from '@/components/ui/Button'
import { createPreviewUrls } from '@/lib/previewImage'
import MissingMetadataModal from '@/components/MissingMetadataModal'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldInput } from '@/components/ui/Field'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { PhotoIcon } from '@/components/ui/EmptyState'
import { TILE_GRID } from '@/components/SelectableTile'
import SelectionBar, { SELECTION_BAR_ROOM } from '@/components/SelectionBar'
import DropZone from '@/components/DropZone'
import { useLeaveGuard } from '@/components/useLeaveGuard'
import { isDialogOpen } from '@/components/ui/dialog'
import FilmConfirmation from '@/components/FilmConfirmation'
import PageHeader from '@/components/ui/PageHeader'
import { UploadSkeleton, PageSkeleton } from '@/components/ui/Skeleton'
import { IMAGE_FILE_ACCEPT, VALIDATION_LIMITS } from '@/lib/validation'
import Alert from '@/components/ui/Alert'
import Spinner from '@/components/ui/Spinner'
import { loginHrefHere } from '@/lib/loginHref'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import PhotoTile from './PhotoTile'
import DetailsFields from './DetailsFields'
import AlbumField from './AlbumField'
import { useUploadCatalog } from './useUploadCatalog'
import { detailsTitle, publishDestination, publishedMessage, publishPlace, skippedFilesMessage, splitImageFiles } from './outcome'
import {
  EMPTY_META, META_FIELDS, NEW_ALBUM, ROLL_TITLE_MAX, hasOwnDetails, withoutFields,
  type AlbumChoice, type PhotoMeta, type UploadStatus,
} from './types'

type TargetUser = { id: string; username: string; name: string | null }

/**
 * Whether the two columns are side by side (Tailwind's lg).
 *
 * Beside the grid, the details panel can show what the selection is editing.
 * Stacked, it cannot: the panel is a scroll away from the photo that was
 * tapped, so a selection is edited in a dialog and the panel stays on the
 * roll.
 */
const WIDE = '(min-width: 1024px)'
function useIsWide(): boolean {
  return useSyncExternalStore(
    onChange => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  )
}

/**
 * Runs `onGone` once the component has left the page for good.
 *
 * An effect's cleanup is not that moment. React also runs it, and then the
 * effect again, for a tree it is only checking (StrictMode, on mount and each
 * time a suspended tree is shown again), with every piece of state kept. The
 * cleanup therefore only schedules, and the effect running again cancels.
 */
function useOnRealUnmount(onGone: () => void) {
  const onGoneRef = useRef(onGone)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { onGoneRef.current = onGone })
  useEffect(() => {
    if (pending.current) clearTimeout(pending.current)
    pending.current = null
    return () => { pending.current = setTimeout(() => onGoneRef.current(), 0) }
  }, [])
}

/**
 * Runs `run` once the browser is on `path`, which is when the next page has
 * replaced this one. A toast fired before a navigation starts its clock while
 * the old page is still up, and on a slow load was gone before the page it
 * was about appeared. The toast provider sits above every page, so a message
 * sent on arrival is shown there. Past the wait it is said anyway.
 */
const ARRIVAL_WAIT_MS = 15000
function onArrival(path: string, run: () => void) {
  const started = Date.now()
  const check = () => {
    if (window.location.pathname === path || Date.now() - started > ARRIVAL_WAIT_MS) run()
    else setTimeout(check, 100)
  }
  check()
}

/** The most ids the cleanup route takes in one request. */
const CLEANUP_BATCH = 200

function LoadingPage() {
  return <PageSkeleton header={<ClientHeader />}><UploadSkeleton /></PageSkeleton>
}

function UploadPageContent() {
  // Prefix for this form's control ids, so a label points at its own field.
  const fid = useId()

  const { data: session, status } = useSession()
  const router = useRouter()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const asUserId = searchParams.get('asUserId')
  // Set by the "Shoot to Unlock" link on a film or camera page, so arriving
  // from there lands on a form that already knows what you shot.
  const prefillFilmStockId = searchParams.get('film') ?? ''
  const prefillCameraId = searchParams.get('camera') ?? ''

  const [previews, setPreviews] = useState<string[]>([])
  const [uploadStatus, setUploadStatus] = useState<UploadStatus[]>([])
  // Why a given file failed, so the tile can explain itself rather than just
  // showing a red cross.
  const [uploadErrors, setUploadErrors] = useState<(string | null)[]>([])
  /**
   * Photos the nudity check refused, and those sent for review instead, by
   * preview URL: a key that stays with its tile when others are removed.
   */
  const [flaggedKeys, setFlaggedKeys] = useState<string[]>([])
  const [reviewKeys, setReviewKeys] = useState<string[]>([])
  /**
   * Why a photo failed to *publish*, which is not the same as failing to
   * upload and must not be stored in the same place.
   *
   * Folding publish failures into uploadStatus marked the failed tiles 'error',
   * and the next attempt selected photos by `uploadStatus[i] === 'done'` — so
   * pressing "Try publishing again" re-sent exactly the photos that had already
   * published, found nothing wrong, reported success and navigated away. The
   * photos that actually failed were left unpublished, and the cleanup job
   * deletes unpublished photos an hour later. The upload was destroyed by the
   * button offered to rescue it.
   */
  const [publishErrors, setPublishErrors] = useState<Record<number, string>>({})
  // The ref, not state: every read of the uploaded ids goes through
  // photoIdsRef, so the parallel useState was written four times per upload
  // and never read — a re-render of the whole page per file for nothing.
  const photoIdsRef = useRef<(string | null)[]>([])
  // Each tile's original file, keyed by its preview URL like the slots below,
  // so a failed upload can be sent again, and so can one the server no
  // longer has when it comes to publishing. Held until the tile goes: a File
  // is a handle to the file on disk, not its bytes.
  const filesRef = useRef(new Map<string, File>())
  // Tracked outside state so unmount can revoke them without a stale closure.
  const previewUrlsRef = useRef<string[]>([])
  /**
   * The photos being given their own details, by position, in order. Empty
   * means the details being edited are the roll's.
   *
   * One index used to be all there was, so the panel edited either the whole
   * roll or exactly one photo. A roll that changed cameras halfway, or six
   * photos that want the same caption, meant tagging each photo in turn.
   */
  const [selection, setSelection] = useState<number[]>([])
  /** The last tile clicked, so a shift-click can take the run from it. */
  const anchorRef = useRef<number | null>(null)
  /** On a phone: the dialog that edits the selection is open. */
  const [editOpen, setEditOpen] = useState(false)
  const isWide = useIsWide()
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const publishedRef = useRef(false)
  /** The same, as state: the leave guard stands down on the next render. */
  const [published, setPublished] = useState(false)
  /** Leaving was confirmed or the page unloaded: the uploads were given up. */
  const goneRef = useRef(false)
  /**
   * Photos the server no longer had when they were published (a 404), by
   * preview URL. Publishing them again cannot work; uploading them again can.
   */
  const [lostKeys, setLostKeys] = useState<string[]>([])
  /** Files left out of the last pick or drop, said once under the drop area. */
  const [skippedNote, setSkippedNote] = useState<string | null>(null)
  const detailsRef = useRef<HTMLElement>(null)
  /** This upload's roll has been asked for and answered, so a second publish attempt does not ask again. */
  const rollSettledRef = useRef(false)
  /** The roll that request made, kept for a publish that had to be pressed twice. */
  const rollIdRef = useRef<string | null>(null)

  const [bulkMeta, setBulkMeta] = useState<PhotoMeta>({
    caption: '',
    cameraId: prefillCameraId,
    filmStockId: prefillFilmStockId,
    takenDate: '',
    visibility: 'PUBLIC',
  })
  const [individualMeta, setIndividualMeta] = useState<PhotoMeta[]>([])
  const [rollTitle, setRollTitle] = useState('')
  const [confirmedFilm, setConfirmedFilm] = useState(false)
  // Publish was pressed without the confirmation. Said under the box, where
  // a disabled button said nothing.
  const [confirmMissing, setConfirmMissing] = useState(false)
  const confirmRef = useRef<HTMLInputElement>(null)
  const [albumChoice, setAlbumChoice] = useState<AlbumChoice>('')
  const [albumName, setAlbumName] = useState('')
  // Asked for a new album with no name, the album step was skipped and the
  // publish still reported success.
  const [albumNameMissing, setAlbumNameMissing] = useState(false)
  const albumNameRef = useRef<HTMLInputElement>(null)
  const [albumPublic, setAlbumPublic] = useState(false)

  // An album is not offered when uploading for someone else, so theirs are
  // not loaded either.
  //
  // A prefilled id from the query string is unverified. If it matches
  // nothing, it is cleared: the picker would show an empty field while still
  // holding a value, and publish would fail on the foreign key.
  const catalog = useUploadCatalog(!asUserId, (cameras, films) => {
    if (prefillCameraId && !cameras.some(c => c.id === prefillCameraId)) {
      setBulkMeta(prev => (prev.cameraId === prefillCameraId ? { ...prev, cameraId: '' } : prev))
    }
    if (prefillFilmStockId && !films.some(f => f.id === prefillFilmStockId)) {
      setBulkMeta(prev => (prev.filmStockId === prefillFilmStockId ? { ...prev, filmStockId: '' } : prev))
    }
  })
  const addItem = useAddCatalogItem()

  // The account an admin is uploading for, kept with the id that was asked
  // for so an answer for an earlier id is never shown under a later one.
  const [fetchedUser, setFetchedUser] = useState<(TargetUser & { askedFor: string }) | null>(null)
  const targetUser = asUserId && fetchedUser?.askedFor === asUserId ? fetchedUser : null
  const loadingTargetUser = Boolean(asUserId) && !targetUser

  // Whose page these photos land on: the account they are attributed to,
  // which on an admin "upload as" is not the person pressing publish.
  const uploaderUsername = targetUser?.username ?? (session?.user as { username?: string })?.username

  // The counts the prompt for a missing camera or film shows, taken when
  // Publish is pressed. Null while the prompt is closed.
  const [missingPrompt, setMissingPrompt] = useState<{ camera: number; film: number; total: number } | null>(null)

  // The account an admin is uploading for. Asked for whenever the id in the
  // URL is not the one already held.
  useEffect(() => {
    if (!asUserId) return
    let live = true
    fetch(`/api/user?id=${encodeURIComponent(asUserId)}`)
      .then(r => {
        if (!r.ok) throw new Error('User not found')
        return r.json()
      })
      .then(data => {
        if (live) setFetchedUser({ id: data.id, username: data.username, name: data.name, askedFor: asUserId })
      })
      .catch(() => {
        if (!live) return
        // The skeleton stays up while the admin page loads.
        toast('That account was not found', 'error')
        router.push('/admin')
      })
    return () => { live = false }
    // `toast` is a useCallback with no dependencies, so listing it is honest
    // rather than a re-run risk.
  }, [asUserId, router, toast])

  // Release every preview blob when the page is gone. Not in a bare effect
  // cleanup: that also runs for a page that is staying (see the hook), and
  // revoking then left every tile pointing at a dead blob and emptied the
  // list the uploads find their tiles by.
  useOnRealUnmount(() => {
    for (const url of previewUrlsRef.current) URL.revokeObjectURL(url)
    previewUrlsRef.current = []
  })

  /**
   * Deletes this page's unpublished uploads from the server.
   *
   * Called for a departure nobody can come back from with these photos
   * still on screen, and for nothing else: Leave in the dialog below, a
   * history traversal the guard saw but could not stop (both through the
   * guard's `onLeave`), and the page unloading. It used to be an effect cleanup, "on unmount", which
   * React also runs for a page that is not going anywhere: opening the Add a
   * camera dialog suspended the page, and showing it again re-ran the effect
   * and deleted every upload while the tiles stayed on screen.
   *
   * Anything this misses (a crash, a lost connection, a navigation that
   * asked nobody) is left to the hourly sweep in /api/upload/cleanup.
   */
  const discardUploads = useCallback((unloading: boolean) => {
    if (publishedRef.current || goneRef.current) return
    // An upload still on its way finds the page gone and deletes itself.
    goneRef.current = true
    const ids = photoIdsRef.current.filter((id): id is string => Boolean(id))
    for (let at = 0; at < ids.length; at += CLEANUP_BATCH) {
      const body = JSON.stringify({ ids: ids.slice(at, at + CLEANUP_BATCH) })
      // A beacon is the request a closing page is promised; keepalive is the
      // same promise for a fetch, where there is no beacon or it is refused.
      if (unloading && navigator.sendBeacon?.('/api/upload/cleanup', new Blob([body], { type: 'application/json' }))) continue
      fetch('/api/upload/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {})
    }
  }, [])

  // A reload, a closed tab or a move to another site. The browser's own
  // prompt has already asked (the guard below), so by now the answer was to
  // leave. A page kept in the back-forward cache can be shown again as it
  // is, photos and all, so that one is left to the sweep.
  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) discardUploads(true)
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [discardUploads])

  // Asks before a link, the Back button, a reload or a closed tab throws
  // away photos that have not been published. Leave is what deletes them,
  // or a Back the guard could not stop.
  const hasUnpublished = previews.length > 0
  const leaveGuard = useLeaveGuard(
    hasUnpublished && !published,
    previews.length === 1
      ? 'The photo on this page has not been published. Leaving removes it and the details you added.'
      : 'The photos on this page have not been published. Leaving removes them and the details you added.',
    { title: 'Leave without publishing?', onLeave: () => discardUploads(false) },
  )

  // Click toggles a photo, shift-click takes the run from the last one
  // clicked. Nothing scrolls to the panel: that brought the form to a phone
  // user after every tap, which made choosing a second photo impossible.
  const toggleSelected = useCallback((idx: number, shiftKey: boolean) => {
    // Read and moved once, outside the updater. React may run an updater
    // twice, and one that moved the anchor itself saw a run of one tile the
    // second time, so shift-click took the two ends and skipped the middle.
    const from = anchorRef.current
    anchorRef.current = idx
    setSelection(prev => {
      const next = new Set(prev)
      if (shiftKey && from !== null && from !== idx) {
        const [lo, hi] = from < idx ? [from, idx] : [idx, from]
        const selecting = !prev.includes(idx)
        for (let i = lo; i <= hi; i++) {
          if (selecting) next.add(i)
          else next.delete(i)
        }
      } else if (next.has(idx)) {
        next.delete(idx)
      } else {
        next.add(idx)
      }
      return [...next].sort((x, y) => x - y)
    })
  }, [])

  const removeImage = useCallback(async (idx: number) => {
    const photoId = photoIdsRef.current[idx]

    // Clean up OSS image if it was uploaded
    if (photoId) {
      fetch('/api/upload/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [photoId] }),
      }).catch(() => {})
    }

    // Release the preview's blob. Nothing revoked these before, so every
    // photo added in a session was held until the tab closed.
    const staleUrl = previewUrlsRef.current[idx]
    if (staleUrl) {
      URL.revokeObjectURL(staleUrl)
      filesRef.current.delete(staleUrl)
    }
    previewUrlsRef.current = previewUrlsRef.current.filter((_, i) => i !== idx)

    // Remove from all state arrays. uploadErrors was missed here, so after a
    // removal the remaining errors described the wrong photos.
    setPreviews(prev => prev.filter((_, i) => i !== idx))
    setUploadStatus(prev => prev.filter((_, i) => i !== idx))
    setUploadErrors(prev => prev.filter((_, i) => i !== idx))
    setIndividualMeta(prev => prev.filter((_, i) => i !== idx))
    photoIdsRef.current = photoIdsRef.current.filter((_, i) => i !== idx)

    // Publish errors are keyed by index, so removing a tile shifts every photo
    // after it out from under them. Publish three, have the second fail, remove
    // the first, and the photo that actually failed showed a green tick while
    // the one that published fine showed the failure.
    setPublishErrors(prev => {
      const shifted: Record<number, string> = {}
      for (const [key, message] of Object.entries(prev)) {
        const at = Number(key)
        if (at === idx) continue
        shifted[at > idx ? at - 1 : at] = message
      }
      return shifted
    })

    // The removed frame leaves the selection and everything after it moves
    // up one. Read through the updater so this callback stays stable and
    // PhotoTile's memo holds.
    setSelection(prev => prev.filter(i => i !== idx).map(i => (i > idx ? i - 1 : i)))
    if (anchorRef.current !== null) {
      anchorRef.current = anchorRef.current === idx ? null : anchorRef.current > idx ? anchorRef.current - 1 : anchorRef.current
    }
  }, [])

  /**
   * Sends one file and writes the result to its tile.
   *
   * Removing a tile compacts every array, so the position a file started at
   * is not the position it finishes at. Addressing slots by a captured index
   * landed completions on the wrong tile or past the end: a tile could be
   * left 'uploading' for good, keeping Publish disabled, or worse, publish
   * one photo under another photo's caption, camera and film. The preview
   * URL stays with its tile for as long as the tile exists, so the slot is
   * looked up at write time and a vanished tile is skipped.
   */
  const uploadOne = useCallback(async (file: File, key: string, askForReview = false) => {
    const slotOf = () => previewUrlsRef.current.indexOf(key)
    const fail = (reason: string) => {
      const idx = slotOf()
      if (idx === -1) return
      setUploadStatus(prev => prev.map((s, j) => j === idx ? 'error' : s))
      setUploadErrors(prev => prev.map((e, j) => j === idx ? reason : e))
    }

    // Its tile was removed while it waited its turn, or the page was left.
    if (goneRef.current || slotOf() === -1) return

    // Refused here rather than after the whole file has gone up.
    if (file.size > VALIDATION_LIMITS.MAX_PHOTO_SIZE_MB * 1024 * 1024) {
      fail(`Larger than the ${VALIDATION_LIMITS.MAX_PHOTO_SIZE_MB} MB limit. Try exporting at a lower resolution.`)
      return
    }

    try {
      const formData = new FormData()
      formData.append('files', file)
      // Pass asUserId if uploading as another user
      if (asUserId) {
        formData.append('asUserId', asUserId)
      }
      if (askForReview) formData.append('review', '1')
      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      if (!res.ok) {
        const body = await res.clone().json().catch(() => null) as { failed?: { code?: string }[] } | null
        if (body?.failed?.[0]?.code === 'nudity') {
          setFlaggedKeys(prev => (prev.includes(key) ? prev : [...prev, key]))
        }
        fail(await apiErrorMessage(res, 'Could not upload this photo.'))
        return
      }
      const data = await res.json()
      const photoId: string = data.photos[0].id
      const idx = goneRef.current ? -1 : slotOf()
      if (idx === -1) {
        // removeImage, or leaving the page, had no id to clean up while this
        // was in flight, so the draft is orphaned on the server unless we
        // say so now.
        fetch('/api/upload/cleanup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [photoId] }),
        }).catch(() => {})
        return
      }
      photoIdsRef.current[idx] = photoId
      setUploadStatus(prev => prev.map((s, j) => j === idx ? 'done' : s))
    } catch {
      fail('Could not reach the server. Check your connection and try again.')
    }
  }, [asUserId])

  /**
   * The photos the check refused, sent again for an admin to look at. They are
   * stored as held: only the uploader and admins can see them until then.
   */
  const requestReview = useCallback(() => {
    for (const key of flaggedKeys) {
      const idx = previewUrlsRef.current.indexOf(key)
      const file = filesRef.current.get(key)
      if (idx === -1 || !file) continue
      setUploadStatus(prev => prev.map((s, j) => j === idx ? 'uploading' : s))
      setUploadErrors(prev => prev.map((e, j) => j === idx ? null : e))
      uploadOne(file, key, true)
    }
    setReviewKeys(prev => [...prev, ...flaggedKeys])
    setFlaggedKeys([])
  }, [flaggedKeys, uploadOne])

  const flaggedNow = flaggedKeys.filter(key => previews.includes(key))
  const reviewNow = reviewKeys.filter(key => previews.includes(key))

  const removeFlagged = useCallback(() => {
    // Highest first, so each removal leaves the remaining indexes valid.
    const indexes = flaggedKeys
      .map(key => previewUrlsRef.current.indexOf(key))
      .filter(i => i !== -1)
      .sort((x, y) => y - x)
    for (const i of indexes) removeImage(i)
    setFlaggedKeys([])
  }, [flaggedKeys, removeImage])

  const retryUpload = useCallback((idx: number) => {
    const key = previewUrlsRef.current[idx]
    const file = key ? filesRef.current.get(key) : undefined
    if (!key || !file) return
    // Asked for on the page, so the page is still here whatever was decided.
    goneRef.current = false
    setUploadStatus(prev => prev.map((s, j) => j === idx ? 'uploading' : s))
    setUploadErrors(prev => prev.map((e, j) => j === idx ? null : e))
    uploadOne(file, key)
  }, [uploadOne])

  /**
   * The photos the server no longer has, uploaded again from the files still
   * in hand. They come back as ordinary uploads and publish with the rest.
   */
  const addLostAgain = useCallback(() => {
    for (const key of lostKeys) {
      const idx = previewUrlsRef.current.indexOf(key)
      if (idx !== -1) retryUpload(idx)
    }
    setLostKeys([])
  }, [lostKeys, retryUpload])

  /**
   * Takes what was picked or dropped. Anything that is not a photo is left
   * out and named, once, under the drop area: a text file dropped with five
   * photos used to vanish without a word, and dropped alone did nothing.
   */
  const uploadFiles = useCallback(async (picked: File[]) => {
    const { images: files, skipped } = splitImageFiles(picked)
    if (picked.length > 0) setSkippedNote(skippedFilesMessage(skipped.map(file => file.name)))
    if (!files.length) return

    // Downscaled for display only — the original File is what gets uploaded.
    // Decoded a few at a time so a large drop cannot spike memory.
    const previewUrls = await createPreviewUrls(files)

    // Every array grows in one synchronous block, so a second drop landing
    // mid-decode appends after this one instead of writing over its tiles,
    // statuses and metadata.
    previewUrlsRef.current = [...previewUrlsRef.current, ...previewUrls]
    photoIdsRef.current = [...photoIdsRef.current, ...files.map(() => null)]

    setPreviews(prev => [...prev, ...previewUrls])
    setUploadStatus(prev => [...prev, ...files.map(() => 'uploading' as UploadStatus)])
    setUploadErrors(prev => [...prev, ...files.map(() => null)])
    setIndividualMeta(prev => [...prev, ...files.map(() => ({ ...EMPTY_META }))])
    for (let i = 0; i < files.length; i++) filesRef.current.set(previewUrls[i], files[i])

    // One at a time, so a large drop does not open thirty uploads at once.
    for (let i = 0; i < files.length; i++) await uploadOne(files[i], previewUrls[i])
  }, [uploadOne])

  const handleDrop = useCallback((e: React.DragEvent) => {
    // Files added mid-publish were left out of it and never cleaned up.
    if (publishing) return
    uploadFiles(Array.from(e.dataTransfer.files))
  }, [uploadFiles, publishing])

  const clearSelection = useCallback(() => {
    setSelection([])
    setEditOpen(false)
    anchorRef.current = null
  }, [])

  // Escape drops the selection. The selection bar does this where it is up;
  // side by side there is no bar, so the page listens itself, and leaves the
  // key alone where it already means something: a dialog, a list, a field.
  const selecting = selection.length > 0
  useEffect(() => {
    if (!selecting || !isWide) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // The dialog stack is asked, not the page: the header's search panel is
      // always in the document, open or not.
      if (isDialogOpen() || document.querySelector('[role="menu"], [role="listbox"]')) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      clearSelection()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selecting, isWide, clearSelection])

  /**
   * A camera or film missing from the catalog, added from a picker.
   *
   * It is set wherever the picker that asked was writing: the roll, or the
   * photos selected at that moment. It once always wrote to the roll, so
   * adding a camera while one photo was selected retagged every photo.
   */
  const startAddItem = (targets: number[]) => (type: 'camera' | 'film', typed: string) => {
    addItem.start(type, typed, item => {
      catalog.addItem(type, item)
      if (targets.length === 0) {
        const patch = fieldsForNewItem(type, item, bulkMeta)
        setBulkMeta(prev => ({ ...prev, ...fieldsForNewItem(type, item, prev) }))
        // With one photo the page's details are that photo's, so a value of
        // its own from when there were more must not shadow the new one.
        setIndividualMeta(prev => (prev.length === 1 ? prev.map(m => withoutFields(m, patch)) : prev))
      } else {
        setIndividualMeta(prev => prev.map((m, i) => (targets.includes(i) ? { ...m, ...fieldsForNewItem(type, item, m) } : m)))
      }
    })
  }

  /**
   * How many photos will publish with no camera, and how many with no film,
   * counted the way handlePublish resolves them, per photo, falling
   * back to the roll's details.
   *
   * It used to read `bulkMeta` alone, which got both directions wrong. Anyone
   * who shot two cameras on one trip and tagged each frame individually —
   * which is what the per-photo panel is for — was told they had not picked a
   * camera, and the only way past was a link reading "I'm not sure". The
   * reverse was silent: clear the camera on one frame of a tagged batch and
   * nothing was said about the one photo that really had none.
   */
  const missingMetadata = () => {
    const publishing = photoIdsRef.current
      .map((id, i) => (id && uploadStatus[i] === 'done' ? i : -1))
      .filter(i => i >= 0)
    return {
      total: publishing.length,
      camera: publishing.filter(i => !(individualMeta[i]?.cameraId || bulkMeta.cameraId)).length,
      film: publishing.filter(i => !(individualMeta[i]?.filmStockId || bulkMeta.filmStockId)).length,
    }
  }

  // Check for missing metadata before publishing
  const handlePublishClick = () => {
    // Said next to what is missing, with focus on the first of them.
    const needsAlbumName = !asUserId && albumChoice === NEW_ALBUM && !albumName.trim()
    setAlbumNameMissing(needsAlbumName)
    setConfirmMissing(!confirmedFilm)
    if (needsAlbumName) {
      albumNameRef.current?.focus()
      return
    }
    if (!confirmedFilm) {
      confirmRef.current?.focus()
      return
    }
    const missing = missingMetadata()

    if (missing.camera > 0 || missing.film > 0) {
      setMissingPrompt(missing)
    } else {
      handlePublish()
    }
  }

  const handlePublish = async () => {
    const ids = photoIdsRef.current
    // Every photo that reached the server. Re-sending one that already
    // published is a no-op; leaving out one that failed is the bug this
    // replaces.
    const doneIds = ids.filter((id, i): id is string => Boolean(id) && uploadStatus[i] === 'done')
    if (!doneIds.length) return
    setPublishing(true)
    setPublishError(null)
    setPublishErrors({})

    const photosToPublish = doneIds.length
    const failures: { index: number; reason: string }[] = []
    /** Photos the server answered 404 for: the upload itself is gone. */
    const lost: number[] = []
    let privateCount = 0

    await Promise.all(ids.map(async (id, i) => {
      if (!id || uploadStatus[i] !== 'done') return

      // The photo's own details where it has them, otherwise the roll's.
      const ind = individualMeta[i]
      const meta = {
        caption: ind.caption || bulkMeta.caption,
        cameraId: ind.cameraId || bulkMeta.cameraId,
        filmStockId: ind.filmStockId || bulkMeta.filmStockId,
        takenDate: ind.takenDate || bulkMeta.takenDate,
        // '' on a photo means it follows the roll.
        visibility: ind.visibility || bulkMeta.visibility || 'PUBLIC',
      }

      try {
        const res = await fetch(`/api/photos/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            caption: meta.caption || null,
            cameraId: meta.cameraId || null,
            filmStockId: meta.filmStockId || null,
            takenDate: meta.takenDate || null,
            visibility: meta.visibility,
          })
        })

        if (res.status === 404) {
          lost.push(i)
        } else if (!res.ok) {
          failures.push({ index: i, reason: await apiErrorMessage(res, 'Could not publish this photo.') })
        } else if (meta.visibility === 'PRIVATE' && !reviewKeys.includes(previewUrlsRef.current[i])) {
          privateCount++
        }
      } catch {
        failures.push({ index: i, reason: 'Could not reach the server. Check your connection and try again.' })
      }
    }))

    // A photo that fails to publish stays unpublished, and the cleanup job
    // deletes unpublished photos an hour later. Redirecting on failure — which
    // is what happened before — meant the upload was silently destroyed while
    // the page behaved as though it had worked.
    //
    // A 404 is a different failure: the photo is not on the server any more
    // (the hourly sweep took it, or it was deleted from another tab), so
    // publishing it again can never work. Its tile goes back to "did not
    // upload", which is true, and the page offers to upload it again.
    if (lost.length > 0) {
      const gone = new Set(lost)
      for (const i of lost) photoIdsRef.current[i] = null
      setUploadStatus(prev => prev.map((status, i) => (gone.has(i) ? 'error' : status)))
      setUploadErrors(prev => prev.map((reason, i) => (gone.has(i) ? 'This upload was lost.' : reason)))
      setLostKeys(lost.map(i => previewUrlsRef.current[i]).filter(Boolean))
    }
    if (failures.length > 0 || lost.length > 0) {
      const unpublished = failures.length + lost.length
      setPublishErrors(Object.fromEntries(failures.map(f => [f.index, f.reason])))
      setPublishing(false)
      setPublishError(
        failures.length === 0
          // The lost photos are spoken for by their own alert.
          ? null
          : unpublished === photosToPublish
            ? 'Nothing could be published. Your photos are still here, so try again.'
            : `${failures.length} of ${photosToPublish} photos could not be published. They are marked and are still here.${lost.length === 0 ? ' The rest were published.' : ''}`
      )
      return
    }

    // Every photo is published from here on, so leaving no longer asks and
    // no longer cleans up, whatever becomes of the roll and the album.
    publishedRef.current = true
    setPublished(true)

    // One upload is one roll. Best effort: the photos are published either
    // way, so a failure is said and the publish goes on. The server leaves
    // out photos given their own camera or film, and makes no roll of fewer
    // than two.
    let rollId: string | null = rollIdRef.current
    if (doneIds.length >= 2 && !rollSettledRef.current) {
      let rollProblem: string | null = null
      try {
        const res = await fetch('/api/upload/roll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: doneIds,
            title: rollTitle.trim() || null,
            cameraId: bulkMeta.cameraId || null,
            filmStockId: bulkMeta.filmStockId || null,
          }),
        })
        if (res.ok) {
          rollSettledRef.current = true
          const made = await res.json().catch(() => null) as { rollId?: string | null } | null
          rollId = rollIdRef.current = made?.rollId ?? null
        } else {
          rollProblem = await apiErrorMessage(res, '')
        }
      } catch {
        rollProblem = 'Could not reach the server.'
      }
      if (rollProblem !== null) {
        toast(`Your photos were published, but not grouped into a roll. ${rollProblem}`.trim(), 'error')
      }
    }

    let album: { id: string; name: string } | null = null

    const existingAlbumId = albumChoice && albumChoice !== NEW_ALBUM ? albumChoice : ''
    if (!asUserId && (existingAlbumId || (albumChoice === NEW_ALBUM && albumName.trim()))) {
      let albumRes: Response | null = null

      // Wrapped, because this runs *after* the photos are published: a throw
      // here left the button on "Publishing..." for good, over an upload that
      // had actually succeeded, which invites pressing it again.
      try {
        if (existingAlbumId) {
          albumRes = await fetch(`/api/albums/${existingAlbumId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ addPhotoIds: doneIds })
          })
          if (albumRes.ok) {
            album = { id: existingAlbumId, name: catalog.albums?.find(a => a.id === existingAlbumId)?.name ?? '' }
          }
        } else {
          albumRes = await fetch('/api/albums', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: albumName.trim(),
              public: albumPublic,
              photoIds: doneIds
            })
          })
          if (albumRes.ok) {
            // Safe to consume the body here: the failure path below only
            // reads it when the response was not ok.
            const created = await albumRes.json().catch(() => null)
            if (created?.id) album = { id: created.id, name: albumName.trim() }
          }
        }
      } catch {
        setPublishing(false)
        setPublishError('Your photos were published, but the album could not be saved.')
        return
      }

      // The photos are published either way; only the album step failed, so
      // this reports that rather than discarding the whole upload.
      if (albumRes && !albumRes.ok) {
        setPublishing(false)
        setPublishError(
          await apiErrorMessage(albumRes, 'Your photos were published, but the album could not be saved.')
        )
        return
      }
    }

    /**
     * Where the upload lands, and what it says there.
     *
     * It used to be `/`, and then the photographer's page in its random
     * order: neither shows what was just published. The confirmation is said
     * on arrival, not here, because the page it is about is the next one.
     */
    const place = publishPlace({ rollId, album, username: uploaderUsername })
    const destination = publishDestination(place)
    const message = publishedMessage({
      place,
      total: photosToPublish,
      // Photos sent for review are published but not public.
      waiting: reviewKeys.filter(key => previewUrlsRef.current.includes(key)).length,
      privateCount,
      own: !asUserId,
    })
    onArrival(destination.split('?')[0], () => toast(message, 'success'))
    // Busy stays on: the next page is loading, and a second press must not
    // publish again.
    router.push(destination)
  }

  // Redirecting from the render body is a side effect during render, which
  // React is free to run more than once or discard; an effect is where a
  // navigation belongs. The page's shape meanwhile, rather than the
  // signed-out form or a blank screen.
  useEffect(() => {
    if (status === 'unauthenticated') router.replace(loginHrefHere())
  }, [status, router])

  if (status === 'loading' || status === 'unauthenticated') return <LoadingPage />

  // Still finding the account an admin is uploading for.
  if (asUserId && loadingTargetUser) return <LoadingPage />

  const doneCount = uploadStatus.filter(s => s === 'done').length
  const uploadingCount = uploadStatus.filter(s => s === 'uploading').length
  const failedCount = uploadStatus.filter(s => s === 'error').length

  /**
   * What the fields show for a selection: the value every selected photo
   * shares, or nothing when they differ. `mixed` says which fields differ, so
   * an empty field can tell "these disagree" apart from "none is set".
   */
  const mixed = new Set<string>()
  const selectionMeta = Object.fromEntries(META_FIELDS.map(f => {
    const values = new Set(selection.map(i => individualMeta[i]?.[f] ?? ''))
    if (values.size > 1) mixed.add(f)
    return [f, values.size === 1 ? [...values][0] : '']
  })) as PhotoMeta
  const NONE_MIXED: ReadonlySet<string> = new Set()

  // Only the field that changed is written, so setting a camera on six photos
  // that each carry their own caption leaves the captions alone.
  const updateSelection = (patch: Partial<PhotoMeta>) => {
    const chosen = new Set(selection)
    setIndividualMeta(prev => prev.map((m, i) => (chosen.has(i) ? { ...m, ...patch } : m)))
  }
  const updateRoll = (patch: Partial<PhotoMeta>) => setBulkMeta(prev => ({ ...prev, ...patch }))

  /**
   * One photo is not a roll. Its details are the page's details, so selecting
   * it edits the same fields with no "Same as the roll" fallback, and a value
   * of its own left from when there were more photos is shown and replaced
   * rather than hidden behind the roll's.
   */
  const single = previews.length === 1
  const pageMeta: PhotoMeta = single && individualMeta[0]
    ? Object.fromEntries(META_FIELDS.map(f => [f, individualMeta[0][f] || bulkMeta[f]])) as PhotoMeta
    : bulkMeta
  const updatePage = (patch: Partial<PhotoMeta>) => {
    updateRoll(patch)
    if (single) setIndividualMeta(prev => prev.map(m => withoutFields(m, patch)))
  }
  const pageFields = (
    <DetailsFields
      scope="roll"
      count={previews.length}
      meta={pageMeta}
      mixed={NONE_MIXED}
      roll={pageMeta}
      onChange={updatePage}
      cameras={catalog.cameras}
      films={catalog.films}
      gearFailed={catalog.gearFailed}
      onRetryGear={catalog.retryGear}
      onAddNew={startAddItem([])}
    />
  )

  // Side by side, the panel edits what is selected. Stacked, it stays on the
  // roll and the selection is edited in a dialog, opened from the bar. With
  // one photo the panel already edits it, so it does not switch.
  const panelOnSelection = selecting && isWide && !single
  const selectionFields = single ? pageFields : (
    <DetailsFields
      scope="photos"
      count={selection.length}
      meta={selectionMeta}
      mixed={mixed}
      roll={bulkMeta}
      onChange={updateSelection}
      cameras={catalog.cameras}
      films={catalog.films}
      gearFailed={catalog.gearFailed}
      onRetryGear={catalog.retryGear}
      onAddNew={startAddItem(selection)}
    />
  )
  const selectionTitle = selection.length === 1 ? 'Details for 1 selected photo' : `Details for ${selection.length} selected photos`
  const hasPhotos = previews.length > 0
  // Lost uploads that are still waiting to be added again.
  const lostNow = lostKeys.filter(key => {
    const at = previews.indexOf(key)
    return at !== -1 && uploadStatus[at] === 'error'
  })

  /**
   * "Add camera and film" in the prompt goes to the field it is about. The
   * dialog hands focus back to Publish as it closes, which on a phone is a
   * screen below the pickers, so the first empty one is focused after that
   * and brought into view. A selection is dropped first: the panel has to be
   * showing the details the prompt counted.
   */
  const goToMissingField = (missing: { camera: number; film: number }) => {
    setMissingPrompt(null)
    clearSelection()
    const label = missing.camera > 0 ? 'Camera' : 'Film'
    setTimeout(() => {
      const field = [...(detailsRef.current?.querySelectorAll<HTMLInputElement>('input[role="combobox"]') ?? [])]
        .find(input => input.labels?.[0]?.textContent?.trim() === label)
      if (!field) return
      field.scrollIntoView({ block: 'center' })
      field.focus({ preventScroll: true })
    }, 50)
  }

  return (
    <PageShell header={<ClientHeader />}>
      <PageMain>
        {targetUser && (
          <Alert tone="warning" className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <p>
              These photos will belong to <span className="font-bold">@{targetUser.username}</span>
              {targetUser.name && <span> ({targetUser.name})</span>}, not to you.
            </p>
            {/* A link, so leaving goes through the same prompt as any other. */}
            <ButtonLink href="/admin" variant="outline" size="sm">Cancel</ButtonLink>
          </Alert>
        )}

        <PageHeader title={targetUser ? `Upload for @${targetUser.username}` : 'Upload photos'} />

        {/* Three blocks: add photos, the details, the photos. Side by side
            the details stand beside the other two. Stacked they come second,
            ahead of the grid: a long roll would otherwise push the camera,
            the film and Publish a dozen rows down, where a first visit never
            finds them. The second row takes the spare height, so a tall
            panel does not pull the grid away from the drop area. */}
        <div className={selecting && !isWide ? SELECTION_BAR_ROOM : undefined}>
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-5 lg:grid-rows-[auto_1fr]">
            <div className="lg:col-span-3 lg:row-start-1">
              {/* sr-only on the input, not `hidden`.
                  Tailwind's `hidden` is display:none, which takes the input
                  out of the tab order and out of the accessibility tree, and
                  a <label> cannot be focused in its place. Nothing else here
                  opens a file dialog and the drop zone needs a pointer, so
                  uploading could not be done from a keyboard at all. sr-only
                  keeps it in the tab order and invisible, and focus-within
                  puts the ring on the zone so the focus can be seen. */}
              <DropZone onDrop={handleDrop} compact={hasPhotos}>
                <input
                  type="file"
                  multiple
                  accept={IMAGE_FILE_ACCEPT}
                  disabled={publishing}
                  onChange={e => { uploadFiles(Array.from(e.target.files || [])); e.target.value = '' }}
                  className="sr-only"
                  id={`${fid}-files`}
                />
                <label htmlFor={`${fid}-files`} className={`block ${publishing ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}>
                  {!hasPhotos && (
                    <span className="mx-auto mb-3 flex justify-center text-neutral-400 opacity-50">
                      <PhotoIcon size={10} />
                    </span>
                  )}
                  {/* Drawn as a button: on a phone there is nothing to drop,
                      and a dashed box alone does not say it can be tapped. */}
                  {/* The screen's one primary action until there are photos;
                      after that it is Publish. */}
                  <span className={buttonClass(hasPhotos ? 'secondary' : 'primary')}>{hasPhotos ? 'Add more photos' : 'Choose photos'}</span>
                  {!hasPhotos && (
                    <span className="mt-3 block text-sm text-neutral-400 pointer-coarse:hidden">or drop them here</span>
                  )}
                  <span className={`block text-xs text-neutral-500 ${hasPhotos ? 'mt-2' : 'mt-1 pointer-coarse:mt-3'}`}>
                    JPG, PNG, TIFF or HEIC, up to {VALIDATION_LIMITS.MAX_PHOTO_SIZE_MB} MB each
                  </span>
                </label>
              </DropZone>
              {skippedNote && (
                <Alert tone="warning" className="mt-3 flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words">{skippedNote}</p>
                  <Button variant="ghost" size="sm" className="pointer-fine:-my-1 shrink-0" onClick={() => setSkippedNote(null)}>
                    Dismiss
                  </Button>
                </Alert>
              )}
            </div>

            <div className={`lg:col-span-2 lg:col-start-4 lg:row-span-2 lg:row-start-1 ${hasPhotos ? '' : 'hidden lg:block'}`}>
              {!hasPhotos ? (
                /* The form asked for a caption, a camera and a film for
                   photos that did not exist yet, over "Publish 0 photos".
                   Adding photos is the first step, so it is the only thing
                   the page asks for until it is done. On a phone this box is
                   not drawn at all. */
                <div className="border border-dashed border-neutral-800 p-5">
                  <h2 className="font-semibold text-white">Roll details</h2>
                  <p className="mt-1 text-sm text-neutral-500">Camera, film and who can see the photos.</p>
                </div>
              ) : (
                <section
                  ref={detailsRef}
                  aria-labelledby={`${fid}-panel-title`}
                  // The selection's white, so the panel and the ringed tiles
                  // read as one thing while it is on them.
                  className={`space-y-5 border bg-neutral-900/50 p-5 ${panelOnSelection ? 'border-neutral-300' : 'border-neutral-800'}`}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-4">
                    <div className="min-w-0">
                      <h2 id={`${fid}-panel-title`} className="font-semibold text-white">
                        {panelOnSelection ? selectionTitle : detailsTitle(previews.length)}
                      </h2>
                      <p className="mt-1 text-xs text-neutral-400" role="status" aria-live="polite">
                        {uploadingCount > 0
                          ? `${uploadingCount} of ${previews.length} uploading…`
                          : doneCount === previews.length
                            ? `${plural(doneCount, 'photo')} uploaded`
                            : `${doneCount} of ${previews.length} uploaded`}
                      </p>
                    </div>
                    {/* The one way back to the roll, on the thing it leaves. */}
                    {panelOnSelection && (
                      <Button variant="ghost" size="sm" className="pointer-fine:-my-1 shrink-0" onClick={clearSelection}>
                        Clear
                      </Button>
                    )}
                  </div>

                  {panelOnSelection ? selectionFields : (
                    <>
                      {pageFields}

                      {/* One photo is not a roll, so there is nothing to title. */}
                      {previews.length > 1 && (
                        <div>
                          <FieldLabel htmlFor={`${fid}-roll-title`} optional>Roll title</FieldLabel>
                          <FieldInput
                            id={`${fid}-roll-title`}
                            type="text"
                            value={rollTitle}
                            onChange={e => setRollTitle(e.target.value)}
                            maxLength={ROLL_TITLE_MAX}
                            counter
                          />
                        </div>
                      )}

                      {/* Not offered when uploading as someone else. The
                          album request is made as the admin, and an album
                          only takes its creator's photos, so it failed every
                          time after the photos published. */}
                      {!asUserId && (
                        <AlbumField
                          choice={albumChoice}
                          onChoice={choice => { setAlbumChoice(choice); setAlbumNameMissing(false) }}
                          albums={catalog.albums}
                          albumsFailed={catalog.albumsFailed}
                          onRetryAlbums={catalog.retryAlbums}
                          name={albumName}
                          onName={name => { setAlbumName(name); setAlbumNameMissing(false) }}
                          nameMissing={albumNameMissing}
                          nameRef={albumNameRef}
                          isPublic={albumPublic}
                          onPublic={setAlbumPublic}
                          disabled={publishing}
                        />
                      )}
                    </>
                  )}

                  <div className="space-y-3 border-t border-neutral-800 pt-5">
                    <FilmConfirmation
                      single={previews.length === 1}
                      checked={confirmedFilm}
                      onChange={checked => { setConfirmedFilm(checked); setConfirmMissing(false) }}
                      inputRef={confirmRef}
                      error={confirmMissing ? 'Tick this to publish.' : null}
                    />

                    {/* The photos are a scroll away on a phone, so what their
                        tiles mark is also said here, beside the button. */}
                    {failedCount > lostNow.length && uploadingCount === 0 && !publishError && (
                      <Alert tone="warning">
                        {failedCount - lostNow.length === 1
                          ? '1 photo did not upload and will not be published.'
                          : `${failedCount - lostNow.length} photos did not upload and will not be published.`}
                      </Alert>
                    )}

                    {/* A failed publish used to log to the console and
                        redirect to the home page regardless, so the photos
                        looked published, were not, and were deleted an hour
                        later by the cleanup job. Now it stays put and says
                        what happened. */}
                    {publishError && <Alert>{publishError}</Alert>}

                    {/* The server no longer has these, so "Try publishing
                        again" could never work for them. The files are still
                        in hand, so they can go up again from here. */}
                    {lostNow.length > 0 && (
                      <Alert>
                        <p>
                          {lostNow.length === 1
                            ? '1 upload was lost, so that photo was not published.'
                            : `${lostNow.length} uploads were lost, so those photos were not published.`}
                        </p>
                        <Button size="sm" variant="secondary" className="mt-3" onClick={addLostAgain}>
                          Add {lostNow.length === 1 ? 'the photo' : 'the photos'} again
                        </Button>
                      </Alert>
                    )}

                    {/* Held only while it cannot work, and the label or the
                        alert above says why. */}
                    <Button
                      onClick={handlePublishClick}
                      disabled={publishing || doneCount === 0 || uploadingCount > 0}
                      size="lg"
                      fullWidth
                    >
                      {publishing
                        ? <><Spinner size="sm" /> Publishing…</>
                        : uploadingCount > 0
                          ? `Uploading ${uploadingCount}…`
                          : publishError
                            ? 'Try publishing again'
                            : doneCount === 0
                              ? 'Publish'
                              : `Publish ${plural(doneCount, 'photo')}`}
                    </Button>
                  </div>
                </section>
              )}
            </div>

            {hasPhotos && (
              <div className="space-y-3 lg:col-span-3 lg:col-start-1 lg:row-start-2">
                {/* What happens to photos sent for review, which otherwise
                    look finished once they upload. Publishing is still the
                    step that sets their camera, film and caption. */}
                {reviewNow.length > 0 && flaggedNow.length === 0 && (
                  <Alert tone="neutral">
                    <p>
                      {reviewNow.length === 1 ? '1 photo is waiting for review.' : `${reviewNow.length} photos are waiting for review.`}
                    </p>
                    <p className="mt-1 text-neutral-400">
                      Publish {reviewNow.length === 1 ? 'it' : 'them'} with the rest. {reviewNow.length === 1 ? 'It goes' : 'They go'} public
                      once an admin approves, and you will get a notification either way.
                    </p>
                  </Alert>
                )}

                {/* Once for every refused photo, rather than a sentence
                    squeezed into each thumbnail. */}
                {flaggedNow.length > 0 && (
                  <Alert tone="warning">
                    <p>
                      {flaggedNow.length === 1
                        ? '1 photo looks like it contains nudity, so it was not uploaded.'
                        : `${flaggedNow.length} photos look like they contain nudity, so they were not uploaded.`}
                    </p>
                    <p className="mt-1 text-neutral-300">
                      The guidelines do not allow nudity. If the check got it wrong, ask for a review: an admin will look,
                      and only you can see {flaggedNow.length === 1 ? 'it' : 'them'} until then.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" disabled={publishing} onClick={requestReview}>
                        Ask for a review
                      </Button>
                      <Button size="sm" variant="ghost" disabled={publishing} onClick={removeFlagged}>
                        Remove {flaggedNow.length === 1 ? 'it' : 'them'}
                      </Button>
                    </div>
                  </Alert>
                )}

                {previews.length > 1 && (
                  <p className="text-xs text-neutral-400">Select photos to give them their own details.</p>
                )}

                <div className={TILE_GRID}>
                  {previews.map((url, i) => (
                    <PhotoTile
                      key={url}
                      url={url}
                      index={i}
                      selected={selection.includes(i)}
                      status={publishErrors[i] ? 'error' : uploadStatus[i]}
                      error={publishErrors[i] ?? uploadErrors[i] ?? null}
                      // Own details against what? With one photo there is no roll.
                      hasOwnDetails={!single && hasOwnDetails(individualMeta[i])}
                      locked={publishing}
                      retryable={uploadStatus[i] === 'error' && !publishErrors[i]}
                      review={flaggedKeys.includes(url) ? 'flagged' : reviewKeys.includes(url) ? 'requested' : null}
                      onSelect={toggleSelected}
                      onRemove={removeImage}
                      onRetry={retryUpload}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </PageMain>

      {/* Stacked, the selection is named in the bar and edited in a dialog,
          where the fields are in view. Side by side the panel does both. */}
      {!isWide && (
        <SelectionBar count={selection.length} onClear={clearSelection}>
          <Button variant="secondary" onClick={() => setEditOpen(true)}>Edit details</Button>
        </SelectionBar>
      )}
      {!isWide && selecting && (
        // The pickers open a list below themselves, which a scrolling dialog
        // would clip, so this one does not scroll.
        <Modal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          title={selectionTitle}
          size="md"
          scrolls={false}
          busy={addItem.open}
        >
          <div className="p-4">{selectionFields}</div>
          <ModalFooter>
            {/* Changes are already on the photos, so there is nothing to
                cancel: done means back to the roll. */}
            <Button onClick={clearSelection}>Done</Button>
          </ModalFooter>
        </Modal>
      )}

      {leaveGuard}

      {addItem.dialog}

      {missingPrompt && (
        <MissingMetadataModal
          missing={missingPrompt}
          onContinue={() => {
            setMissingPrompt(null)
            handlePublish()
          }}
          onCancel={() => setMissingPrompt(null)}
          onAdd={() => goToMissingField(missingPrompt)}
        />
      )}
    </PageShell>
  )
}

// Wrap with Suspense for useSearchParams
export default function ClassicUpload() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <UploadPageContent />
    </Suspense>
  )
}
