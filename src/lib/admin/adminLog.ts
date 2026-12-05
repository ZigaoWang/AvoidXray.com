import { prisma } from '@/lib/db'
import { buildAdminActionRow, type AdminActionInput, type AdminActor } from './adminActionRow'

export type { AdminActionInput, AdminActor } from './adminActionRow'

/**
 * Records an admin write in the action log, read at /admin/activity.
 *
 * Called after the action has succeeded, and never allowed to fail it: the
 * change is already made, and answering the admin with an error would have
 * them retry something that worked. A row that could not be written is
 * reported in the server log instead.
 */
export async function recordAdminAction(admin: AdminActor, input: AdminActionInput): Promise<void> {
  try {
    const { detail, ...row } = buildAdminActionRow(admin, input)
    await prisma.adminAction.create({ data: { ...row, ...(detail ? { detail } : {}) } })
  } catch (error) {
    console.error(`[admin log] could not record ${input.action} ${input.resource}:`, error)
  }
}
