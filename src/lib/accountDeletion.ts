import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { deleteUsers } from '@/lib/admin/repository'

/**
 * Deleting your own account, from Settings.
 *
 * The removal itself is the admin one (deleteUsers): the account row, what
 * cascades from it, the rows that carry no cascade, and every stored file.
 * This adds what the admin path does not need: proof that the person asking
 * is the owner, and a refusal for admin accounts, so the site cannot lose its
 * last administrator to one dialog.
 *
 * What goes: photos, rolls, albums, comments, likes, follows in both
 * directions, blocks, notifications to and from the account, notes, note
 * votes, reports it filed, imports and exports. What stays, with the link to
 * the account cleared by the schema's SetNull: feedback threads, catalog
 * revisions, verified catalog fields, and cameras and labs it added, which
 * are shared records.
 */
export type AccountDeletion =
  | { ok: true; username: string }
  | { ok: false; status: number; error: string; field?: 'password' }

export async function deleteOwnAccount(userId: string, password: string): Promise<AccountDeletion> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, passwordHash: true, isAdmin: true, avatar: true },
  })
  if (!user) return { ok: false, status: 404, error: 'User not found' }

  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return { ok: false, status: 400, error: 'That is not your current password', field: 'password' }
  }

  if (user.isAdmin) return { ok: false, status: 403, error: 'Admin accounts cannot be deleted here' }

  // deleteUsers removes the avatar file. Avatar URLs are public and their keys
  // carry no owner, so an account can point at another account's picture;
  // deleting this account must not take that picture with it. Clearing the
  // field first leaves the file to the account still using it.
  if (user.avatar && (await prisma.user.count({ where: { avatar: user.avatar, id: { not: user.id } } })) > 0) {
    await prisma.user.update({ where: { id: user.id }, data: { avatar: null } })
  }

  const deleted = await deleteUsers([user.id])
  // Already gone: a second request that passed the checks alongside the first.
  if (deleted === 0) return { ok: false, status: 404, error: 'User not found' }
  return { ok: true, username: user.username }
}
