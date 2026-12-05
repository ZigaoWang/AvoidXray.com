/**
 * Deleting your own account, against a real database: everything the account
 * owned goes with it, nothing of anyone else's does, a wrong password deletes
 * nothing, and an admin account is refused.
 *
 * The cascades are the point of running this against Postgres. Several of the
 * rows an account leaves behind carry no cascading relation (the
 * notifications it caused, for one), and a relation that restricted the
 * delete would only show up as a foreign key error here.
 *
 * Files live in the local stand-in for the bucket (LOCAL_UPLOADS), so the
 * delete can be seen removing them and the real bucket is never touched.
 *
 *   DATABASE_URL=<throwaway> ALLOW_DB_TEST=1 npx tsx scripts/test/accountDeletion.test.ts
 */
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

process.env.LOCAL_UPLOADS = '1'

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

const P = 'acctdel_'
const UPLOADS = path.join(process.cwd(), 'public', 'local-uploads')
const PASSWORD = 'correct horse battery'

async function main() {
  const { deleteOwnAccount } = await import('../../src/lib/accountDeletion')

  const ours = { startsWith: P }
  const cleanup = async () => {
    await prisma.notification.deleteMany({ where: { OR: [{ userId: ours }, { actorId: ours }] } })
    await prisma.feedback.deleteMany({ where: { reference: ours } })
    await prisma.communityNote.deleteMany({ where: { userId: ours } })
    await prisma.report.deleteMany({ where: { reporterId: ours } })
    await prisma.collection.deleteMany({ where: { userId: ours } })
    await prisma.photo.deleteMany({ where: { userId: ours } })
    await prisma.user.deleteMany({ where: { id: ours } })
    await rm(path.join(UPLOADS, 'acctdel'), { recursive: true, force: true })
  }

  try {
    await cleanup()
    // A low cost: the check under test is the comparison, not the work factor.
    const passwordHash = await bcrypt.hash(PASSWORD, 4)
    const makeUser = async (name: string, extra: Record<string, unknown> = {}) =>
      (await prisma.user.create({
        data: { id: `${P}${name}`, email: `${P}${name}@example.invalid`, username: `${P}${name}`, passwordHash, emailVerified: true, ...extra },
      })).id
    const member = await makeUser('member')
    const other = await makeUser('other')
    const third = await makeUser('third')
    const admin = await makeUser('admin', { isAdmin: true })

    const fileOf = (key: string) => path.join(UPLOADS, key)
    const makePhoto = async (name: string, userId: string) => {
      const id = `${P}${name}`
      const keys = { thumbKey: `acctdel/thumbs/${id}.webp`, mediumKey: `acctdel/medium/${id}.webp`, originalKey: `acctdel/originals/${id}.jpg` }
      for (const key of Object.values(keys)) {
        await mkdir(path.dirname(fileOf(key)), { recursive: true })
        await writeFile(fileOf(key), 'x')
      }
      await prisma.photo.create({
        data: {
          id, userId, ...keys, thumbnailPath: `/local-uploads/${keys.thumbKey}`, mediumPath: `/local-uploads/${keys.mediumKey}`,
          originalPath: `/api/photos/${id}/image/original`, width: 300, height: 200, uploadComplete: true, visibility: 'PUBLIC',
          screening: 'CLEAR', imagesPublic: true,
        },
      })
      return { id, files: Object.values(keys).map(fileOf) }
    }

    // What the member owns or caused.
    const mine = await makePhoto('mine', member)
    const theirs = await makePhoto('theirs', other)
    const album = await prisma.collection.create({ data: { name: 'Acctdel album', userId: member, public: true, photos: { create: [{ photoId: mine.id }, { photoId: theirs.id }] } } })
    const othersAlbum = await prisma.collection.create({ data: { name: 'Acctdel other album', userId: other, public: true, photos: { create: [{ photoId: mine.id }, { photoId: theirs.id }] } } })
    const myComment = await prisma.comment.create({ data: { content: 'from the member', userId: member, photoId: theirs.id } })
    const commentOnMine = await prisma.comment.create({ data: { content: 'on the member\'s photo', userId: other, photoId: mine.id } })
    await prisma.like.create({ data: { userId: member, photoId: theirs.id } })
    await prisma.like.create({ data: { userId: other, photoId: mine.id } })
    await prisma.follow.create({ data: { followerId: member, followingId: other } })
    await prisma.follow.create({ data: { followerId: other, followingId: member } })
    await prisma.block.create({ data: { blockerId: third, blockedId: member } })
    await prisma.notification.create({ data: { type: 'like', userId: member, actorId: other, photoId: mine.id } })
    await prisma.notification.create({ data: { type: 'follow', userId: other, actorId: member } })
    await prisma.notification.create({ data: { type: 'comment', userId: other, actorId: member, photoId: theirs.id, commentId: myComment.id } })
    await prisma.communityNote.create({ data: { targetType: 'camera', targetId: `${P}camera`, userId: member, content: 'a note' } })
    await prisma.report.create({ data: { targetType: 'photo', targetId: theirs.id, reason: 'OTHER', reporterId: member } })
    await prisma.feedback.create({ data: { reference: `${P}feedback`, kind: 'OTHER', message: 'a message', userId: member } })

    // What belongs to other people and has nothing to do with the member.
    const othersComment = await prisma.comment.create({ data: { content: 'unrelated', userId: third, photoId: theirs.id } })
    await prisma.like.create({ data: { userId: third, photoId: theirs.id } })
    await prisma.follow.create({ data: { followerId: third, followingId: other } })
    await prisma.notification.create({ data: { type: 'follow', userId: other, actorId: third } })

    console.log('a wrong password')
    const wrong = await deleteOwnAccount(member, 'not the password')
    check('is refused under the password field', !wrong.ok && wrong.field === 'password' && wrong.status === 400, JSON.stringify(wrong))
    check('and deletes nothing', !!(await prisma.user.findUnique({ where: { id: member } })) && !!(await prisma.photo.findUnique({ where: { id: mine.id } })))

    console.log('an admin account')
    const refused = await deleteOwnAccount(admin, PASSWORD)
    check('is refused', !refused.ok && refused.status === 403 && refused.error === 'Admin accounts cannot be deleted here', JSON.stringify(refused))
    check('and is still there', !!(await prisma.user.findUnique({ where: { id: admin } })))

    console.log('a member')
    const result = await deleteOwnAccount(member, PASSWORD)
    check('is deleted', result.ok && result.username === `${P}member`, JSON.stringify(result))
    check('the account row is gone', !(await prisma.user.findUnique({ where: { id: member } })))
    check('their photo is gone', !(await prisma.photo.findUnique({ where: { id: mine.id } })))
    check('and its files', mine.files.every(file => !existsSync(file)))
    check('their album is gone', !(await prisma.collection.findUnique({ where: { id: album.id } })))
    check('and its entries', (await prisma.collectionPhoto.count({ where: { collectionId: album.id } })) === 0)
    check('their comment is gone', !(await prisma.comment.findUnique({ where: { id: myComment.id } })))
    check('a comment on their photo is gone with the photo', !(await prisma.comment.findUnique({ where: { id: commentOnMine.id } })))
    check('their like is gone', (await prisma.like.count({ where: { userId: member } })) === 0)
    check('likes on their photo are gone', (await prisma.like.count({ where: { photoId: mine.id } })) === 0)
    check('follows are gone in both directions', (await prisma.follow.count({ where: { OR: [{ followerId: member }, { followingId: member }] } })) === 0)
    check('blocks naming them are gone', (await prisma.block.count({ where: { OR: [{ blockerId: member }, { blockedId: member }] } })) === 0)
    check('notifications to them are gone', (await prisma.notification.count({ where: { userId: member } })) === 0)
    check('notifications they caused are gone', (await prisma.notification.count({ where: { actorId: member } })) === 0)
    check('their note is gone', (await prisma.communityNote.count({ where: { userId: member } })) === 0)
    check('the report they filed is gone', (await prisma.report.count({ where: { reporterId: member } })) === 0)
    const feedback = await prisma.feedback.findUnique({ where: { reference: `${P}feedback` } })
    check('their feedback stays, no longer linked to an account', feedback !== null && feedback.userId === null)

    console.log('everyone else')
    check('the other accounts remain', (await prisma.user.count({ where: { id: { in: [other, third, admin] } } })) === 3)
    check('another account\'s photo remains', !!(await prisma.photo.findUnique({ where: { id: theirs.id } })))
    check('and its files', theirs.files.every(file => existsSync(file)))
    check('another account\'s album remains', !!(await prisma.collection.findUnique({ where: { id: othersAlbum.id } })))
    const kept = await prisma.collectionPhoto.findMany({ where: { collectionId: othersAlbum.id }, select: { photoId: true } })
    check('holding only the photo that still exists', kept.length === 1 && kept[0].photoId === theirs.id, JSON.stringify(kept))
    check('another account\'s comment remains', !!(await prisma.comment.findUnique({ where: { id: othersComment.id } })))
    check('another account\'s like remains', (await prisma.like.count({ where: { userId: third, photoId: theirs.id } })) === 1)
    check('a follow between two other accounts remains', (await prisma.follow.count({ where: { followerId: third, followingId: other } })) === 1)
    check('a notification between two other accounts remains', (await prisma.notification.count({ where: { userId: other, actorId: third } })) === 1)

    console.log('asking again')
    const again = await deleteOwnAccount(member, PASSWORD)
    check('an account that is gone answers not found', !again.ok && again.status === 404, JSON.stringify(again))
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
