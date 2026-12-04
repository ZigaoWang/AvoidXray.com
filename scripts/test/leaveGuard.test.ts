/**
 * The leave guard's decisions: which link clicks it asks about, and what a
 * history traversal means while a page stands on its sentinel entry.
 *
 *   npx tsx scripts/test/leaveGuard.test.ts
 */
import {
  arrivedOn, decidePop, isSentinelState, leaveSteps, linkLeaveTarget, markOf, SENTINEL_KEY, WALK_LIMIT, WALK_START, walkEdge, walkStep,
} from '../../src/lib/leaveGuard'

let pass = 0
let fail = 0

function check(name: string, got: unknown, want: unknown) {
  if (got === want) {
    pass++
  } else {
    fail++
    console.error(`  FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
  }
}

const plain = { defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
const here = { origin: 'https://avoidxray.com', pathname: '/upload' }
const link = (href: string, extra: Partial<{ target: string; download: boolean }> = {}) =>
  ({ href, target: '', download: false, ...extra })

// Link clicks
check('another page asks', linkLeaveTarget(plain, link('https://avoidxray.com/manage?page=2#top'), here), '/manage?page=2#top')
check('no link', linkLeaveTarget(plain, null, here), null)
check('same page', linkLeaveTarget(plain, link('https://avoidxray.com/upload#details'), here), null)
check('another site', linkLeaveTarget(plain, link('https://example.com/manage'), here), null)
check('new tab by target', linkLeaveTarget(plain, link('https://avoidxray.com/guidelines', { target: '_blank' }), here), null)
check('download', linkLeaveTarget(plain, link('https://avoidxray.com/file', { download: true }), here), null)
check('new tab by modifier', linkLeaveTarget({ ...plain, metaKey: true }, link('https://avoidxray.com/manage'), here), null)
check('middle button', linkLeaveTarget({ ...plain, button: 1 }, link('https://avoidxray.com/manage'), here), null)
check('already handled', linkLeaveTarget({ ...plain, defaultPrevented: true }, link('https://avoidxray.com/manage'), here), null)
check('unreadable address', linkLeaveTarget(plain, link('not a url'), here), null)

// Whose entry a traversal arrived on
const page = { [SENTINEL_KEY]: { kind: 'page', visit: 'v1' }, __NA: true }
const sentinel = { [SENTINEL_KEY]: { kind: 'sentinel', visit: 'v1' }, __NA: true }
const on = (state: unknown, onSentinel = true, sameUrl = true, visit = 'v1') => arrivedOn(state, { visit, onSentinel, sameUrl })
check('own page entry', on(page), 'page')
check('own sentinel', on(sentinel), 'sentinel')
check('router state alone', on({ __NA: true }), 'other')
check('no state', on(null), 'other')
check('a mark at another address', on(page, true, false), 'other')
check('this address from another visit', on(page, true, true, 'v2'), 'other')
check('another visit\'s sentinel while standing on ours', on(sentinel, true, true, 'v2'), 'other')
check('a leftover sentinel, with none of our own', on(sentinel, false, true, 'v2'), 'sentinel')
check('old boolean mark is not a mark', markOf({ [SENTINEL_KEY]: true }), null)
check('marked sentinel', isSentinelState(sentinel), true)
check('page entry is not a sentinel', isSentinelState(page), false)

// History traversals
const pop = (onSentinel: boolean, arrived: 'sentinel' | 'page' | 'other', dirty: boolean) =>
  decidePop({ onSentinel, arrived, dirty })

check('Back with unsaved work asks', pop(true, 'page', true), 'ask')
check('Back with nothing to lose passes on', pop(true, 'page', false), 'pass')
check('Forward onto a leftover sentinel is adopted', pop(false, 'sentinel', false), 'adopt')
check('arriving on a sentinel never asks', pop(true, 'sentinel', true), 'adopt')
check('a jump away with unsaved work is undone', pop(true, 'other', true), 'return')
check('a jump away with nothing to lose releases', pop(true, 'other', false), 'release')
check('a traversal elsewhere without a sentinel is ignored', pop(false, 'other', true), 'ignore')
check('own page entry, no sentinel stood on, is ignored', pop(false, 'page', true), 'ignore')

// Leaving for real
check('over the page and its sentinel', leaveSteps(5), -2)
check('three entries is enough', leaveSteps(3), -2)
check('first page in its tab has nowhere to go', leaveSteps(2), 0)

// The walk back after a jump. `same` compares as JSON.
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got), JSON.stringify(want))

// The browser knows the way: go(-3) from the sentinel, one step home.
same('known distance is one step', walkStep({ arrived: 'other', indexDelta: 3, walk: WALK_START }),
  { do: 'go', delta: 3, walk: { dir: 1, offset: 3, steps: 1, flipped: false } })
same('arriving on the sentinel is home', walkStep({ arrived: 'sentinel', indexDelta: null, walk: { dir: 1, offset: 3, steps: 1, flipped: false } }), { do: 'home' })
same('distance zero is home, mark or not', walkStep({ arrived: 'other', indexDelta: 0, walk: WALK_START }), { do: 'home' })
same('a forward jump walks back', walkStep({ arrived: 'other', indexDelta: -2, walk: WALK_START }),
  { do: 'go', delta: -2, walk: { dir: 1, offset: -2, steps: 1, flipped: false } })

// The browser cannot say: one entry at a time, forward first.
let stepped = walkStep({ arrived: 'other', indexDelta: null, walk: WALK_START })
same('first step is forward', stepped, { do: 'go', delta: 1, walk: { dir: 1, offset: 1, steps: 1, flipped: false } })
if (stepped.do === 'go') stepped = walkStep({ arrived: 'page', indexDelta: null, walk: stepped.walk })
same('the page\'s own entry is not home yet', stepped, { do: 'go', delta: 1, walk: { dir: 1, offset: 2, steps: 2, flipped: false } })
if (stepped.do === 'go') same('then the sentinel is', walkStep({ arrived: 'sentinel', indexDelta: null, walk: stepped.walk }), { do: 'home' })

// Off the end of the history: the jump was forward. Turn round once.
// Two steps were tried from the landing and the second went nowhere.
same('turn round past the landing', walkEdge({ dir: 1, offset: 2, steps: 2, flipped: false }),
  { do: 'go', delta: -2, walk: { dir: -1, offset: -1, steps: 3, flipped: true } })
same('the first step went nowhere', walkEdge({ dir: 1, offset: 1, steps: 1, flipped: false }),
  { do: 'go', delta: -1, walk: { dir: -1, offset: -1, steps: 2, flipped: true } })
same('the other end too: give up', walkEdge({ dir: -1, offset: -4, steps: 6, flipped: true }), { do: 'giveUp' })

// Never circles.
same('the limit ends the walk', walkStep({ arrived: 'other', indexDelta: null, walk: { dir: 1, offset: WALK_LIMIT, steps: WALK_LIMIT, flipped: false } }), { do: 'giveUp' })
same('and at an edge', walkEdge({ dir: 1, offset: WALK_LIMIT, steps: WALK_LIMIT, flipped: false }), { do: 'giveUp' })
let w = WALK_START
let moves = 0
for (;;) {
  const next = walkStep({ arrived: 'other', indexDelta: null, walk: w })
  if (next.do !== 'go') break
  w = next.walk
  moves++
}
check('a walk that never finds home stops', moves, WALK_LIMIT)

console.log(`  ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
