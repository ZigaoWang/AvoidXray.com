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
 * What a history traversal that has already happened (a popstate) means to
 * the guard.
 *
 * - `ask`: Back was pressed on a page with unsaved work. The sentinel is put
 *   back and the dialog opens.
 * - `pass`: Back was pressed with nothing to lose. The traversal only reached
 *   the page's own entry under the sentinel, so the guard goes back once more
 *   and the press behaves as one press.
 * - `adopt`: the traversal arrived on a sentinel left by an earlier visit.
 *   Nothing moves; the guard treats it as its own from here.
 * - `lose`: the traversal left a page with unsaved work for some other
 *   entry, and nothing stopped it (see `decideNavigate` for where it can be
 *   stopped). The router is taking the page down. The guard cannot bring the
 *   work back; it tells the page, so the upload page can delete its drafts.
 * - `release`: the same with nothing to lose. The router handles it and the
 *   guard no longer stands on a sentinel.
 * - `ignore`: not the guard's business.
 */
export type PopDecision = 'ask' | 'pass' | 'adopt' | 'lose' | 'release' | 'ignore'

export function decidePop({ onSentinel, arrived, dirty }: {
  /** The guard's sentinel was the current entry before this traversal. */
  onSentinel: boolean
  arrived: Arrived
  dirty: boolean
}): PopDecision {
  if (arrived === 'sentinel') return 'adopt'
  if (!onSentinel) return 'ignore'
  if (arrived === 'page') return dirty ? 'ask' : 'pass'
  return dirty ? 'lose' : 'release'
}

/**
 * What a navigation that is about to happen means to the guard, where the
 * browser has the Navigation API and announces it (a `navigate` event).
 *
 * - `cancel`: a traversal is leaving a page with unsaved work, and the
 *   browser lets it be stopped. It is, the destination is remembered, and
 *   the dialog opens; Leave then goes to that destination.
 * - `lose`: the same, but the browser will not let it be stopped. The page
 *   is told, as for `lose` above.
 * - `ignore`: everything else, each for its own reason:
 *   - nothing unsaved, or Leave was already confirmed;
 *   - a push or a replace: these are the router's own navigations (a save
 *     that moves on, a redirect) and the guard's own sentinel. A link click
 *     is asked about before it becomes one, and canceling a push here would
 *     silently swallow `router.push` after a save;
 *   - a reload, or a traversal to another document: the page unloads, which
 *     the browser's own prompt covers and no `navigate` listener can stop;
 *   - Back from the sentinel onto the page's own entry: nothing is left yet,
 *     and the popstate that follows asks (`decidePop`).
 */
export type NavigateDecision = 'cancel' | 'lose' | 'ignore'

export function decideNavigate({ type, sameDocument, cancelable, toOwnPage, dirty, left }: {
  /** The event's navigationType. */
  type: string
  /** The destination is in this document. */
  sameDocument: boolean
  cancelable: boolean
  /** The destination is the page's own entry, directly under the sentinel. */
  toOwnPage: boolean
  dirty: boolean
  /** Leave was confirmed, or the work was already given up. */
  left: boolean
}): NavigateDecision {
  if (left || !dirty) return 'ignore'
  if (type !== 'traverse' || !sameDocument || toOwnPage) return 'ignore'
  return cancelable ? 'cancel' : 'lose'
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
