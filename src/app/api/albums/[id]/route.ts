import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { Prisma } from '@prisma/client'
import { visibleToViewer } from '@/lib/photoVisibility'
import { MAX_ALBUM_PHOTO_IDS, NOT_YOUR_PHOTOS, resolveOwnedPhotoIds } from '@/lib/albumPhotos'
import { readJsonObject, invalidBody } from '@/lib/requestBody'
import { enforceLimit } from '@/lib/rateLimit'
import { LIMITS } from '@/lib/rateLimitPolicy'
import { ALBUM_NAME_MAX, ALBUM_DESCRIPTION_MAX } from '@/lib/validation'
import { hasBlockedWords, blockedWordsMessage } from '@/lib/wordFilter'
import { MAX_ALBUM_ORDER_IDS } from '@/lib/albumLimits'

/**
 * Upper bound on the membership rows GET returns.
 *
 * The nested read carried no LIMIT, so asking for an album meant hydrating
 * every photo in it. The same bound as the order endpoint (MAX_ALBUM_ORDER_IDS),
 * and well past the largest album on the site — an album beyond this would be
 * edited against a truncated list, so it is the number to revisit if albums
 * that size ever appear.
 */
const ALBUM_PHOTOS_MAX = MAX_ALBUM_ORDER_IDS

// GET /api/albums/[id] - Get album details
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  const userId = (session?.user as { id?: string } | undefined)?.id ?? null

  // The edit page is the only thing that reads this: it needs the album's own
  // fields and the ids of the photos in it, to diff against what the grid has
  // selected. It used to be handed a byline, a whole 31-column film stock and
  // a like count per photo, none of which it looks at.
  const album = await prisma.collection.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      name: true,
      description: true,
      public: true,
      photos: {
        // A public album can still hold a private photo. The owner sees their
        // own here — the edit page is built on this response — and nobody else
        // does. /albums/[id] applies the same filter; this route served the
        // unfiltered set, so a private photo leaked to anyone who asked for it
        // over the API rather than through the page.
        where: { photo: visibleToViewer(userId) },
        select: {
          id: true,
          photo: { select: { id: true, thumbnailPath: true, caption: true } }
        },
        orderBy: { order: 'asc' },
        take: ALBUM_PHOTOS_MAX
      }
    }
  })

  if (!album) {
    return NextResponse.json({ error: 'Album not found' }, { status: 404 })
  }

  // A private album belongs to its owner alone. Answering 404 rather than 403
  // keeps the album's existence private too.
  if (!album.public && album.userId !== userId) {
    return NextResponse.json({ error: 'Album not found' }, { status: 404 })
  }

  return NextResponse.json(album)
}

