import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { invalidBody, readJsonObject } from '@/lib/requestBody'
import { MAX_ALBUM_ORDER_IDS } from '@/lib/albumLimits'

/**
 * Puts an album's photos in the order given. Photos of the album not named
 * keep their order after them; ids that are not in the album are ignored.
 * The owner's own albums only.
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  const userId = (session?.user as { id?: string } | undefined)?.id
  if (!userId) return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
  const { id } = await params

  const album = await prisma.collection.findFirst({ where: { id, userId }, select: { id: true } })
  if (!album) return NextResponse.json({ error: 'Album not found' }, { status: 404 })

  const body = await readJsonObject(req)
  const raw = Array.isArray(body?.photoIds) ? body.photoIds : null
  if (!raw || !raw.every(v => typeof v === 'string')) return invalidBody()
  if (raw.length > MAX_ALBUM_ORDER_IDS) {
    return NextResponse.json({ error: `Order at most ${MAX_ALBUM_ORDER_IDS} photos at a time` }, { status: 400 })
  }

  const members = await prisma.collectionPhoto.findMany({
    where: { collectionId: id },
    select: { photoId: true, order: true },
    orderBy: [{ order: 'asc' }, { photoId: 'asc' }],
  })
  const inAlbum = new Set(members.map(m => m.photoId))
  const named = [...new Set(raw as string[])].filter(photoId => inAlbum.has(photoId))
  const namedSet = new Set(named)
  const rest = members.map(m => m.photoId).filter(photoId => !namedSet.has(photoId))
  // Only the rows whose place changes are written, so moving one photo in a
  // large album is not a thousand updates.
  const current = new Map(members.map(m => [m.photoId, m.order]))
  const moves = [...named, ...rest].flatMap((photoId, order) => (current.get(photoId) === order ? [] : [{ photoId, order }]))
  if (moves.length > 0) {
    await prisma.$transaction(moves.map(({ photoId, order }) =>
      prisma.collectionPhoto.update({ where: { collectionId_photoId: { collectionId: id, photoId } }, data: { order } })))
  }
  return NextResponse.json({ ok: true })
}
