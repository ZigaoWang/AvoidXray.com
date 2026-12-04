'use client'

import { useState } from 'react'
import { tileCornerClass } from '@/components/SelectableTile'
import { focusRing } from '@/components/ui/focus'

/** `src` is empty for a photo whose thumbnail is not known; it still has a place and can be moved. */
export interface ReorderItem { id: string; src: string; label?: string }

/** `list` with the item at `from` moved to `to`; unchanged when `to` is off either end. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/**
 * TILE_GRID's columns from `sm` up, two on a phone. Each tile carries three
 * 44px controls under a finger (remove, earlier, later); at TILE_GRID's three
 * columns a tile was 109px wide and the controls covered most of the photo.
 * Two columns make it about 167px, so the photo shows between them.
 */
const REORDER_GRID = 'grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6'

const arrowClass = `grid h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11 place-items-center bg-black/60 text-white hover:bg-black/80 disabled:invisible ${focusRing}`

/**
 * Photos in an order the owner sets: an album's, a roll's. Drag one onto
 * another's place, or move it with its arrows on a phone or a keyboard.
 * Saving is the caller's; this only reports each new order, and each removal
 * when the caller takes them.
 */
export default function ReorderGrid({ items, onReorder, onRemove, numbered = false }: {
  items: ReorderItem[]
  onReorder: (next: ReorderItem[]) => void
  /** Adds a remove control to each photo's corner. */
  onRemove?: (id: string) => void
  /** Numbers on each photo, for a roll. */
  numbered?: boolean
}) {
  const [dragging, setDragging] = useState<number | null>(null)
  return (
    <ol className={REORDER_GRID}>
      {items.map((item, i) => {
        const name = item.label?.trim() || `photo ${i + 1}`
        return (
          <li
            key={item.id}
            draggable
            onDragStart={() => setDragging(i)}
            onDragOver={event => {
              event.preventDefault()
              if (dragging !== null && dragging !== i) { onReorder(moveItem(items, dragging, i)); setDragging(i) }
            }}
            onDragEnd={() => setDragging(null)}
            className={`group relative aspect-square cursor-grab overflow-hidden bg-neutral-900 ${dragging === i ? 'opacity-40' : ''}`}
          >
            {item.src && (
              // eslint-disable-next-line @next/next/no-img-element -- a stored thumbnail, public or signed for the owner
              <img src={item.src} alt={item.label ?? ''} className="h-full w-full object-contain" draggable={false} />
            )}
            {numbered && <span className="absolute left-1.5 top-1.5 bg-black/70 px-1 text-xs tabular-nums text-white">{i + 1}</span>}
            {onRemove && (
              <button type="button" aria-label={`Remove ${name}`} onClick={() => onRemove(item.id)} className={tileCornerClass}>
                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            )}
            <div className="absolute inset-x-0 bottom-0 flex justify-between">
              <button type="button" aria-label={`Move ${name} earlier`} disabled={i === 0} onClick={() => onReorder(moveItem(items, i, i - 1))} className={arrowClass}>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
              </button>
              <button type="button" aria-label={`Move ${name} later`} disabled={i === items.length - 1} onClick={() => onReorder(moveItem(items, i, i + 1))} className={arrowClass}>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
