/**
 * Rolls and the Trash, against a real database: photos joining and leaving
 * rolls, a camera or film change taking a photo out of its roll instead of
 * failing to save, a roll going with its last photo when photos are deleted
 * outright, and photos already in the Trash purged with their files.
 *
 * Files live in the local stand-in for the bucket (LOCAL_UPLOADS) and a
 * scratch media mirror, so a purge can be seen removing both.
 *
 *   DATABASE_URL=<throwaway> ALLOW_DB_TEST=1 npx tsx scripts/test/rollsAndTrash.test.ts
 */
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'

process.env.LOCAL_UPLOADS = '1'
process.env.VISION_URL = 'http://127.0.0.1:9'

function databaseName(): string | null {
  if (!process.env.DATABASE_URL) {
    try { process.loadEnvFile('.env') } catch { /* no .env */ }
  }
  try { return decodeURIComponent(new URL(process.env.DATABASE_URL ?? '').pathname.slice(1)) || null } catch { return null }
}
const dbName = databaseName()
if (process.env.ALLOW_DB_TEST !== '1' && !/test|clone|trial/i.test(dbName ?? '')) {
  console.error(`Refusing to run against database "${dbName ?? '(unknown)'}". Point DATABASE_URL at a throwaway database or set ALLOW_DB_TEST=1.`)
  process.exit(1)
}

