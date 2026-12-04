'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import {
  SENTINEL_KEY, WALK_START, arrivedOn, decidePop, leaveSteps, linkLeaveTarget, markOf, walkEdge, walkStep,
  type GuardMark, type Walk, type WalkStep,
} from '@/lib/leaveGuard'

type Leaving = { by: 'link'; href: string } | { by: 'back' }

/**
 * How long the dialog stays busy after Leave while the next page loads. Past
 * it the navigation did not happen, and the guard stands again.
 */
const LEAVING_HOLD_MS = 8000

/** One mounted guard, as the shared history listener sees it. */
type Guard = { dirty: () => boolean; ask: () => void }

/**
 * The guards on the page and the one sentinel they share. A page can hold
 * several (each answer box in the admin feedback list is one), and a sentinel
 * each would make Back from the top one land on the next: a press that does
 * nothing.
 */
const guards = new Set<Guard>()
/** The current history entry is the sentinel. */
let onSentinel = false
/** The page's address, which the sentinel shares. */
let guardedHref = ''
/** This visit's id, written into the marks of its two entries. */
let visit = ''
/** The sentinel's place in the history, where the browser can say. */
let homeIndex: number | null = null
/** Leave was confirmed: nothing asks again while the next page loads. */
let left = false
/** The walk back to the sentinel after a jump, while it is under way. */
let walk: Walk | null = null
let edgeTimer: ReturnType<typeof setTimeout> | null = null
/**
 * Where Back was headed when the dialog opened, in entries from the
 * sentinel. Null after a single Back, where it is the entry under the page.
 */
let heading: number | null = null

/** How long a step of the walk may take before it counts as having gone nowhere. */
const EDGE_WAIT_MS = 1000

/** The current entry's place in the history, from the Navigation API where there is one. */
function historyIndex(): number | null {
  const index = (window as { navigation?: { currentEntry?: { index?: number } | null } }).navigation?.currentEntry?.index
  return typeof index === 'number' && index >= 0 ? index : null
}

/**
 * Entries from here to the sentinel, or null where the browser cannot say.
 * An answer of "here" anywhere but the guarded address is an index that has
 * not caught up with the traversal, and is not believed.
 */
function toHome(): number | null {
  const index = historyIndex()
  if (index === null || homeIndex === null) return null
  const delta = homeIndex - index
  return delta === 0 && window.location.href !== guardedHref ? null : delta
}

function mark(kind: GuardMark['kind']) {
  return { [SENTINEL_KEY]: { kind, visit } satisfies GuardMark }
}

/**
 * Puts the sentinel entry on top of the page's own, and marks both.
 *
 * No address is given, so the router is not told about a navigation: its
 * patched pushState only copies its own state into the entry, which keeps the
 * entry one it can restore after a Back from some later page.
 *
 * The page's own entry is set not to restore its scroll position. Back from
 * the sentinel lands on it, and the browser would otherwise jump the page to
 * wherever it was scrolled when the first change was made.
 */
function pushSentinel() {
  try { window.history.scrollRestoration = 'manual' } catch { /* not supported */ }
  window.history.replaceState({ ...(window.history.state as object | null), ...mark('page') }, '')
  window.history.pushState(mark('sentinel'), '')
  try { window.history.scrollRestoration = 'auto' } catch { /* not supported */ }
  onSentinel = true
  homeIndex = historyIndex()
}

function firstDirty(): Guard | undefined {
  return [...guards].find(guard => guard.dirty())
}

/** One move of the walk: go, and notice if the history did not move. */
function take(step: WalkStep) {
  if (edgeTimer) clearTimeout(edgeTimer)
  edgeTimer = null
  if (step.do === 'home') {
    arriveHome()
  } else if (step.do === 'giveUp') {
    giveUp()
  } else {
    walk = step.walk
    edgeTimer = setTimeout(atEdge, EDGE_WAIT_MS)
    window.history.go(step.delta)
  }
}

/** A step fired no popstate: the walk stands where it stood. */
function atEdge() {
  edgeTimer = null
  if (!walk) return
  // On the guarded address at the end of the history is the sentinel, with
  // its mark rewritten by the router (a refresh does that).
  if (window.location.href === guardedHref) {
    walk = { ...walk, offset: walk.offset - walk.dir }
    arriveHome()
    return
  }
  take(walkEdge(walk))
}

/** Back on the sentinel. The dialog opens, knowing where Back was headed. */
function arriveHome() {
  const went = walk
  walk = null
  onSentinel = true
  homeIndex = historyIndex()
  if (!markOf(window.history.state)) {
    window.history.replaceState({ ...(window.history.state as object | null), ...mark('sentinel') }, '')
  }
  if (!went) return
  const asker = firstDirty()
  if (asker) {
    heading = -went.offset
    asker.ask()
  } else {
    // Saved while the walk was under way: nothing to ask, so on to where
    // the jump was going.
    onSentinel = false
    window.history.go(-went.offset)
  }
}

/**
 * The way back could not be found. The page is let go to where the jump
 * landed, as it went before there was a guard for jumps: the router is told
 * by a traversal it is allowed to hear, or by a reload when the walk never
 * left that entry.
 */
function giveUp() {
  const went = walk
  walk = null
  onSentinel = false
  left = true
  if (went && went.offset !== 0) window.history.go(-went.offset)
  else window.location.reload()
}

