/**
 * The admin action log row: ids capped with the true count kept, secrets and
 * email addresses never stored, and the one-line summary the activity page
 * shows.
 *
 *   npx tsx scripts/test/adminActionRow.test.ts
 */
import {
  buildAdminActionRow,
  cleanDetail,
  MAX_DETAIL_STRING,
  MAX_STORED_TARGET_IDS,
  summarizeDetail,
  updateVerb,
} from '../../src/lib/admin/adminActionRow'

let pass = 0
let fail = 0

function check(name: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got)
  const b = JSON.stringify(want)
  if (a === b) {
    pass++
  } else {
    fail++
    console.error(`  FAIL ${name}: got ${a}, want ${b}`)
  }
}

const admin = { id: 'admin-1', username: 'someadmin' }

// Ids and count
const many = Array.from({ length: 120 }, (_, i) => `id-${i}`)
const bulk = buildAdminActionRow(admin, { action: 'delete', resource: 'photos', targetIds: many })
check('ids capped', bulk.targetIds.length, MAX_STORED_TARGET_IDS)
check('first ids kept in order', bulk.targetIds.slice(0, 2), ['id-0', 'id-1'])
check('true count kept', bulk.count, 120)
check('admin copied', [bulk.adminId, bulk.adminUsername], ['admin-1', 'someadmin'])
check('no detail is null', bulk.detail, null)

const few = buildAdminActionRow(admin, { action: 'update', resource: 'users', targetIds: ['a', '', 'b'] })
check('empty ids dropped', few.targetIds, ['a', 'b'])
check('count follows ids', few.count, 2)

const run = buildAdminActionRow(admin, { action: 'run', resource: 'maintenance', count: 7 })
check('explicit count with no ids', [run.targetIds, run.count], [[], 7])
check('negative count floored', buildAdminActionRow(admin, { action: 'run', resource: 'maintenance', count: -3 }).count, 0)

// Forbidden fields
check(
  'secrets and addresses stripped',
  cleanDetail({
    changes: {
      passwordHash: 'x',
      password: 'x',
      resetToken: 'x',
      verificationToken: 'x',
      apiSecret: 'x',
      email: 'someone@example.com',
      contactEmail: 'x',
      emailVerified: true,
      isAdmin: true,
    },
  }),
  { changes: { emailVerified: true, isAdmin: true } },
)
check('address inside text dropped', cleanDetail({ bio: 'write to someone@example.com', name: 'Plain' }), { name: 'Plain' })
check('nested forbidden key stripped', cleanDetail({ a: { b: { token: 'x', keep: 1 } } }), { a: { b: { keep: 1 } } })
check('nothing left is null', cleanDetail({ password: 'x' }), null)
check('array detail ignored', cleanDetail([1, 2] as unknown as Record<string, unknown>), null)

// Values
const long = 'a'.repeat(MAX_DETAIL_STRING + 50)
const cut = cleanDetail({ bio: long })?.bio as string
check('long text cut', cut.length, MAX_DETAIL_STRING)
check('cut text ends with ellipsis', cut.endsWith('…'), true)
check(
  'dates, bigints and undefined',
  cleanDetail({ at: new Date('2026-01-02T03:04:05Z'), bytes: BigInt(5), gone: undefined, nan: Number.NaN }),
  { at: '2026-01-02T03:04:05.000Z', bytes: '5', nan: null },
)
const cyclic: Record<string, unknown> = { keep: 1 }
cyclic.self = cyclic
check('cycle does not hang', JSON.stringify(cleanDetail(cyclic)).length > 0, true)

// Verbs
check('report resolved', updateVerb('reports', { status: 'RESOLVED' }), 'resolve')
check('report dismissed', updateVerb('reports', { status: 'DISMISSED' }), 'dismiss')
check('report reopened', updateVerb('reports', { status: 'OPEN' }), 'reopen')
check('report other field', updateVerb('reports', { status: 'RESOLVED', note: 'x' }), 'update')
check('other resource', updateVerb('users', { status: 'RESOLVED' }), 'update')

// Summary
check('changes unprefixed', summarizeDetail({ changes: { isAdmin: true, name: null }, updated: 3 }), 'isAdmin: true, name: empty, updated: 3')
check('arrays joined', summarizeDetail({ approved: ['name', 'iso'], rejected: [] }), 'approved: name, iso, rejected: empty')
check('long value cut', summarizeDetail({ bio: 'b'.repeat(100) }).length, 'bio: '.length + 40)
check('null detail', summarizeDetail(null), '')

console.log(`  ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