// PATCH /api/albums/[id] - Update album (name, description, public, add/remove photos)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
  }

  const userId = (session.user as { id: string }).id

  // Shares the 'album-write' bucket with creating, because an account that can
  // rewrite one album's public text without limit does not need to create new
  // ones to do the same damage.
  const limited = enforceLimit(
    'album-write', userId, LIMITS.contentWrite.perUser,
    'You are editing albums very quickly. Please wait a moment.'
  )
  if (limited) return limited

  const body = await readJsonObject(req)
  if (!body) return invalidBody()
  const { name, description, addPhotoIds, removePhotoIds } = body
  const isPublic = body.public

  // Bounded before anything is read. Removal had no limit at all, so one
  // request could hand Postgres an IN list of any length, and an addition past
  // the cap was cut short inside resolveOwnedPhotoIds and then refused as
  // someone else's photos, which is not what went wrong.
  for (const list of [addPhotoIds, removePhotoIds]) {
    if (Array.isArray(list) && list.length > MAX_ALBUM_PHOTO_IDS) {
      return NextResponse.json(
        { error: `Change at most ${MAX_ALBUM_PHOTO_IDS} photos at a time` },
        { status: 400 }
      )
    }
  }

  // Check ownership
  const album = await prisma.collection.findUnique({
    where: { id },
    select: { userId: true }
  })

  if (!album) {
    return NextResponse.json({ error: 'Album not found' }, { status: 404 })
  }

  if (album.userId !== userId) {
    return NextResponse.json({ error: 'You can only change your own' }, { status: 403 })
  }

  const updateData: Prisma.CollectionUpdateInput = {}

  // Each field is checked for its own type before being written. Previously a
  // non-string name threw on .trim() as a 500, a non-boolean `public` reached
  // Prisma and failed there, and an empty name was accepted here even though
  // creating an album rejects one. The length caps are creation's too: an
  // album made within them could be edited past them afterwards.
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      return NextResponse.json({ error: 'Album name is required' }, { status: 400 })
    }
    if (name.trim().length > ALBUM_NAME_MAX) {
      return NextResponse.json(
        { error: `Album name must be ${ALBUM_NAME_MAX} characters or fewer` },
        { status: 400 }
      )
    }
    if (hasBlockedWords(name, 'text')) {
      return NextResponse.json({ error: blockedWordsMessage('The album name') }, { status: 400 })
    }
    updateData.name = name.trim()
  }

  if (description !== undefined) {
    if (typeof description === 'string' && description.length > ALBUM_DESCRIPTION_MAX) {
      return NextResponse.json(
        { error: `Description must be ${ALBUM_DESCRIPTION_MAX} characters or fewer` },
        { status: 400 }
      )
    }
    if (hasBlockedWords(typeof description === 'string' ? description : '', 'text')) {
      return NextResponse.json({ error: blockedWordsMessage('The description') }, { status: 400 })
    }
    updateData.description = typeof description === 'string' ? description.trim() || null : null
  }

  if (isPublic !== undefined) {
    if (typeof isPublic !== 'boolean') {
      return NextResponse.json({ error: 'public must be true or false' }, { status: 400 })
    }
    updateData.public = isPublic
  }

  // Photo additions and removals go into a single nested write, built up here
  // so both can be applied in one update rather than clobbering each other.
  const photoOps: Prisma.CollectionPhotoUpdateManyWithoutCollectionNestedInput = {}

  if (Array.isArray(addPhotoIds) && addPhotoIds.length > 0) {
    // Only the caller's own photos. Refused rather than silently filtered, so a
    // client that sends the wrong thing is told, instead of quietly saving an
    // album that is missing photos the person thought they had added.
    const { ids, rejected } = await resolveOwnedPhotoIds(addPhotoIds, userId)
    if (rejected > 0) {
      return NextResponse.json({ error: NOT_YOUR_PHOTOS }, { status: 403 })
    }

    // Append after whatever is already in the album.
    const maxOrder = await prisma.collectionPhoto.findFirst({
      where: { collectionId: id },
      orderBy: { order: 'desc' },
      select: { order: true }
    })

    const startOrder = (maxOrder?.order ?? -1) + 1

    // A photo the album already holds is the outcome the caller asked for, so
    // a duplicate is skipped rather than refused. A plain nested create broke
    // @@unique([collectionId, photoId]) and surfaced as a 500 on a double
    // submit, which the upload page hits when the album step is retried after
    // the photos were already published. Leaving the check to the database
    // covers the race as well, and a P2002 would roll the whole nested write
    // back, losing the name change and the removals with it.
    photoOps.createMany = {
      data: ids.map((photoId, index) => ({
        photoId,
        order: startOrder + index
      })),
      skipDuplicates: true
    }
  }

  // Scoped to this album's rows by the nested write, and the album's ownership
  // is checked above, so removal needs no further permission check — only that
  // the ids are actually a list of ids.
  if (Array.isArray(removePhotoIds)) {
    const ids = removePhotoIds.filter((photoId): photoId is string => typeof photoId === 'string')
    if (ids.length > 0) photoOps.deleteMany = { photoId: { in: ids } }
  }

  if (photoOps.createMany || photoOps.deleteMany) {
    updateData.photos = photoOps
  }

  // The album's own row. Every caller of this endpoint — the upload page, the
  // edit page, and the two dialogs on a photo page — checks the status and
  // then re-renders from the server, so the membership list it used to return
  // was an entire album of full Photo rows nobody read.
  const updatedAlbum = await prisma.collection.update({
    where: { id },
    data: updateData
  })

  return NextResponse.json(updatedAlbum)
}

// DELETE /api/albums/[id] - Delete album
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
  }

  const userId = (session.user as { id: string }).id

  // Check ownership
  const album = await prisma.collection.findUnique({
    where: { id },
    select: { userId: true }
  })

  if (!album) {
    return NextResponse.json({ error: 'Album not found' }, { status: 404 })
  }

  if (album.userId !== userId) {
    return NextResponse.json({ error: 'You can only change your own' }, { status: 403 })
  }

  // deleteMany, so a second request racing this one gets a 404, not a 500.
  const { count } = await prisma.collection.deleteMany({ where: { id, userId } })
  if (count === 0) {
    return NextResponse.json({ error: 'Album not found' }, { status: 404 })
  }

  return NextResponse.json({ success: true })
}
