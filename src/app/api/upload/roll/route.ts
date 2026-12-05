import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { rollFromBatch } from '@/lib/rolls'
import { enforceLimit } from '@/lib/rateLimit'
import { LIMITS } from '@/lib/rateLimitPolicy'
import { readJsonObject, invalidBody, asNullableString } from '@/lib/requestBody'
import { hasBlockedWords, blockedWordsMessage } from '@/lib/wordFilter'
import { ROLL_TITLE_MAX } from '@/app/upload/types'

/** The most photos one upload can put in a roll. Each is one row update. */
const MAX_IDS = 500

/**
 * Makes one roll of the photos an upload just published.
 *
 * Called once by the upload page after every photo has published. The roll
 * belongs to whoever the photos belong to, so an admin uploading for another
 * account makes that account's roll, under the same test the per-photo PATCH
 * applies: the photos' owner, or an admin.
 *
 * Answers `{ rollId }`, null when fewer than two photos qualified. Asking
 * again for the same photos is harmless and answers null.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
  }
  const currentUserId = (session.user as { id: string }).id

  // Its own namespace on the upload allowance, as the cleanup route has.
  const limited = enforceLimit(
    'upload-roll', currentUserId, LIMITS.upload.perUser,
    'Too many uploads in a short time. Please wait a little and continue.'
  )
  if (limited) return limited

  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0))]
    : []
  if (!ids.length) return NextResponse.json({ error: 'No photos' }, { status: 400 })
  // Refused rather than cut short: a roll holding the first part of an upload
  // would look complete.
  if (ids.length > MAX_IDS) {
    return NextResponse.json({ error: `A roll takes at most ${MAX_IDS} photos` }, { status: 400 })
  }

  if (body.title !== undefined && body.title !== null && typeof body.title !== 'string') {
    return NextResponse.json({ error: 'The roll title must be text' }, { status: 400 })
  }
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (title.length > ROLL_TITLE_MAX) {
    return NextResponse.json({ error: `The roll title must be ${ROLL_TITLE_MAX} characters or fewer` }, { status: 400 })
  }
  if (hasBlockedWords(title, 'text')) {
    return NextResponse.json({ error: blockedWordsMessage('The roll title') }, { status: 400 })
  }

  const cameraId = asNullableString(body.cameraId) || null
  const filmStockId = asNullableString(body.filmStockId) || null

  // One owner for the whole roll. Ids that match nothing are left out, the
  // way a photo removed in another tab would be.
  const owners = await prisma.photo.findMany({
    where: { id: { in: ids }, userId: { not: null } },
    select: { userId: true },
    distinct: ['userId'],
  })
  if (owners.length === 0) return NextResponse.json({ error: 'Photos not found' }, { status: 404 })
  if (owners.length > 1) {
    return NextResponse.json({ error: 'A roll holds one account\'s photos' }, { status: 400 })
  }
  const ownerId = owners[0].userId!
  // Set when an admin files someone else's photos into a roll, which is logged.
  let actingAdmin: { id: string; username: string } | null = null
  if (ownerId !== currentUserId) {
    const currentUser = await prisma.user.findUnique({ where: { id: currentUserId }, select: { id: true, username: true, isAdmin: true } })
    if (!currentUser?.isAdmin) {
      return NextResponse.json({ error: 'Not authorized to edit these photos' }, { status: 403 })
    }
    actingAdmin = currentUser
  }

  if (cameraId && !(await prisma.camera.findUnique({ where: { id: cameraId }, select: { id: true } }))) {
    return NextResponse.json({ error: 'Camera not found' }, { status: 400 })
  }
  if (filmStockId && !(await prisma.filmStock.findUnique({ where: { id: filmStockId }, select: { id: true } }))) {
    return NextResponse.json({ error: 'Film not found' }, { status: 400 })
  }

  try {
    const rollId = await rollFromBatch(ownerId, ids, { title: title || null, cameraId, filmStockId })
    if (actingAdmin && rollId) {
      await recordAdminAction(actingAdmin, {
        action: 'create',
        resource: 'rolls',
        targetIds: [rollId],
        detail: { owner: ownerId, photos: ids.length },
      })
    }
    return NextResponse.json({ rollId })
  } catch (error) {
    console.error('[Upload roll] Error:', error)
    return NextResponse.json({ error: 'Could not make the roll' }, { status: 500 })
  }
}
