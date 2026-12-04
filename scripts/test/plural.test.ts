/**
 * plural() prints a count with the right form of its noun.
 *
 *   npx tsx scripts/test/plural.test.ts
 */
import { plural } from '../../src/lib/plural'

let pass = 0
let fail = 0

function check(name: string, got: string, want: string) {
  if (got === want) {
    pass++
  } else {
    fail++
    console.error(`  FAIL ${name}: got "${got}", want "${want}"`)
  }
}

check('one', plural(1, 'photo'), '1 photo')
check('zero', plural(0, 'photo'), '0 photos')
check('two', plural(2, 'photo'), '2 photos')
check('grouped', plural(1204, 'photo'), '1,204 photos')
check('custom plural', plural(2, 'entry', 'entries'), '2 entries')
check('custom plural, one', plural(1, 'entry', 'entries'), '1 entry')

console.log(`  ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
