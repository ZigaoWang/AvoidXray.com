'use client'

import { Suspense, useCallback, useState } from 'react'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import AddToAlbumDialog from '@/components/AddToAlbumDialog'
import { apiErrorMessage } from '@/lib/apiError'
import { useToast } from '@/components/ui/Toast'
import PhotoBrowser, { type BrowserPhoto } from '@/components/PhotoBrowser'
import EditDetailsDialog from '@/components/EditDetailsDialog'
import ExportSelection from '@/components/ExportSelectionButton'
import SelectionBar, { SELECTION_BAR_ROOM } from '@/components/SelectionBar'
import type { ExportPhoto } from '@/components/ExportDialog'
import { BULK_BATCH, BatchFailure, inBatches } from '@/lib/batches'
import { displayName } from '@/lib/seo/alt'
import OverflowMenu from '@/components/ui/OverflowMenu'
import { plural } from '@/lib/plural'

/**
 * A selected photo as the export dialog wants it. The catalog rows arrive as
 * objects and the dialog wants the line a person would read, which is what
 * displayName builds: the same "Kodak Gold 200" the photo page hands it.
 */
function forExport(photo: BrowserPhoto): ExportPhoto {
  return {
    id: photo.id,
    width: photo.width ?? 0,
    height: photo.height ?? 0,
    camera: displayName(photo.camera),
    filmStock: displayName(photo.filmStock),
    takenDate: photo.takenDate ?? null,
    caption: photo.caption,
    thumbnailPath: photo.thumbnailPath,
  }
}

/**
 * Bulk editing for your own photos.
 *
 * Everything here acts on a selection, and only the fields filled in are
 * sent, so setting the film on forty photos does not also blank their
 * captions. The browsing, the filters and the selection are PhotoBrowser's,
 * which the album form uses too. What is left here is what this screen does
 * that the album form does not: change the photos.
 */
