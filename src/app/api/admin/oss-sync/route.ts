import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin, requireAdminActor } from '@/lib/admin/auth'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { readJsonObject, invalidBody, asString } from '@/lib/requestBody'
import { surveyBucket, surveyFingerprint, sweepOrphans } from '@/lib/admin/ossSweep'

/** How many keys of each kind the check shows, so the decision is made against names. */
const PREVIEW = 20

// GET: Check for orphaned files without deleting
export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied

  const survey = await surveyBucket()

  return NextResponse.json({
    ossTotal: survey.ossTotal,
    dbTotal: survey.dbTotal,
    orphaned: survey.orphanedKeys.length,
    skipped: survey.unknownKeys.length,
    // Held back only because they are recent; they become orphans on a later
    // run if nothing has claimed them by then.
    tooRecent: survey.tooRecentKeys.length,
    orphanedKeys: survey.orphanedKeys.slice(0, PREVIEW),
    unknownKeys: survey.unknownKeys.slice(0, PREVIEW),
    // Sent back with the delete. It names this exact set of orphans.
    fingerprint: surveyFingerprint(survey),
  })
}

/**
 * Deletes the orphans the check found, and only those.
 *
 * The bucket is surveyed again here and the delete is refused unless the
 * result matches the check the admin confirmed. It used to delete whatever
 * this second survey found, so the count in the confirmation could be a
 * different set of files from the ones that went.
 */
export async function DELETE(req: NextRequest) {
  const admin = await requireAdminActor()
  if (admin instanceof NextResponse) return admin

  const body = await readJsonObject(req)
  if (!body) return invalidBody()
  const expected = asString(body.fingerprint)
  if (!expected) {
    return NextResponse.json({ error: 'Check storage first' }, { status: 400 })
  }

  const survey = await surveyBucket()
  if (surveyFingerprint(survey) !== expected) {
    return NextResponse.json(
      { error: 'Storage changed since the check. Check again and review the new list.' },
      { status: 409 }
    )
  }

  const { deleted, failed } = await sweepOrphans(survey)
  await recordAdminAction(admin, {
    action: 'run',
    resource: 'maintenance',
    count: deleted,
    detail: { task: 'orphaned files', deleted, failed: failed.length },
  })

  return NextResponse.json({
    success: true,
    orphaned: survey.orphanedKeys.length,
    deleted,
    failed: failed.length,
  })
}
