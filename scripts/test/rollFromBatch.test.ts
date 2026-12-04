/**
 * One published upload becoming one roll, against a real database: which
 * photos join, what the roll takes from them, the order of its frames, and
 * that asking twice moves nothing twice.
 *
 * The triggers are the point of running this against Postgres: a photo that
 * joins a roll takes the roll's camera and film, so a roll made without them
 * would blank every photo in it.
 *
 *   DATABASE_URL=<throwaway> ALLOW_DB_TEST=1 npx tsx scripts/test/rollFromBatch.test.ts
 */
import { PrismaClient } from '@prisma/client'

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

const P = 'rollbatch_'

async function main() {
  const { rollFromBatch, movePhotos } = await import('../../src/lib/rolls')

  const cleanup = async () => {
    await prisma.photo.deleteMany({ where: { userId: { startsWith: P } } })
    await prisma.roll.deleteMany({ where: { ownerId: { startsWith: P } } })
    await prisma.user.deleteMany({ where: { id: { startsWith: P } } })
    await prisma.camera.deleteMany({ where: { id: { startsWith: P } } })
    await prisma.filmStock.deleteMany({ where: { id: { startsWith: P } } })
  }

  try {
    await cleanup()
    const owner = (await prisma.user.create({ data: { id: `${P}owner`, email: `${P}o@example.invalid`, username: `${P}owner`, passwordHash: 'x' } })).id
    const other = (await prisma.user.create({ data: { id: `${P}other`, email: `${P}x@example.invalid`, username: `${P}other`, passwordHash: 'x' } })).id
    const film = await prisma.filmStock.create({ data: { id: `${P}film`, name: 'Rollbatch Gold 200', slug: 'rollbatch-gold-200', process: 'C41', chromaticity: 'COLOR', polarity: 'NEGATIVE', brandId: 'brand_kodak', manufacturerStatus: 'SAME_AS_BRAND' } })
    const camera = await prisma.camera.create({ data: { id: `${P}camera`, name: 'Rollbatch FM2', slug: 'rollbatch-fm2' } })
    const camera2 = await prisma.camera.create({ data: { id: `${P}camera2`, name: 'Rollbatch XA', slug: 'rollbatch-xa' } })

    /** Photos are made out of order, so frame order has to come from createdAt. */
    const makePhoto = async (n: number, extra: Record<string, unknown> = {}) => {
      const id = `${P}p${String(n).padStart(2, '0')}`
      await prisma.photo.create({
        data: {
          id, userId: owner, thumbKey: `rollbatch/thumbs/${id}.webp`, mediumKey: `rollbatch/medium/${id}.webp`,
          originalKey: `rollbatch/originals/${id}.jpg`, thumbnailPath: `/local-uploads/rollbatch/thumbs/${id}.webp`,
          mediumPath: `/local-uploads/rollbatch/medium/${id}.webp`, originalPath: `/api/photos/${id}/image/original`,
          width: 300, height: 200, uploadComplete: true, visibility: 'PUBLIC', screening: 'CLEAR', imagesPublic: true,
          cameraId: camera.id, filmStockId: film.id, createdAt: new Date(Date.UTC(2025, 6, 1, 0, n)), ...extra,
        },
      })
      return id
    }
    const gear = { cameraId: camera.id, filmStockId: film.id }
    const frames = async (rollId: string) => (await prisma.photo.findMany({ where: { rollId }, orderBy: { rollPosition: 'asc' }, select: { id: true, rollPosition: true } }))
    const rollCount = () => prisma.roll.count({ where: { ownerId: { startsWith: P } } })
    const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null

    console.log('one upload, one roll')
    const third = await makePhoto(3, { takenDate: new Date('2025-06-20T00:00:00Z') })
    const first = await makePhoto(1, { takenDate: new Date('2025-06-14T00:00:00Z'), visibility: 'PRIVATE' })
    const second = await makePhoto(2)
    const ownCamera = await makePhoto(4, { cameraId: camera2.id })
    const noFilm = await makePhoto(5, { filmStockId: null })
    const unfinished = await makePhoto(6, { uploadComplete: false })
    const trashed = await makePhoto(7, { deletedAt: new Date() })
    const strangers = await makePhoto(8, { userId: other })
    const batch = [third, first, second, ownCamera, noFilm, unfinished, trashed, strangers, `${P}missing`]

    const rollId = await rollFromBatch(owner, batch, { title: '  Harbor  ', ...gear })
    check('a roll is made', typeof rollId === 'string')
    const roll = await prisma.roll.findUniqueOrThrow({ where: { id: rollId! } })
    check('it belongs to the owner and keeps a trimmed title', roll.ownerId === owner && roll.title === 'Harbor')
    check('it takes the upload\'s camera and film', roll.cameraId === camera.id && roll.filmStockId === film.id)
    check('its shot dates are the earliest and latest date taken',
      day(roll.shotFrom) === '2025-06-14' && day(roll.shotTo) === '2025-06-20' && roll.shotFromPrecision === 'DAY' && roll.shotToPrecision === 'DAY',
      `${day(roll.shotFrom)} to ${day(roll.shotTo)}`)
    const inRoll = await frames(rollId!)
    check('frames are in upload order, numbered from 1',
      inRoll.map(p => p.id).join() === [first, second, third].join() && inRoll.map(p => p.rollPosition).join() === '1,2,3',
      inRoll.map(p => `${p.id}:${p.rollPosition}`).join())
    const joined = await prisma.photo.findMany({ where: { rollId: rollId! } })
    check('photos that joined keep their camera and film', joined.every(p => p.cameraId === camera.id && p.filmStockId === film.id))
    check('a private photo can be in the roll', joined.some(p => p.id === first && p.visibility === 'PRIVATE'))

    const stayedOut = await prisma.photo.findMany({ where: { id: { in: [ownCamera, noFilm, unfinished, trashed, strangers] } } })
    check('photos with their own camera or film, unfinished, deleted or another account\'s stay out', stayedOut.every(p => p.rollId === null))
    check('and keep what they had', stayedOut.find(p => p.id === ownCamera)?.cameraId === camera2.id && stayedOut.find(p => p.id === noFilm)?.filmStockId === null)

    console.log('asking again')
    const before = await rollCount()
    check('a second call makes no roll', (await rollFromBatch(owner, batch, { title: 'Again', ...gear })) === null)
    check('and no roll row', (await rollCount()) === before)
    check('and moves nothing', (await frames(rollId!)).map(p => `${p.id}:${p.rollPosition}`).join() === inRoll.map(p => `${p.id}:${p.rollPosition}`).join())

    console.log('two calls at once')
    const racers = await Promise.all([11, 12, 13].map(n => makePhoto(n)))
    const raced = await Promise.all([
      rollFromBatch(owner, racers, { title: 'A', ...gear }),
      rollFromBatch(owner, racers, { title: 'B', ...gear }),
    ])
    check('only one makes a roll', raced.filter(Boolean).length === 1, JSON.stringify(raced))
    check('and no empty roll is left behind', (await prisma.roll.count({ where: { ownerId: owner, photos: { none: {} } } })) === 0)

    console.log('too few photos')
    const lone = await makePhoto(21)
    const odd = await makePhoto(22, { cameraId: camera2.id })
    check('one photo makes no roll', (await rollFromBatch(owner, [lone], gear)) === null)
    check('one qualifying photo among two makes no roll', (await rollFromBatch(owner, [lone, odd], gear)) === null)
    check('and the photo stays loose', (await prisma.photo.findUniqueOrThrow({ where: { id: lone } })).rollId === null)
    check('another account cannot roll up these photos', (await rollFromBatch(other, [lone, second], gear)) === null)

    console.log('no camera or film at all')
    const bare = await Promise.all([31, 32].map(n => makePhoto(n, { cameraId: null, filmStockId: null })))
    const bareRoll = await rollFromBatch(owner, [...bare, lone], { cameraId: null, filmStockId: null })
    const bareRow = await prisma.roll.findUniqueOrThrow({ where: { id: bareRoll! } })
    check('photos with neither still make a roll, untitled and undated',
      bareRow.title === null && bareRow.cameraId === null && bareRow.shotFrom === null && bareRow.shotFromPrecision === null)
    check('and a tagged photo stays out of it', (await frames(bareRoll!)).map(p => p.id).join() === bare.join())

    console.log('a new roll given its details through movePhotos')
    const made = await movePhotos(owner, [lone], { newRoll: { title: 'Solo', copyFrom: null, details: gear } })
    const kept = await prisma.photo.findUniqueOrThrow({ where: { id: lone } })
    check('the photo keeps its camera and film', kept.rollId === made && kept.cameraId === camera.id && kept.filmStockId === film.id)
  } finally {
    await cleanup().catch(error => console.error('cleanup failed:', error))
    await prisma.$disconnect()
  }
}

main()
  .catch(error => { fail++; console.error(error) })
  .finally(() => {
    console.log(`\n${pass} passed, ${fail} failed`)
    process.exit(fail > 0 ? 1 : 0)
  })
