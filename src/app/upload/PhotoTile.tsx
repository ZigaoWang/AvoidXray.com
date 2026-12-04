'use client'

import { memo } from 'react'
import SelectableTile, { tileCornerClass } from '@/components/SelectableTile'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import Spinner from '@/components/ui/Spinner'
import type { UploadStatus } from './types'

/**
 * One tile in the upload grid.
 *
 * Memoized because the grid re-renders on every keystroke in the caption
 * field, and with fifty tiles that meant fifty image elements being
 * reconciled per character. Only the tile whose own props changed re-renders
 * now.
 */
const PhotoTile = memo(function PhotoTile({
  url,
  index,
  selected,
  status,
  error,
  hasOwnDetails,
  locked,
  retryable,
  review,
  onSelect,
  onRemove,
  onRetry,
}: {
  url: string
  index: number
  selected: boolean
  status: UploadStatus
  error: string | null
  hasOwnDetails: boolean
  /** While publishing, when removing a photo would delete its files mid-publish. */
  locked: boolean
  /** A failed upload whose file is still in hand, rather than a failed publish. */
  retryable: boolean
  /**
   * Where this photo is with the nudity check: refused, or sent for an
   * admin's review. Drawn as a short label; the explanation and the choices
   * are above the grid, once for all of them.
   */
  review: 'flagged' | 'requested' | null
  onSelect: (index: number, shiftKey: boolean) => void
  onRemove: (index: number) => void
  onRetry: (index: number) => void
}) {
  const failed = status === 'error' && review !== 'flagged'
  return (
    <SelectableTile
      selected={selected}
      onSelect={e => onSelect(index, e.shiftKey)}
      label={`Photo ${index + 1}`}
      // eslint-disable-next-line @next/next/no-img-element -- a blob URL from the local file, which next/image cannot optimize.
      image={<img src={url} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />}
      corner={
        <button
          type="button"
          onClick={() => onRemove(index)}
          disabled={locked}
          className={`${tileCornerClass} hover:text-brand`}
          aria-label={`Remove photo ${index + 1}`}
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      }
      badges={
        review === 'flagged' ? <Badge tone="warningSolid">Not uploaded</Badge>
        : review === 'requested' && status === 'done' ? <Badge tone="warningSolid">Waiting for review</Badge>
        : status === 'done' && hasOwnDetails ? <Badge>Own details</Badge>
        : undefined
      }
      overlay={
        <>
          {status === 'uploading' && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-black/70 text-white">
              <Spinner />
            </div>
          )}
          {failed && <div className="pointer-events-none absolute inset-0 bg-black/60" />}
          {/* The file is kept, so a dropped connection costs a tap rather
              than finding that one photo on disk again. */}
          {failed && retryable && !locked && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onRetry(index)}
              className="absolute inset-x-0 bottom-0 z-10 w-full px-1"
              aria-label={`Retry photo ${index + 1}`}
            >
              Retry
            </Button>
          )}
          {/* A ring, a spinner or a scrim is the whole of the status otherwise. */}
          <span className="sr-only">
            {status === 'uploading' && 'Uploading'}
            {status === 'done' && 'Uploaded'}
            {status === 'error' && `Could not upload. ${error ?? ''}`}
            {hasOwnDetails && ' Has its own details.'}
          </span>
        </>
      }
      // In words under the tile: over a 110px photo the reason had to be set
      // at 10px to fit.
      below={failed ? (
        <p className="mt-1 text-xs leading-snug text-brand-light" aria-hidden>
          {error ?? 'Could not upload this photo.'}
        </p>
      ) : undefined}
    />
  )
})

export default PhotoTile
