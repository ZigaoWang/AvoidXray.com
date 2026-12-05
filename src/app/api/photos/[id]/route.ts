import { after, NextRequest, NextResponse } from 'next/server'
import { blockedFromInteracting } from '@/lib/blocks'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { deleteEmptyRolls, leaveRollsForGear } from '@/lib/rolls'
import { discardStoredKeys } from '@/lib/oss'
import { storedKeys, syncStorageAfterVisibilityChange } from '@/lib/photoStorage'
import { afterVisibilityChange, PHOTO_FILE_KEYS } from '@/lib/photoVisibilityChange'
import { refreshPublicCards } from '@/lib/seo/profileCard'
import { canViewPhoto } from '@/lib/photoVisibility'
import { VALIDATION_LIMITS } from '@/lib/validation'
import { readJsonObject, invalidBody, asNullableString } from '@/lib/requestBody'
import { hasBlockedWords, blockedWordsMessage } from '@/lib/wordFilter'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const photo = await prisma.photo.findUnique({
    where: { id },
    include: { camera: true, filmStock: true }
  })

  // /photos/[id] already gates on canViewPhoto; this route served the same
  // record — including originalPath — to anyone holding the id, which made a
  // private or half-uploaded photo retrievable by URL alone. A viewer who may
  // not see it gets the same 404 as one that does not exist, so the endpoint
  // cannot be used to test whether an id is real.
  const session = await getServerSession(authOptions)
  const viewerId = (session?.user as { id?: string } | undefined)?.id ?? null

  if (!photo || !canViewPhoto(photo, viewerId)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  // Blocks apply both ways, as on the photo page.
  if (viewerId && (await blockedFromInteracting(viewerId, photo.userId))) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  // Whether the edit page may open for this viewer. PATCH lets an admin fix
  // someone else's details, so the page has to know one is looking.
  const canEdit = viewerId === photo.userId || (viewerId !== null && (
    await prisma.user.findUnique({ where: { id: viewerId }, select: { isAdmin: true } })
  )?.isAdmin === true)

  return NextResponse.json({ ...photo, canEdit })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
  }

  const { id } = await params
  const currentUserId = (session.user as { id: string }).id

  const photo = await prisma.photo.findUnique({ where: { id }, select: { userId: true, rollId: true, ...PHOTO_FILE_KEYS } })
  if (!photo) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  // Check permission: must be photo owner OR admin
  const currentUser = await prisma.user.findUnique({ where: { id: currentUserId }, select: { id: true, username: true, isAdmin: true } })
  if (photo.userId !== currentUserId && !currentUser?.isAdmin) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  }

  // The row first, then the files. The other way round, a failed row delete
  // left the photo listed with its images gone; this way a failed file delete
  // leaves an unreferenced object, which the OSS sweep collects. deleteMany so
  // a second request racing this one gets a 404 rather than a 500.
  const { count } = await prisma.photo.deleteMany({ where: { id } })
  if (count === 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  // Logged only when an admin removed someone else's photo; an owner
  // deleting their own is not an admin action.
  if (photo.userId !== currentUserId && currentUser) {
    await recordAdminAction(currentUser, { action: 'delete', resource: 'photos', targetIds: [id] })
  }

  await deleteEmptyRolls([photo.rollId])
  await discardStoredKeys(storedKeys(photo), 'photo delete')
  if (photo.userId) await refreshPublicCards([photo.userId])

  return NextResponse.json({ success: true })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
    }

    const { id } = await params
    const currentUserId = (session.user as { id: string }).id
    const body = await readJsonObject(req)
    if (!body) return invalidBody()
    const { caption, visibility } = body
    // Nullable: sending null is how the edit form clears a camera, a film
    // stock, or a date. The date was read with asString, which collapsed that
    // null into undefined, so a date entered by mistake could never be removed.
    const cameraId = asNullableString(body.cameraId)
    const filmStockId = asNullableString(body.filmStockId)
    const takenDate = asNullableString(body.takenDate)

    // Checked here rather than at the update: an unparseable date reaches
    // Prisma as Invalid Date and comes back to the caller as a 500.
    if (takenDate && Number.isNaN(new Date(`${takenDate}T00:00:00Z`).getTime())) {
      return NextResponse.json({ error: 'takenDate must be a calendar date' }, { status: 400 })
    }

    const photo = await prisma.photo.findUnique({ where: { id } })
    if (!photo) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 })
    }

    // Check permission: must be photo owner OR admin
    // Set only when an admin edits someone else's photo, which is logged.
    let actingAdmin: { id: string; username: string } | null = null
    if (photo.userId !== currentUserId) {
      const currentUser = await prisma.user.findUnique({ where: { id: currentUserId } })
      if (!currentUser?.isAdmin) {
        return NextResponse.json({ error: 'Not authorized to edit this photo' }, { status: 403 })
      }
      actingAdmin = currentUser
    }
    const isAdmin = actingAdmin !== null

    // Validate camera exists if provided
    if (cameraId) {
      const camera = await prisma.camera.findUnique({ where: { id: cameraId } })
      if (!camera) {
        console.error(`[Photo PATCH] Camera not found: ${cameraId}`)
        return NextResponse.json({ error: 'Camera not found' }, { status: 400 })
      }
    }

    // Validate film stock exists if provided
    if (filmStockId) {
      const filmStock = await prisma.filmStock.findUnique({ where: { id: filmStockId } })
      if (!filmStock) {
        console.error(`[Photo PATCH] Film stock not found: ${filmStockId}`)
        return NextResponse.json({ error: 'Film not found' }, { status: 400 })
      }
    }

    if (caption !== undefined && caption !== null) {
      if (typeof caption !== 'string') {
        return NextResponse.json({ error: 'Caption must be text' }, { status: 400 })
      }
      if (caption.length > VALIDATION_LIMITS.MAX_CAPTION_LENGTH) {
        return NextResponse.json(
          { error: `Caption must be ${VALIDATION_LIMITS.MAX_CAPTION_LENGTH} characters or fewer` },
          { status: 400 }
        )
      }
      if (hasBlockedWords(caption, 'text')) {
        return NextResponse.json({ error: blockedWordsMessage('The caption') }, { status: 400 })
      }
    }

    // Only the owner decides who can see their photo. An admin can fix a
    // photo's metadata, but flipping someone else's published photo public is
    // not moderation, so it is refused rather than silently ignored.
    //
    // An unpublished photo is the exception: uploading on another user's behalf
    // creates the record first and sets its metadata — visibility included — in
    // this PATCH, so refusing there failed the whole admin upload flow. The
    // admin supplied the photo in that case, so they choose how it lands.
    if (visibility !== undefined) {
      if (visibility !== 'PUBLIC' && visibility !== 'PRIVATE') {
        return NextResponse.json({ error: 'visibility must be PUBLIC or PRIVATE' }, { status: 400 })
      }
      if (isAdmin && photo.uploadComplete) {
        return NextResponse.json(
          { error: 'Only the owner can change a photo\'s visibility' },
          { status: 403 }
        )
      }
    }

    const nextCameraId = cameraId !== undefined ? (cameraId || null) : photo.cameraId
    const nextFilmStockId = filmStockId !== undefined ? (filmStockId || null) : photo.filmStockId
    if (photo.userId) await leaveRollsForGear(photo.userId, [id], { cameraId: nextCameraId, filmStockId: nextFilmStockId })
    const updated = await prisma.photo.update({
      where: { id },
      data: {
        caption: caption !== undefined ? caption : photo.caption,
        cameraId: nextCameraId,
        filmStockId: nextFilmStockId,
        uploadComplete: true,
        visibility: visibility ?? photo.visibility,
        takenDate: takenDate !== undefined
          ? (takenDate ? new Date(takenDate + 'T00:00:00Z') : null)
          : photo.takenDate
      }
    })

    if (actingAdmin) {
      // What the request set, read back from the row so the log holds the
      // values written rather than the raw body.
      const changes: Record<string, unknown> = {}
      if (caption !== undefined) changes.caption = updated.caption
      if (cameraId !== undefined) changes.cameraId = updated.cameraId
      if (filmStockId !== undefined) changes.filmStockId = updated.filmStockId
      if (takenDate !== undefined) changes.takenDate = updated.takenDate
      if (visibility !== undefined) changes.visibility = updated.visibility
      if (!photo.uploadComplete) changes.uploadComplete = true
      await recordAdminAction(actingAdmin, { action: 'update', resource: 'photos', targetIds: [id], detail: { changes } })
    }

    if (updated.visibility !== photo.visibility) {
      await afterVisibilityChange([updated], updated.visibility)
    } else if (!photo.uploadComplete) {
      // Publishing: an upload's files were kept private until now.
      after(() => syncStorageAfterVisibilityChange([id]))
    }

    console.log(`[Photo PATCH] Updated photo ${id}: cameraId=${updated.cameraId}, filmStockId=${updated.filmStockId}, uploadComplete=${updated.uploadComplete}${isAdmin ? ' (by admin)' : ''}`)

    return NextResponse.json(updated)
  } catch (error) {
    console.error('[Photo PATCH] Error:', error)
    return NextResponse.json({ error: 'Could not save the photo' }, { status: 500 })
  }
}
