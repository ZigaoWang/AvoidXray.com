import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

/**
 * Moving photos into and out of rolls. A photo takes the details of the roll
 * it joins (`Photo_follows_roll`); a photo made loose keeps the details it had.
 */

/**
 * What a new roll starts with. Set as the roll is made, because a photo that
 * joins takes its camera and film from the roll: a roll made bare and filled
 * in afterwards would first blank the gear of every photo that joined.
 */
export type NewRollDetails = {
  cameraId?: string | null
  filmStockId?: string | null
  /** The first and last day shot, both exact days. */
  shotFrom?: Date | null
  shotTo?: Date | null
}

/** Where moved photos go: a roll, a new roll, or no roll. */
export type MoveTarget =
  | { rollId: string }
  | { newRoll: { title: string | null; copyFrom: string | null; details?: NewRollDetails } }
  | { loose: true }

/** The owner's photos, in their current frame order, then upload order. */
async function ownedInOrder(ownerId: string, ids: string[]) {
  return prisma.photo.findMany({
    where: { id: { in: ids }, userId: ownerId, kind: 'COMMUNITY' },
    select: { id: true },
    orderBy: [{ rollId: 'asc' }, { rollPosition: 'asc' }, { createdAt: 'asc' }],
  })
}

/** A day with no time, which is what the roll's date columns hold. */
function dayOf(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

/** The columns `details` fills. A date and its precision are written together. */
function newRollData(details: NewRollDetails | undefined) {
  if (!details) return {}
  return {
    ...('cameraId' in details ? { cameraId: details.cameraId ?? null } : {}),
    ...('filmStockId' in details ? { filmStockId: details.filmStockId ?? null } : {}),
    ...(details.shotFrom ? { shotFrom: dayOf(details.shotFrom), shotFromPrecision: 'DAY' as const } : {}),
    ...(details.shotTo ? { shotTo: dayOf(details.shotTo), shotToPrecision: 'DAY' as const } : {}),
  }
}

/** The move itself, inside the caller's transaction, for photos already checked as the owner's. */
async function moveWithin(
  tx: Prisma.TransactionClient,
  ownerId: string,
  photos: { id: string }[],
  target: MoveTarget,
): Promise<string | null> {
  let rollId: string | null = null
  if ('rollId' in target) {
    const roll = await tx.roll.findFirst({ where: { id: target.rollId, ownerId }, select: { id: true } })
    if (!roll) throw new RollNotFound()
    rollId = roll.id
  } else if ('newRoll' in target) {
    const source = target.newRoll.copyFrom
      ? await tx.roll.findFirst({
        where: { id: target.newRoll.copyFrom, ownerId },
        select: {
          filmStockId: true, cameraId: true, labId: true, scannerModel: true, shotFrom: true, shotFromPrecision: true,
          shotTo: true, shotToPrecision: true, developedAt: true, developedAtPrecision: true, location: true, ei: true, notes: true,
        },
      })
      : null
    rollId = (await tx.roll.create({
      data: { ...(source ?? {}), ...newRollData(target.newRoll.details), ownerId, title: target.newRoll.title },
      select: { id: true },
    })).id
  }
  const last = rollId
    ? (await tx.photo.aggregate({ where: { rollId, id: { notIn: photos.map(p => p.id) } }, _max: { rollPosition: true } }))._max.rollPosition ?? 0
    : 0
  for (const [i, photo] of photos.entries()) {
    await tx.photo.update({ where: { id: photo.id }, data: { rollId, rollPosition: rollId ? last + i + 1 : null } })
  }
  return rollId
}

/**
 * Moves photos, appended after the target roll's last frame in the order they
 * were in. A new roll copies the details of `copyFrom` when given, as when a
 * roll is split, and takes `details` over them. Returns the roll moved to, or
 * null for loose.
 */
export async function movePhotos(ownerId: string, ids: string[], target: MoveTarget): Promise<string | null> {
  const photos = await ownedInOrder(ownerId, ids)
  if (!photos.length) return null
  return prisma.$transaction(tx => moveWithin(tx, ownerId, photos, target))
}

/** A roll is more than one photo. */
const ROLL_MIN_PHOTOS = 2

/**
 * One published upload becomes one roll.
 *
 * Takes the owner's photos among `photoIds` that are community photos, upload
 * complete, not deleted, in no roll, and carrying exactly the batch's camera
 * and film. A photo given its own camera or film on the upload page is not
 * this roll's, and joining would overwrite what it was given, so it stays
 * loose. So does one with a lab, which a new roll has none of.
 *
 * The roll's shot dates are the earliest and latest date taken among them,
 * and its frames are numbered in upload order. Fewer than two such photos
 * make no roll. Returns the new roll, or null.
 *
 * Safe to call again for the same upload: the photos are locked before they
 * are read, so a second call, even one racing the first, finds them in a roll
 * already and moves nothing.
 */
export async function rollFromBatch(
  ownerId: string,
  photoIds: string[],
  batch: { title?: string | null; cameraId: string | null; filmStockId: string | null },
): Promise<string | null> {
  const ids = [...new Set(photoIds)]
  if (ids.length < ROLL_MIN_PHOTOS) return null
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Photo" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`
    const photos = await tx.photo.findMany({
      where: {
        id: { in: ids }, userId: ownerId, kind: 'COMMUNITY', uploadComplete: true, deletedAt: null, rollId: null,
        cameraId: batch.cameraId, filmStockId: batch.filmStockId, labId: null,
      },
      select: { id: true, takenDate: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    if (photos.length < ROLL_MIN_PHOTOS) return null
    const taken = photos.flatMap(p => (p.takenDate ? [p.takenDate.getTime()] : []))
    return moveWithin(tx, ownerId, photos, {
      newRoll: {
        title: batch.title?.trim() || null,
        copyFrom: null,
        details: {
          cameraId: batch.cameraId,
          filmStockId: batch.filmStockId,
          shotFrom: taken.length ? new Date(Math.min(...taken)) : null,
          shotTo: taken.length ? new Date(Math.max(...taken)) : null,
        },
      },
    })
    // One update per photo: a long roll needs more than the default 5 seconds.
  }, { timeout: 30_000 })
}

/**
 * Takes out of their roll the photos among `ids` that a camera or film change
 * would set apart from it. A photo in a roll takes its gear from the roll, so
 * one given its own is no longer that roll's; the others stay where they are.
 */
export async function leaveRollsForGear(
  ownerId: string,
  ids: string[],
  gear: { cameraId?: string | null; filmStockId?: string | null },
): Promise<void> {
  if (!('cameraId' in gear) && !('filmStockId' in gear)) return
  const inRolls = await prisma.photo.findMany({
    where: { id: { in: ids }, userId: ownerId, rollId: { not: null } },
    select: { id: true, roll: { select: { cameraId: true, filmStockId: true } } },
  })
  const leaving = inRolls.filter(p => ('cameraId' in gear && gear.cameraId !== p.roll?.cameraId)
    || ('filmStockId' in gear && gear.filmStockId !== p.roll?.filmStockId))
  if (leaving.length) await movePhotos(ownerId, leaving.map(p => p.id), { loose: true })
}

/**
 * Deletes the rolls among `rollIds` that no photo is in any more, counting
 * photos in the Trash. Called wherever photos are deleted, so a roll does not
 * outlive its last frame as an empty row. Returns how many went.
 */
export async function deleteEmptyRolls(rollIds: (string | null | undefined)[]): Promise<number> {
  const ids = [...new Set(rollIds.filter((id): id is string => !!id))]
  if (!ids.length) return 0
  const { count } = await prisma.roll.deleteMany({ where: { id: { in: ids }, photos: { none: {} } } })
  return count
}

export class RollNotFound extends Error {}