export default function ManagePhotos() {
  const { toast } = useToast()

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState(0)
  /** Which of the selection's dialogs is open, if any. */
  const [dialog, setDialog] = useState<'edit' | 'album' | 'export' | 'delete' | null>(null)
  /** Bumped to make the browser re-read the list after a change lands. */
  const [revision, setRevision] = useState(0)

  const clear = useCallback(() => setSelected(new Set()), [])

  /** Rejects with what to show in the dialog when the change, or part of it, did not apply. */
  const apply = async (changes: Record<string, string | null>) => {
    const ids = [...selected]
    if (ids.length === 0 || Object.keys(changes).length === 0) return
    setProgress(0)
    try {
      const updated = await inBatches(
        ids,
        async batch => {
          const res = await fetch('/api/photos/bulk', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: batch, changes }),
          })
          if (!res.ok) throw new Error(await apiErrorMessage(res, 'Could not apply the changes'))
          return res.json()
        },
        data => data.updated ?? 0,
        { onProgress: setProgress },
      )
      toast(`Updated ${plural(updated, 'photo')}`, 'success')
      setDialog(null)
      setRevision(r => r + 1)
    } catch (error) {
      const failure = error as Partial<BatchFailure>
      const message = failure.message || 'Could not reach the server'
      if ((failure.done ?? 0) > 0) {
        setRevision(r => r + 1)
        throw new Error(`Updated ${failure.done} of ${ids.length} photos. The rest were not changed: ${message}`)
      }
      throw new Error(message)
    } finally {
      setProgress(0)
    }
  }

  const removeSelected = async () => {
    const ids = [...selected]
    try {
      const deleted = await inBatches(
        ids,
        async batch => {
          const res = await fetch('/api/photos/bulk', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: batch }),
          })
          if (!res.ok) throw new Error(await apiErrorMessage(res, 'Could not delete the photos'))
          return res.json()
        },
        data => data.deleted ?? 0,
        { onProgress: setProgress },
      )
      toast(`Deleted ${plural(deleted, 'photo')}`, 'success')
      setSelected(new Set())
      setDialog(null)
      setRevision(r => r + 1)
    } catch (error) {
      const failure = error as Partial<BatchFailure>
      const message = failure.message || 'Could not reach the server'
      // The batches before the failure are gone. Left selected and on screen
      // they would read as still there.
      if ((failure.done ?? 0) > 0) {
        toast(`Deleted ${failure.done} of ${ids.length} photos. The rest could not be deleted: ${message}`, 'error')
        const gone = failure.processed ?? []
        setSelected(current => {
          const next = new Set(current)
          for (const id of gone) next.delete(id)
          return next
        })
        setRevision(r => r + 1)
      } else {
        toast(message, 'error')
      }
    } finally {
      setProgress(0)
    }
  }

  const n = selected.size
  const photos = plural(n, 'photo')

  return (
    <div className={SELECTION_BAR_ROOM}>
      <PhotoBrowser
        mode="manage"
        refreshToken={revision}
        selected={selected}
        onSelectedChange={setSelected}
        footer={({ photoOf }) => {
          const known = [...selected].map(photoOf).filter((p): p is BrowserPhoto => Boolean(p))
          return (
            <>
              <SelectionBar
                count={n}
                onClear={clear}
                // A phone's bar is two rows: the count with this menu, then
                // the two actions used most. Delete is last in the menu.
                more={
                  <div className="sm:hidden">
                    <OverflowMenu
                      text="More"
                      up
                      label="More actions for the selected photos"
                      items={[
                        { label: 'Frame & watermark', onSelect: () => setDialog('export') },
                        { label: `Delete ${photos}`, destructive: true, startsGroup: true, onSelect: () => setDialog('delete') },
                      ]}
                    />
                  </div>
                }
              >
                <Button variant="outline" size="sm" onClick={() => setDialog('album')}>
                  Add to album
                </Button>
                <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>
                  Edit details
                </Button>
                {/* From sm the bar is one row with room for all four. */}
                <div className="hidden sm:contents">
                  <Button variant="outline" size="sm" onClick={() => setDialog('export')}>
                    Frame & watermark
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => setDialog('delete')}>
                    Delete
                  </Button>
                </div>
              </SelectionBar>

              <EditDetailsDialog
                open={dialog === 'edit'}
                count={n}
                fields={['camera', 'film', 'date', 'visibility', 'caption']}
                allowAdd={false}
                // A photo the browser has not shown is one it knows nothing
                // about, so it counts as possibly in a roll.
                inRolls={known.length < n || known.some(p => p.rollId)}
                progress={progress && n > BULK_BATCH ? `Applying ${progress} of ${n}…` : undefined}
                onApply={apply}
                onClose={() => setDialog(null)}
              />

              {/* Its dialog is loaded on first use. A boundary of its own,
                  so loading it does not suspend the page around it: that hid
                  the grid for a moment and dropped focus to the body, which
                  is where it was then returned on close. */}
              <Suspense fallback={null}>
                <ExportSelection
                  open={dialog === 'export'}
                  onClose={() => setDialog(null)}
                  photos={known.map(forExport)}
                  selectedCount={n}
                  onExportedBatch={ids => setSelected(was => {
                    const next = new Set(was)
                    for (const id of ids) next.delete(id)
                    return next
                  })}
                />
              </Suspense>
            </>
          )
        }}
      />

      <AddToAlbumDialog
        open={dialog === 'album'}
        onClose={() => setDialog(null)}
        photoIds={[...selected]}
      />

      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Delete ${photos}?`}
        confirmLabel={`Delete ${photos}`}
        busyLabel={progress && n > BULK_BATCH ? `Deleting ${progress} of ${n}…` : 'Deleting…'}
        onConfirm={removeSelected}
        onClose={() => setDialog(null)}
      >
        {n === 1 ? 'This photo is' : `These ${n.toLocaleString('en-US')} photos are`} deleted permanently, with {n === 1 ? 'its' : 'their'} likes
        and comments. This cannot be undone.
      </ConfirmDialog>
    </div>
  )
}