const prisma = new PrismaClient()
let pass = 0
let fail = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  ok   ${name}`) }
  else { fail++; console.error(`  FAIL ${name} ${detail}`) }
}

const P = 'rolltrash_'
const UPLOADS = path.join(process.cwd(), 'public', 'local-uploads')

async function main() {
  const mirror = await mkdtemp(path.join(tmpdir(), 'rolltrash-mirror-'))
  process.env.MEDIA_ROOT = mirror
  const { movePhotos, leaveRollsForGear, deleteEmptyRolls } = await import('../../src/lib/rolls')
  const { purgeTrashed, purgeExpiredTrash } = await import('../../src/lib/trash')

  const cleanup = async () => {
    await prisma.photo.deleteMany({ where: { userId: { startsWith: P } } })
    await prisma.roll.deleteMany({ where: { ownerId: { startsWith: P } } })
    await prisma.user.deleteMany({ where: { id: { startsWith: P } } })
    await prisma.camera.deleteMany({ where: { id: { startsWith: P } } })
    await prisma.filmStock.deleteMany({ where: { id: { startsWith: P } } })
    await rm(path.join(UPLOADS, 'rolltrash'), { recursive: true, force: true })
  }

  try {
    await cleanup()
    const owner = (await prisma.user.create({ data: { id: `${P}owner`, email: `${P}o@example.invalid`, username: `${P}owner`, passwordHash: 'x' } })).id
    const other = (await prisma.user.create({ data: { id: `${P}other`, email: `${P}x@example.invalid`, username: `${P}other`, passwordHash: 'x' } })).id
    const film = await prisma.filmStock.create({ data: { id: `${P}film`, name: 'Rolltrash Gold 200', slug: 'rolltrash-gold-200', process: 'C41', chromaticity: 'COLOR', polarity: 'NEGATIVE', brandId: 'brand_kodak', manufacturerStatus: 'SAME_AS_BRAND' } })
    const camera = await prisma.camera.create({ data: { id: `${P}camera`, name: 'Rolltrash FM2', slug: 'rolltrash-fm2' } })
    const rollA = await prisma.roll.create({ data: { ownerId: owner, title: 'Harbour', filmStockId: film.id, cameraId: camera.id, location: 'Victoria Harbour', shotFrom: new Date('2025-06-01'), shotFromPrecision: 'MONTH' } })
    const rollB = await prisma.roll.create({ data: { ownerId: owner, title: 'Market' } })
    const strangers = await prisma.roll.create({ data: { ownerId: other } })

    const makePhoto = async (n: number, extra: Record<string, unknown>) => {
      const id = `${P}p${n}`
      const keys = { thumbKey: `rolltrash/thumbs/${id}.webp`, mediumKey: `rolltrash/medium/${id}.webp`, largeKey: `rolltrash/large/${id}.jpg`, originalKey: `rolltrash/originals/${id}.jpg` }
      for (const key of Object.values(keys)) {
        await mkdir(path.dirname(path.join(UPLOADS, key)), { recursive: true })
        await writeFile(path.join(UPLOADS, key), 'x')
      }
      await prisma.photo.create({
        data: {
          id, userId: owner, ...keys, thumbnailPath: `/local-uploads/${keys.thumbKey}`, mediumPath: `/local-uploads/${keys.mediumKey}`,
          originalPath: `/api/photos/${id}/image/original`, width: 300, height: 200, uploadComplete: true, visibility: 'PUBLIC',
          screening: 'CLEAR', imagesPublic: true, createdAt: new Date(Date.UTC(2025, 6, 1, 0, n)), ...extra,
        },
      })
      return id
    }
    const aIds = await Promise.all([1, 2, 3, 4, 5].map(n => makePhoto(n, { rollId: rollA.id, rollPosition: n })))
    const bIds = await Promise.all([6, 7].map(n => makePhoto(n, { rollId: rollB.id, rollPosition: n - 5 })))
    const order = async (rollId: string) => (await prisma.photo.findMany({ where: { rollId }, orderBy: { rollPosition: 'asc' }, select: { id: true } })).map(p => p.id)
    /** The Trash as the library left it: rows with deletedAt set. */
    const trash = (ids: string[], at = new Date()) => prisma.photo.updateMany({ where: { id: { in: ids } }, data: { deletedAt: at } })

    console.log('moving')
    const newRoll = await movePhotos(owner, [aIds[3], aIds[4]], { newRoll: { title: null, copyFrom: rollA.id } })
    const split = await prisma.roll.findUniqueOrThrow({ where: { id: newRoll! } })
    check('a new roll copies the source roll\'s details', split.filmStockId === film.id && split.location === 'Victoria Harbour')
    check('its frames are numbered from 1', (await order(newRoll!)).join() === [aIds[3], aIds[4]].join())
    await movePhotos(owner, [aIds[3], aIds[4]], { rollId: rollA.id })
    check('moving back appends after the last frame', (await order(rollA.id)).join() === [aIds[0], aIds[1], aIds[2], aIds[3], aIds[4]].join())
    await prisma.roll.delete({ where: { id: newRoll! } })
    await movePhotos(owner, [bIds[0]], { rollId: rollA.id })
    const moved = await prisma.photo.findUniqueOrThrow({ where: { id: bIds[0] } })
    check('a photo moved into a roll takes its details', moved.filmStockId === film.id && moved.cameraId === camera.id && moved.rollPosition === 6)
    let refused = false
    try { await movePhotos(owner, [aIds[0]], { rollId: strangers.id }) } catch { refused = true }
    check('a photo cannot go into another owner\'s roll', refused)
    await movePhotos(owner, [bIds[0]], { loose: true })
    const loose = await prisma.photo.findUniqueOrThrow({ where: { id: bIds[0] } })
    check('making a photo loose keeps its details', loose.rollId === null && loose.rollPosition === null && loose.filmStockId === film.id)

    console.log('gear from the photo edit page and Your photos')
    const otherCamera = await prisma.camera.create({ data: { id: `${P}camera2`, name: 'Rolltrash XA', slug: 'rolltrash-xa' } })
    const refusedGear = await prisma.photo.update({ where: { id: aIds[3] }, data: { cameraId: otherCamera.id } }).then(() => false, () => true)
    check('the database refuses other gear on a photo in a roll', refusedGear)
    await leaveRollsForGear(owner, [aIds[3], aIds[4]], { cameraId: camera.id })
    check('the roll\'s own camera keeps photos in it', (await order(rollA.id)).includes(aIds[3]))
    await leaveRollsForGear(owner, [aIds[3]], { cameraId: otherCamera.id })
    await prisma.photo.update({ where: { id: aIds[3] }, data: { cameraId: otherCamera.id } })
    const leftRoll = await prisma.photo.findUniqueOrThrow({ where: { id: aIds[3] } })
    check('another camera takes the photo out of its roll, then saves', leftRoll.rollId === null && leftRoll.cameraId === otherCamera.id)
    check('the rest of the roll stays', (await order(rollA.id)).includes(aIds[4]))
    await leaveRollsForGear(other, [aIds[4]], { cameraId: otherCamera.id })
    check('another account cannot take a photo out of a roll', (await order(rollA.id)).includes(aIds[4]))

    console.log('deleting outright')
    const rollC = await prisma.roll.create({ data: { ownerId: owner, title: 'Ferry' } })
    const cIds = await Promise.all([9, 10].map(n => makePhoto(n, { rollId: rollC.id, rollPosition: n - 8 })))
    const rollCExists = async () => !!(await prisma.roll.findUnique({ where: { id: rollC.id } }))
    await prisma.photo.delete({ where: { id: cIds[0] } })
    check('a roll that still has a photo stays', (await deleteEmptyRolls([rollC.id, null])) === 0 && await rollCExists())
    await trash([cIds[1]])
    check('a photo in the Trash still holds its roll', (await deleteEmptyRolls([rollC.id])) === 0 && await rollCExists())
    await prisma.photo.delete({ where: { id: cIds[1] } })
    check('deleting a roll\'s last photo removes the roll', (await deleteEmptyRolls([rollC.id, rollC.id])) === 1 && !(await rollCExists()))
    check('rolls never named are left alone', (await deleteEmptyRolls([])) === 0 && !!(await prisma.roll.findUnique({ where: { id: rollB.id } })))

    console.log('trash')
    await trash([aIds[2]])
    const doomed = await prisma.photo.findUniqueOrThrow({ where: { id: aIds[2] } })
    const keys = [doomed.originalKey!, doomed.thumbKey, doomed.mediumKey, doomed.largeKey!]
    for (const key of keys) { await mkdir(path.dirname(path.join(mirror, key)), { recursive: true }); await writeFile(path.join(mirror, key), 'm') }
    check('purging needs the photo to be in the Trash', (await purgeTrashed({ ownerId: owner, ids: [aIds[0]] })) === 0)
    check('purging deletes the row', (await purgeTrashed({ ownerId: owner, ids: [aIds[2]] })) === 1 && !(await prisma.photo.findUnique({ where: { id: aIds[2] } })))
    check('and every stored file', keys.every(k => !existsSync(path.join(UPLOADS, k))))
    check('and the mirror\'s copies', keys.every(k => !existsSync(path.join(mirror, k))))

    await trash([aIds[3]], new Date(Date.now() - 31 * 86400000))
    await trash([aIds[4]])
    process.env.TRASH_PURGE_PAUSED = '1'
    const paused = await purgeExpiredTrash()
    check('TRASH_PURGE_PAUSED stops the hourly purge', paused === 'paused' && !!(await prisma.photo.findUnique({ where: { id: aIds[3] } })))
    delete process.env.TRASH_PURGE_PAUSED
    await purgeExpiredTrash()
    check('the hourly purge takes what is 30 days in the Trash', !(await prisma.photo.findUnique({ where: { id: aIds[3] } })))
    check('and leaves what is not', !!(await prisma.photo.findUnique({ where: { id: aIds[4] } })))

    await trash(await order(rollA.id))
    await purgeTrashed({ ownerId: owner })
    check('purging a roll\'s last photo removes the roll', !(await prisma.roll.findUnique({ where: { id: rollA.id } })))
  } finally {
    await cleanup().catch(error => console.error('cleanup failed:', error))
    await rm(mirror, { recursive: true, force: true })
    await prisma.$disconnect()
  }
}

main()
  .catch(error => { fail++; console.error(error) })
  .finally(() => {
    console.log(`\n${pass} passed, ${fail} failed`)
    process.exit(fail > 0 ? 1 : 0)
  })
