import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { LABS_TAG } from '@/lib/publicCache'
import { requireAdminActor } from '@/lib/admin/auth'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { updateVerb } from '@/lib/admin/adminActionRow'
import { isResourceName } from '@/lib/admin/resources'
import { bulkDeleteResource, bulkUpdateResource, MAX_BULK_IDS } from '@/lib/admin/repository'

/**
 * The same edits and deletions as the resource endpoint, applied to a selection.
 *
 * Kept beside it rather than folded into it: the single-record handlers take an
 * `id` and report one outcome, and overloading them on the shape of the body is
 * how a request meaning "this one" quietly becomes "these two hundred".
 */

/** Deduplicated and bounded, so one request cannot ask for unbounded work. */
function parseIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const ids = raw.filter((v): v is string => typeof v === 'string' && v.length > 0)
  return [...new Set(ids)].slice(0, MAX_BULK_IDS)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ resource: string }> }) {
  const admin = await requireAdminActor()
  if (admin instanceof NextResponse) return admin

  const { resource } = await params
  if (!isResourceName(resource)) {
    return NextResponse.json({ error: 'Unknown section' }, { status: 404 })
  }

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const { ids: rawIds, changes } = body as { ids?: unknown; changes?: unknown }
  const ids = parseIds(rawIds)
  if (ids.length === 0) return NextResponse.json({ error: 'Nothing selected' }, { status: 400 })
  if (!changes || typeof changes !== 'object') {
    return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })
  }

  // Your own row is the one most likely to be in a select-all, and clearing
  // your own administrator flag locks you out with no way back through the
  // interface. Refused rather than skipped, so the count cannot come back
  // saying it changed everything when it deliberately left one out.
  if (resource === 'users' && 'isAdmin' in (changes as Record<string, unknown>) && ids.includes(admin.id)) {
    return NextResponse.json(
      { error: 'Your own account is in the selection, and you cannot change your own administrator status' },
      { status: 400 }
    )
  }

  const result = await bulkUpdateResource(resource, ids, changes as Record<string, unknown>)
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 })
  // Nothing was written when nothing was updated, so there is nothing to log.
  if (result.updated > 0) {
    await recordAdminAction(admin, {
      action: updateVerb(resource, result.changes),
      resource,
      targetIds: ids,
      detail: { changes: result.changes, updated: result.updated },
    })
  }
  return NextResponse.json({ updated: result.updated, requested: ids.length, failed: result.failed })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ resource: string }> }) {
  const admin = await requireAdminActor()
  if (admin instanceof NextResponse) return admin

  const { resource } = await params
  if (!isResourceName(resource)) {
    return NextResponse.json({ error: 'Unknown section' }, { status: 404 })
  }

  const body = await req.json().catch(() => null)
  const ids = parseIds((body as { ids?: unknown } | null)?.ids)
  if (ids.length === 0) return NextResponse.json({ error: 'Nothing selected' }, { status: 400 })

  // The single-record path refuses this for the same reason: removing your own
  // account midway through signs you out and leaves one fewer administrator.
  // Refused rather than skipped, so the count cannot come back quietly short.
  if (resource === 'users' && ids.includes(admin.id)) {
    return NextResponse.json({ error: 'Your own account is in the selection' }, { status: 400 })
  }

  const result = await bulkDeleteResource(resource, ids)
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 })
  if (result.deleted > 0) {
    await recordAdminAction(admin, { action: 'delete', resource, targetIds: ids, detail: { deleted: result.deleted } })
  }
  // Whether any lab is left decides the footer's Labs link.
  if (resource === 'labs') revalidateTag(LABS_TAG, { expire: 0 })
  return NextResponse.json({ deleted: result.deleted, requested: ids.length })
}
