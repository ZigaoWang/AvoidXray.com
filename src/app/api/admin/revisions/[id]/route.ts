import { NextRequest, NextResponse } from 'next/server'
import { requireAdminActor } from '@/lib/admin/auth'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { reviewRevision } from '@/lib/revisions'
import { readJsonObject, invalidBody } from '@/lib/requestBody'

/**
 * A decision on one proposal.
 *
 * Field level: a reviewer accepts what is right and refuses the rest with a
 * reason, which is the normal outcome for a generated batch where most of a
 * proposal is correct and one value is not.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminActor()
  if (admin instanceof NextResponse) return admin

  const { id } = await params
  const body = await readJsonObject(req)
  if (!body) return invalidBody()

  const approve = Array.isArray(body.approve)
    ? body.approve.filter((f): f is string => typeof f === 'string')
    : []

  // Field name to reason. A rejection is recorded as an event with its reason,
  // not as a standing judgement, so the same value can be proposed again later.
  const reject: Record<string, string> = {}
  if (body.reject && typeof body.reject === 'object') {
    for (const [field, reason] of Object.entries(body.reject as Record<string, unknown>)) {
      if (typeof field === 'string') {
        reject[field] = typeof reason === 'string' && reason.trim() ? reason.trim() : 'No reason given'
      }
    }
  }

  if (approve.length === 0 && Object.keys(reject).length === 0) {
    return NextResponse.json({ error: 'Nothing decided' }, { status: 400 })
  }

  const result = await reviewRevision(id, { approve, reject, reviewedById: admin.id })
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 })

  // Field names only: the values are on the revision itself.
  await recordAdminAction(admin, {
    action: result.applied.length > 0 ? 'approve' : 'reject',
    resource: 'revisions',
    targetIds: [id],
    detail: { approved: result.applied, rejected: Object.keys(reject) },
  })

  return NextResponse.json(result)
}
