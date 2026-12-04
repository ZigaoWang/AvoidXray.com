'use client'

import { useMemo, useState } from 'react'
import Button from '@/components/ui/Button'
import EmptyState, { PhotoIcon } from '@/components/ui/EmptyState'
import SegmentedButtons from '@/components/ui/SegmentedButtons'
import PhotoBrowser, { type BrowserPhoto } from '@/components/PhotoBrowser'
import ReorderGrid from '@/components/ReorderGrid'

export type PickerPhoto = BrowserPhoto

type View = 'album' | 'all'

/**
 * The photos of an album, on the form that creates one and the form that
 * edits one.
 *
 * Two views of one list. "In this album" is the album itself: its photos in
 * the order it shows them, each one movable and removable. "Add photos" is
 * PhotoBrowser over everything the owner has uploaded, with the album's
 * photos ticked.
 *
 * `photoIds` is the album in order, and the form owns it, so the order is
 * saved with everything else by the form's one Save. Members are resolved to
 * thumbnails from the album's own response (`pinned`) plus whatever has been
 * browsed, so the album's grid never depends on paging.
 */
export default function AlbumPhotoPicker({
  photoIds,
  onChange,
  pinned = [],
  startOn,
}: {
  /** The album's photos, in the album's order. */
  photoIds: string[]
  onChange: (next: string[]) => void
  /** The album's current members, which its own response already carries. */
  pinned?: PickerPhoto[]
  /** A new album opens on everything there is to add; an existing one opens on itself. */
  startOn: View
}) {
  const [view, setView] = useState<View>(startOn)
  /** Photos the browser has shown, so a member has a tile whatever page it is on. */
  const [seen, setSeen] = useState<Record<string, PickerPhoto>>({})

  const selected = useMemo(() => new Set(photoIds), [photoIds])

  /**
   * The browser hands back a whole set. What was in the album keeps its
   * place, and what is new goes on the end in the order it was picked.
   */
  const applySelection = (next: Set<string>) => {
    onChange([...photoIds.filter(id => next.has(id)), ...[...next].filter(id => !selected.has(id))])
  }

  const items = useMemo(() => {
    const byId: Record<string, PickerPhoto> = { ...seen }
    for (const photo of pinned) byId[photo.id] = photo
    return photoIds.map(id => ({ id, src: byId[id]?.thumbnailPath ?? '', label: byId[id]?.caption ?? undefined }))
  }, [seen, pinned, photoIds])

  return (
    <div>
      <SegmentedButtons
        label="Photos"
        className="mb-4"
        active={view}
        onChange={setView}
        options={[
          { value: 'album', label: `In this album (${photoIds.length.toLocaleString('en-US')})` },
          { value: 'all', label: 'Add photos' },
        ] as const}
      />

      {/* The browser stays mounted: it holds the filters and the page
          somebody was on, and looking at the album should not lose them. */}
      <div className={view === 'all' ? '' : 'hidden'}>
        <PhotoBrowser
          mode="pick"
          selected={selected}
          onSelectedChange={applySelection}
          pinned={pinned}
          onSeen={setSeen}
        />
      </div>

      {view === 'album' && (
        items.length === 0 ? (
          <EmptyState
            icon={<PhotoIcon />}
            size="compact"
            message="No photos in this album yet"
            actions={<Button variant="outline" size="sm" onClick={() => setView('all')}>Add photos</Button>}
          />
        ) : (
          <ReorderGrid
            items={items}
            onReorder={next => onChange(next.map(item => item.id))}
            onRemove={id => onChange(photoIds.filter(other => other !== id))}
          />
        )
      )}
    </div>
  )
}
