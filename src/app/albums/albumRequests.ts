import { apiErrorMessage } from '@/lib/apiError'
import { MAX_ALBUM_ORDER_IDS, MAX_ALBUM_PHOTO_IDS } from '@/lib/albumLimits'

/**
 * The album endpoints as the two album forms call them. Each one resolves
 * with the parsed answer or rejects with the server's own message, so a form
 * has one place to show what went wrong.
 */
async function send(url: string, method: 'POST' | 'PATCH' | 'PUT', body: unknown, fallback: string) {
  let res: Response
  try {
    res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new Error('Could not reach the server. Your changes are still here.')
  }
  if (!res.ok) throw new Error(await apiErrorMessage(res, fallback))
  return res.json()
}

/** `ids` in the pieces one album request may carry. Always at least one piece, so the first request is sent. */
export function albumChunks(ids: string[]): string[][] {
  const chunks: string[][] = []
  for (let at = 0; at < ids.length; at += MAX_ALBUM_PHOTO_IDS) chunks.push(ids.slice(at, at + MAX_ALBUM_PHOTO_IDS))
  return chunks.length ? chunks : [[]]
}

export const createAlbum = (body: { name: string; description: string | null; public: boolean; photoIds: string[] }) =>
  send('/api/albums', 'POST', body, 'Could not create the album') as Promise<{ id: string }>

export const patchAlbum = (
  albumId: string,
  body: { name?: string; description?: string | null; public?: boolean; addPhotoIds?: string[]; removePhotoIds?: string[] },
) => send(`/api/albums/${albumId}`, 'PATCH', body, 'Could not save the album')

export const orderAlbum = (albumId: string, photoIds: string[]) =>
  send(`/api/albums/${albumId}/order`, 'PUT', { photoIds: photoIds.slice(0, MAX_ALBUM_ORDER_IDS) }, 'Could not save the photo order')
