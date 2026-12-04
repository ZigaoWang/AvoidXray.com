/**
 * The leave guard's decisions: which link clicks it asks about, and what a
 * history traversal means while a page stands on its sentinel entry.
 *
 *   npx tsx scripts/test/leaveGuard.test.ts
 */
import {
  arrivedOn, decideNavigate, decidePop, isSentinelState, leaveSteps, linkLeaveTarget, markOf, SENTINEL_KEY,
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
check('a jump away with unsaved work, already made, is a loss', pop(true, 'other', true), 'lose')
check('a jump away with nothing to lose releases', pop(true, 'other', false), 'release')
check('a traversal elsewhere without a sentinel is ignored', pop(false, 'other', true), 'ignore')
check('own page entry, no sentinel stood on, is ignored', pop(false, 'page', true), 'ignore')

// Leaving for real
check('over the page and its sentinel', leaveSteps(5), -2)
check('three entries is enough', leaveSteps(3), -2)
check('first page in its tab has nowhere to go', leaveSteps(2), 0)

// Navigations announced before they happen (the Navigation API)
const nav = (over: Partial<Parameters<typeof decideNavigate>[0]> = {}) =>
  decideNavigate({ type: 'traverse', sameDocument: true, cancelable: true, toOwnPage: false, dirty: true, left: false, ...over })
check('a jump with unsaved work is canceled', nav(), 'cancel')
check('one the browser will not cancel is a loss', nav({ cancelable: false }), 'lose')
check('nothing unsaved', nav({ dirty: false }), 'ignore')
check('Leave already confirmed', nav({ left: true }), 'ignore')
check('Back onto the page\'s own entry is left to popstate', nav({ toOwnPage: true }), 'ignore')
check('even when it cannot be canceled', nav({ toOwnPage: true, cancelable: false }), 'ignore')
check('a push is the router\'s or a save\'s', nav({ type: 'push' }), 'ignore')
check('a replace', nav({ type: 'replace' }), 'ignore')
check('a reload has the browser\'s prompt', nav({ type: 'reload' }), 'ignore')
check('another document unloads the page', nav({ sameDocument: false }), 'ignore')
check('another document, not cancelable', nav({ sameDocument: false, cancelable: false }), 'ignore')

console.log(`  ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
