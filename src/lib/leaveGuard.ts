/**
 * The decisions of the leave guard (src/components/useLeaveGuard.tsx), kept
 * apart from the browser so they can be tested.
 *
 * The guard covers three ways out of a page with unsaved work: a link inside
 * the site, the browser's Back button, and an unload (reload, closed tab).
 * The first two are decided here.
 */

/**
 * The key the guard's mark sits under in a history entry's state.
 *
 * Two entries carry it. The page's own entry is marked `page`, and the entry
 * the guard pushes on top of it is marked `sentinel`: same address, same
 * page. Back from the sentinel lands on the page's entry, which is the one
 * moment a history traversal can be noticed before anything is lost. Both
 * carry the id of the visit that made them, so the entries of an earlier
 * visit to the same address are not taken for this one's.
 */
export const SENTINEL_KEY = '__leaveGuard'

export type GuardMark = { kind: 'page' | 'sentinel'; visit: string }

export function markOf(state: unknown): GuardMark | null {
  if (!state || typeof state !== 'object') return null
  const mark = (state as Record<string, unknown>)[SENTINEL_KEY] as Partial<GuardMark> | undefined
  if (!mark || typeof mark !== 'object') return null
  if ((mark.kind !== 'page' && mark.kind !== 'sentinel') || typeof mark.visit !== 'string') return null
  return { kind: mark.kind, visit: mark.visit }
}

export function isSentinelState(state: unknown): boolean {
  return markOf(state)?.kind === 'sentinel'
}

/**
 * What kind of entry a traversal arrived on, as the guard sees it: its own
 * sentinel, its own page entry, or anything else (another page, or this
 * address from another visit).
 *
 * A guard that is not standing on a sentinel has no visit to compare with,
 * so a sentinel at its own address is one it can adopt.
 */
export type Arrived = 'sentinel' | 'page' | 'other'

export function arrivedOn(state: unknown, { visit, onSentinel, sameUrl }: {
  visit: string
  onSentinel: boolean
  sameUrl: boolean
}): Arrived {
  const mark = markOf(state)
  if (!mark || !sameUrl) return 'other'
  if (onSentinel && mark.visit !== visit) return 'other'
  return mark.kind
}

/**
 * Where a click on a link would take the page, when that is somewhere the
 * guard has to ask about: another page of this site, in this tab. Null for
 * everything else (a new tab, a download, another site, the same page).
 */
export function linkLeaveTarget(
  click: { defaultPrevented: boolean; button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  anchor: { href: string; target: string; download: boolean } | null,
  here: { origin: string; pathname: string },
): string | null {
  if (click.defaultPrevented || click.button !== 0) return null
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null
  if (!anchor || anchor.target === '_blank' || anchor.download) return null
  let url: URL
  try {
    url = new URL(anchor.href)
  } catch {
    return null
  }
  if (url.origin !== here.origin || url.pathname === here.pathname) return null
  return url.pathname + url.search + url.hash
}

/**
 * What a history traversal means to the guard.
 *
 * - `ask`: Back was pressed on a page with unsaved work. The sentinel is put
 *   back and the dialog opens.
 * - `pass`: Back was pressed with nothing to lose. The traversal only reached
 *   the page's own entry under the sentinel, so the guard goes back once more
 *   and the press behaves as one press.
 * - `return`: a jump of more than one entry (the Back button's menu, two
 *   presses at once, `history.go(n)`) left a page with unsaved work. The
 *   guard walks back to its sentinel and asks from there.
 * - `adopt`: the traversal arrived on a sentinel left by an earlier visit.
 *   Nothing moves; the guard treats it as its own from here.
 * - `release`: the traversal went somewhere else with nothing to lose. The
 *   router handles it and the guard no longer stands on a sentinel.
 * - `ignore`: not the guard's business.
 */
export type PopDecision = 'ask' | 'pass' | 'return' | 'adopt' | 'release' | 'ignore'

export function decidePop({ onSentinel, arrived, dirty }: {
  /** The guard's sentinel was the current entry before this traversal. */
  onSentinel: boolean
  arrived: Arrived
  dirty: boolean
}): PopDecision {
  if (arrived === 'sentinel') return 'adopt'
  if (!onSentinel) return 'ignore'
  if (arrived === 'page') return dirty ? 'ask' : 'pass'
  return dirty ? 'return' : 'release'
}

/**
 * How far back a confirmed "Leave" goes from the sentinel after a single
 * Back: over the page's own entry to the one before it. Zero when there is
 * no such entry (the page was the first in its tab), where the caller goes
 * somewhere of its own.
 */
export function leaveSteps(historyLength: number): number {
  return historyLength > 2 ? -2 : 0
}

/**
 * The walk back to the sentinel after a jump.
 *
 * `offset` is where the walk stands, counted in entries from the one the
 * jump landed on. When the walk reaches the sentinel, the entry the person
 * was heading for is `-offset` from it, which is where Leave then goes.
 *
 * A browser with the Navigation API says how far away the sentinel is, and
 * the walk is one step. Without it the walk goes one entry at a time: forward
 * first, because a jump is nearly always backward, and the other way once if
 * it runs off the end of the history. Bounded either way, so a history it
 * cannot read is given up on, not circled.
 */
export type Walk = { dir: 1 | -1; offset: number; steps: number; flipped: boolean }

export const WALK_START: Walk = { dir: 1, offset: 0, steps: 0, flipped: false }
export const WALK_LIMIT = 50

export type WalkStep = { do: 'home' } | { do: 'go'; delta: number; walk: Walk } | { do: 'giveUp' }

/** The next move after the walk arrived on an entry. */
export function walkStep({ arrived, indexDelta, walk }: {
  arrived: Arrived
  /** Entries from here to the sentinel, when the browser can say. */
  indexDelta: number | null
  walk: Walk
}): WalkStep {
  if (arrived === 'sentinel' || indexDelta === 0) return { do: 'home' }
  if (walk.steps >= WALK_LIMIT) return { do: 'giveUp' }
  const delta = indexDelta ?? walk.dir
  return { do: 'go', delta, walk: { ...walk, offset: walk.offset + delta, steps: walk.steps + 1 } }
}

/**
 * The next move after a step that went nowhere: the walk is at one end of
 * the history. The step is taken back off the count, and the walk turns
 * round once, straight to the far side of where the jump landed.
 */
export function walkEdge(walk: Walk): WalkStep {
  const offset = walk.offset - walk.dir
  if (walk.flipped || walk.steps >= WALK_LIMIT) return { do: 'giveUp' }
  const dir = -walk.dir as 1 | -1
  const delta = dir - offset
  return { do: 'go', delta, walk: { dir, offset: offset + delta, steps: walk.steps + 1, flipped: true } }
}