function onPopState(event: PopStateEvent) {
  if (left) return
  const sameUrl = window.location.href === guardedHref
  const arrived = arrivedOn(event.state, { visit, onSentinel: onSentinel || walk !== null, sameUrl })

  // A walk is under way: every arrival is one of its steps, and none of
  // them is the router's business.
  if (walk) {
    event.stopImmediatePropagation()
    take(walkStep({ arrived, indexDelta: toHome(), walk }))
    return
  }

  const decision = decidePop({ onSentinel, arrived, dirty: firstDirty() !== undefined })
  if (decision === 'ignore') return
  if (decision === 'release') {
    onSentinel = false
    return
  }
  // The traversal is answered here. The router is not told: either it
  // stayed between this page's two entries, where there is nothing to
  // restore, or it left a page with unsaved work and is about to be undone.
  event.stopImmediatePropagation()
  if (decision === 'adopt') {
    onSentinel = true
    visit = markOf(event.state)?.visit ?? visit
    homeIndex = historyIndex()
  } else if (decision === 'ask') {
    pushSentinel()
    heading = null
    firstDirty()?.ask()
  } else if (decision === 'return') {
    onSentinel = false
    take(walkStep({ arrived, indexDelta: toHome(), walk: WALK_START }))
  } else {
    onSentinel = false
    window.history.back()
  }
}

function register(guard: Guard) {
  if (guards.size === 0) {
    guardedHref = window.location.href
    // Back from the page a save went to lands on the sentinel of that visit,
    // which this visit then carries on.
    const found = markOf(window.history.state)
    onSentinel = found?.kind === 'sentinel'
    visit = onSentinel && found ? found.visit : Math.random().toString(36).slice(2)
    homeIndex = onSentinel ? historyIndex() : null
    left = false
    walk = null
    heading = null
    // Capture, so this runs ahead of the router's own listener on the window.
    window.addEventListener('popstate', onPopState, true)
  }
  guards.add(guard)
  return () => {
    guards.delete(guard)
    if (guards.size === 0) {
      window.removeEventListener('popstate', onPopState, true)
      if (edgeTimer) clearTimeout(edgeTimer)
      edgeTimer = null
    }
  }
}

/**
 * Asks before a page with unsaved work is left.
 *
 * Three ways out need three guards.
 *
 * - A reload or a closed tab unloads the page, and only the browser's own
 *   prompt can stop that.
 * - A link inside the site navigates without unloading, so it is caught on
 *   the document in the capture phase, ahead of the link's own handler, and
 *   asked about in a dialog.
 * - The browser's Back button cannot be stopped at all: by the time the page
 *   hears of it the history has moved. So while there is something to lose
 *   the page stands on a sentinel entry, a second history entry with its own
 *   address. Back from there arrives on the page's first entry, nothing on
 *   screen changes, and the guard puts the sentinel back and asks. Leave then
 *   goes back for real, over both entries.
 * - A jump of several entries (the Back button's menu, `history.go(n)`)
 *   lands past both. The router is kept from hearing of it, so the page stays
 *   on screen, the guard walks the history back to its sentinel and asks
 *   from there, and Leave goes to the entry the jump landed on.
 *
 * The sentinel stays once pushed. Taking it away when the form is saved would
 * mean a history traversal racing the save's own navigation. Instead a Back
 * that lands under it with nothing to lose is passed on with a second Back,
 * and a sentinel met again later (Back from the page a save went to) is
 * adopted on mount, so either way Back is one press.
 *
 * A save that navigates with `router.push` is neither a link click nor a
 * traversal, so it passes. Render the returned dialog anywhere in the page.
 *
 * `onLeave` runs once when Leave is confirmed, before the navigation: the
 * upload page deletes its unpublished photos there.
 */
export function useLeaveGuard(
  dirty: boolean,
  message = 'Your changes have not been saved.',
  options: { title?: string; onLeave?: () => void } = {},
) {
  const router = useRouter()
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const dirtyRef = useRef(dirty)
  const onLeaveRef = useRef(options.onLeave)

  // Refreshed on every render, and declared before the effects that read them.
  useEffect(() => {
    dirtyRef.current = dirty
    onLeaveRef.current = options.onLeave
  })

  // History traversals, for as long as the page is mounted: a sentinel has
  // to be answered for after the form is clean again.
  useEffect(() => register({
    dirty: () => dirtyRef.current,
    ask: () => setLeaving({ by: 'back' }),
  }), [])

  useEffect(() => {
    if (!dirty) return
    if (!onSentinel && !left && !walk) {
      guardedHref = window.location.href
      pushSentinel()
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!left) event.preventDefault()
    }
    const onClick = (event: MouseEvent) => {
      if (left) return
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      const target = linkLeaveTarget(
        event,
        anchor && { href: anchor.href, target: anchor.target, download: anchor.hasAttribute('download') },
        window.location,
      )
      if (target === null) return
      event.preventDefault()
      event.stopPropagation()
      setLeaving({ by: 'link', href: target })
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])

  const leave = async () => {
    if (!leaving) return
    left = true
    onLeaveRef.current?.()
    if (leaving.by === 'link') {
      router.push(leaving.href)
    } else {
      // From the sentinel to where Back was headed: the entry a jump landed
      // on, which the walk back counted, or after a single Back the one
      // under the page's own. A page that was the first in its tab has
      // nowhere to go back to, so it goes home.
      onSentinel = false
      const steps = heading ?? leaveSteps(window.history.length)
      heading = null
      if (steps) window.history.go(steps)
      else router.push('/')
    }
    // Busy until the next page replaces this one. Still here after that, the
    // navigation did not happen and the guard stands again.
    const from = window.location.href
    await new Promise(resolve => setTimeout(resolve, LEAVING_HOLD_MS))
    if (window.location.href !== from) return
    left = false
    setLeaving(null)
  }

  return (
    <ConfirmDialog
      open={leaving !== null}
      title={options.title ?? 'Leave without saving?'}
      confirmLabel="Leave"
      busyLabel="Leaving…"
      onConfirm={leave}
      onClose={() => setLeaving(null)}
    >
      {message}
    </ConfirmDialog>
  )
}
