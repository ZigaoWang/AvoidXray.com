import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireAdminActor } from '@/lib/admin/auth'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { readJsonObject, invalidBody, asString } from '@/lib/requestBody'

// The DELETE handler that lived here is gone. It duplicated deleteResource in
// lib/admin/repository with files deleted before rows, and nothing called it:
// the admin table deletes through /api/admin/resources.
//
// So is the branch that set isAdmin on any account. Nothing in the interface
// called it, and it skipped the guard that stops an administrator removing
// their own access. Roles change through /api/admin/resources/users.

/** Housekeeping that has no record of its own to hang off. Only `cleanup` today. */
export async function PATCH(req: NextRequest) {
  const admin = await requireAdminActor()
  if (admin instanceof NextResponse) return admin

  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const type = asString(body.type)
  if (type !== 'cleanup') {
    return NextResponse.json({ error: 'Unknown request type' }, { status: 400 })
  }

  // Rows left behind by deleted accounts. Neither table has a cascading
  // relation to User, so nothing else removes them.
  const existingUserIds = (await prisma.user.findMany({ select: { id: true } })).map(u => u.id)
  const deletedNotifications = await prisma.notification.deleteMany({
    where: { actorId: { notIn: existingUserIds } },
  })
  const deletedSubmissions = await prisma.moderationSubmission.deleteMany({
    where: { submittedBy: { notIn: existingUserIds } },
  })

  const cleaned = {
    notifications: deletedNotifications.count,
    moderationSubmissions: deletedSubmissions.count,
  }
  await recordAdminAction(admin, {
    action: 'run',
    resource: 'maintenance',
    count: cleaned.notifications + cleaned.moderationSubmissions,
    detail: { task: 'leftover records', ...cleaned },
  })

  // Cameras and film stocks are deliberately not touched. This swept away
  // every catalog row that happened to have no photos yet, which is not an
  // orphan: it is an entry nobody has shot with, including one an
  // administrator wrote by hand that morning.
  return NextResponse.json({
    success: true,
    cleaned,
  })
}
