import { prisma } from '@/lib/db'

/**
 * Moving photos into and out of rolls. A photo takes the details of the roll
 * it joins (`Photo_follows_roll`); a photo made loose keeps the details it had.
 */

/** Where moved photos go: a roll, a new roll, or no roll. */
export type MoveTarget = { rollId: string } | { newRoll: { title: string | null; copyFrom: string | null } } | { loose: true }

/** The owner's photos, in their current frame order, then upload order. */
async function ownedInOrder(ownerId: string, ids: string[]) {
  return prisma.photo.findMany({
    where: { id: { in: ids }, userId: ownerId, kind: 'COMMUNITY' },
    select: { id: true },
    orderBy: [{ rollId: 'asc' }, { rollPosition: 'asc' }, { createdAt: 'asc' }],
  })
}

/**
 * Moves photos, appended after the target roll's last frame in the order they
 * were in. A new roll copies the details of `copyFrom` when given, as when a
 * roll is split. Returns the roll moved to, or null for loose.
 */
export async function movePhotos(ownerId: string, ids: string[], target: MoveTarget): Promise<string | null> {
  const photos = await ownedInOrder(ownerId, ids)
  if (!photos.length) return null
  return prisma.$transaction(async tx => {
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
      rollId = (await tx.roll.create({ data: { ...(source ?? {}), ownerId, title: target.newRoll.title }, select: { id: true } })).id
    }
    const last = rollId
      ? (await tx.photo.aggregate({ where: { rollId, id: { notIn: photos.map(p => p.id) } }, _max: { rollPosition: true } }))._max.rollPosition ?? 0
      : 0
    for (const [i, photo] of photos.entries()) {
      await tx.photo.update({ where: { id: photo.id }, data: { rollId, rollPosition: rollId ? last + i + 1 : null } })
    }
    return rollId
  })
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
