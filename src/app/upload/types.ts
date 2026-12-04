import type { VisibilityValue } from '@/components/ui/VisibilityToggle'

/** No 'use client' and no imports that run: the roll route reads the limit below. */

export type UploadStatus = 'uploading' | 'done' | 'error'

export type PhotoMeta = {
  caption: string
  cameraId: string
  filmStockId: string
  takenDate: string
  /** '' on a per-photo entry means "same as the roll". */
  visibility: VisibilityValue
}

export const META_FIELDS = ['caption', 'cameraId', 'filmStockId', 'takenDate', 'visibility'] as const

export const EMPTY_META: PhotoMeta = { caption: '', cameraId: '', filmStockId: '', takenDate: '', visibility: '' }

/** Whether a photo carries anything of its own, rather than the roll's details. */
export function hasOwnDetails(meta: PhotoMeta | undefined): boolean {
  // '' is "same as the roll", so only a real override counts.
  return Boolean(meta && META_FIELDS.some(field => meta[field]))
}

/** `meta` with the fields `patch` sets cleared, so they follow the roll's again. */
export function withoutFields(meta: PhotoMeta, patch: Partial<PhotoMeta>): PhotoMeta {
  const next = { ...meta }
  for (const field of Object.keys(patch) as (keyof PhotoMeta)[]) next[field] = ''
  return next
}

export type Album = { id: string; name: string }

/** No album, a new one, or the id of one of the owner's. */
export type AlbumChoice = '' | 'new' | (string & {})
export const NEW_ALBUM = 'new'

/** The same cap the albums API puts on a name, for the same kind of line. */
export const ROLL_TITLE_MAX = 120
