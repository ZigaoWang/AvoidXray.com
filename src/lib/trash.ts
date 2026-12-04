import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { prisma } from '@/lib/db'
import { discardStoredKeys } from '@/lib/oss'
import { storedKeys } from '@/lib/photoStorage'
import { PHOTO_FILE_KEYS } from '@/lib/photoVisibilityChange'

/**
 * The Trash. A photo with `deletedAt` set is out of every listing
 * (PUBLIC_PHOTO and visibleToViewer exclude it) and its files are private.
 * Nothing sets it any more: a delete removes the photo outright. Photos put
 * there earlier are purged once they have been in it for TRASH_DAYS: the row,
 * every stored file, original included, and the copies in the server's media
 * mirror.
 */
export const TRASH_DAYS = 30

/** The server's copy of the bucket, kept by avoidxray-media-sync. */
const MEDIA_ROOT = process.env.MEDIA_ROOT || '/var/lib/avoidxray/media'

/**
 * Deletes trashed photos for good: rows first, then the files of the rows that
 * went, in the bucket and in the mirror. Rolls left with nothing in them are
 * deleted too. `where` narrows it to an owner and ids, or to everything past
 * its time.
 */
export async function purgeTrashed(where: { ownerId?: string; ids?: string[]; deletedBefore?: Date }): Promise<number> {
  const photos = await prisma.photo.findMany({
    where: {
      deletedAt: where.deletedBefore ? { lt: where.deletedBefore } : { not: null },
      ...(where.ownerId ? { userId: where.ownerId } : {}),
      ...(where.ids ? { id: { in: where.ids } } : {}),
    },
    select: { id: true, rollId: true, ...PHOTO_FILE_KEYS },
    take: 500,
  })
  if (!photos.length) return 0

  // Only rows still in the Trash: a restore that raced this one wins.
  // The hourly purge spans owners, so the owner is only named when one is given.
  const { count } = await prisma.photo.deleteMany({
    where: { id: { in: photos.map(p => p.id) }, deletedAt: { not: null }, userId: where.ownerId },
  })
  const gone = new Set((await prisma.photo.findMany({ where: { id: { in: photos.map(p => p.id) } }, select: { id: true } })).map(p => p.id))
  const purged = photos.filter(p => !gone.has(p.id))
  for (const photo of purged) {
    const keys = storedKeys(photo)
    await discardStoredKeys(keys, 'trash purge')
    await Promise.all(keys.map(removeMirrored))
  }

  const rollIds = [...new Set(purged.flatMap(p => (p.rollId ? [p.rollId] : [])))]
  if (rollIds.length) {
    await prisma.roll.deleteMany({ where: { id: { in: rollIds }, photos: { none: {} }, importItems: { none: {} } } })
  }
  return count
}

/** Deletes the mirror's copy of an object, if it has one. */
async function removeMirrored(key: string) {
  const file = path.resolve(MEDIA_ROOT, key)
  if (!file.startsWith(path.resolve(MEDIA_ROOT) + path.sep)) return
  await unlink(file).catch(() => {})
}

/**
 * For the hourly cleanup: purges what has been in the Trash for TRASH_DAYS.
 *
 * TRASH_PURGE_PAUSED=1 in the environment stops it and nothing else, for when
 * trashed photos have to be kept past their time.
 */
export async function purgeExpiredTrash(): Promise<number | 'paused'> {
  if (trashPurgePaused()) return 'paused'
  return purgeTrashed({ deletedBefore: new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000) })
}

export function trashPurgePaused(): boolean {
  return process.env.TRASH_PURGE_PAUSED === '1' || process.env.TRASH_PURGE_PAUSED === 'true'
}
