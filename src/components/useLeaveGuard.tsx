'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import {
  SENTINEL_KEY, arrivedOn, decideNavigate, decidePop, leaveSteps, linkLeaveTarget, markOf, type GuardMark,
} from '@/lib/leaveGuard'

type Leaving = { by: 'link'; href: string } | { by: 'back' }

/**
 * How long the dialog stays busy after Leave while the next page loads. Past
 * it the navigation did not happen, and the guard stands again.
 */
const LEAVING_HOLD_MS = 8000

/** One mounted guard, as the shared history listeners see it. */
type Guard = {
  dirty: () => boolean
  /** Open the dialog. */
  ask: () => void
  /** The page is being taken down with this guard's work unsaved. */
  lost: () => void
  /** Unmounted, and kept for one more turn of the event loop (see `register`). */
  gone: boolean
}

/** As much of the Navigation API as the guard uses. */
type NavigateEvent = Event & {
  navigationType: string
  destination: { key: string; sameDocument: boolean; url: string }
}
type NavigationApi = EventTarget & {
  currentEntry: { index: number; key: string } | null
  entries: () => { key: string }[]
  traverseTo: (key: string) => { committed: Promise<unknown>; finished: Promise<unknown> }
}
function navigationApi(): NavigationApi | null {
  const api = (window as { navigation?: Partial<NavigationApi> }).navigation
  return api && typeof api.traverseTo === 'function' && typeof api.addEventListener === 'function'
    ? (api as NavigationApi)
    : null
}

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
/** Leave was confirmed, or the page is going regardless: nothing asks again. */
let left = false
/**
 * The entry a stopped traversal was headed for, which Leave then goes to.
 * Null after a single Back, where Leave goes to the entry under the page.
 */
let headingKey: string | null = null
/**
 * The key of the page's own entry, where the browser gives entries keys.
 * By key and not by position: after two Backs in one tick the second is
 * announced once the first has moved the current entry, and "one under the
 * current entry" is then the page the person is leaving for.
 */
let ownPageKey: string | null = null

/** The entry under the current one, for a sentinel met already in place. */
function keyUnderCurrent(): string | null {
  const api = navigationApi()
  const index = api?.currentEntry?.index
  return api && typeof index === 'number' && index > 0 ? api.entries()[index - 1]?.key ?? null : null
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
  ownPageKey = navigationApi()?.currentEntry?.key ?? null
  window.history.replaceState({ ...(window.history.state as object | null), ...mark('page') }, '')
  window.history.pushState(mark('sentinel'), '')
  try { window.history.scrollRestoration = 'auto' } catch { /* not supported */ }
  onSentinel = true
}

/** Guards with unsaved work. `mounted` leaves out the ones just unmounted. */
function dirtyGuards({ mounted = false } = {}): Guard[] {
  return [...guards].filter(guard => guard.dirty() && !(mounted && guard.gone))
}

/**
 * A traversal the guard could not stop is taking the page down. Each guard
 * with unsaved work is told once, and nothing asks after that.
 *
 * Not when the traversal stays on this page's path (an older visit to the
 * same address): the router then keeps the page as it is, work and all.
 */
function lose(destination: string) {
  onSentinel = false
  if (new URL(destination, window.location.href).pathname === new URL(guardedHref).pathname) return
  left = true
  for (const guard of dirtyGuards()) guard.lost()
}

/**
 * Traversals before they happen, where the browser announces them.
 *
 * Measured in Chrome 158 on a plain page (history.go(-2), history.back(),
 * two back() in one tick, and the Back button as an automated browser
 * presses it): every same-document traversal arrived here cancelable, a
 * canceled one left the history where it was, and `traverseTo` its key
 * afterwards went there. Canceling a push made `pushState` do nothing
 * without throwing, which is why pushes are never canceled here.
 */
function onNavigate(event: Event) {
  const navigate = event as NavigateEvent
  const dirty = dirtyGuards({ mounted: true })
  const decision = decideNavigate({
    type: navigate.navigationType,
    sameDocument: navigate.destination.sameDocument,
    cancelable: navigate.cancelable,
    toOwnPage: ownPageKey !== null && navigate.destination.key === ownPageKey,
    dirty: dirty.length > 0,
    left,
  })
  if (decision === 'ignore') return
  if (decision === 'lose') {
    lose(navigate.destination.url)
    return
  }
  navigate.preventDefault()
  headingKey = navigate.destination.key
  dirty[0].ask()
}

/**
 * Traversals after they happened: the sentinel's side of the guard.
 *
 * Listeners on the window run in the order they were added (measured in
 * Chrome 158, capture or not), so the router's has already run by the time
 * this one does, and React commits what a popstate changes at once. For Back
 * from the sentinel that costs nothing: the router restores the address and
 * the page it already shows. For a jump to another page it means the guarded
 * page has unmounted before this is called, which is why an unmounted guard
 * is kept for one more turn: its work can still be reported lost.
 */
function onPopState(event: PopStateEvent) {
  if (left) return
  const sameUrl = window.location.href === guardedHref
  const arrived = arrivedOn(event.state, { visit, onSentinel, sameUrl })
  const decision = decidePop({ onSentinel, arrived, dirty: dirtyGuards().length > 0 })
  if (decision === 'ignore') return
  if (decision === 'release') {
    onSentinel = false
    return
  }
  if (decision === 'lose') {
    lose(window.location.href)
    return
  }
  // The traversal stayed on this page, between its two entries, and is
  // answered here; nothing later on the window needs to hear of it.
  event.stopImmediatePropagation()
  if (decision === 'adopt') {
    onSentinel = true
    visit = markOf(event.state)?.visit ?? visit
    ownPageKey = keyUnderCurrent()
  } else if (decision === 'ask') {
    const asker = dirtyGuards({ mounted: true })[0]
    if (!asker) return
    pushSentinel()
    headingKey = null
    asker.ask()
  } else {
    onSentinel = false
    window.history.back()
  }
}

function register(guard: Guard) {
  if (![...guards].some(other => !other.gone)) {
    guardedHref = window.location.href
    // Back from the page a save went to lands on the sentinel of that visit,
    // which this visit then carries on.
    const found = markOf(window.history.state)
    onSentinel = found?.kind === 'sentinel'
    visit = onSentinel && found ? found.visit : Math.random().toString(36).slice(2)
    left = false
    headingKey = null
    ownPageKey = onSentinel ? keyUnderCurrent() : null
    // Adding the same listener twice adds it once.
    window.addEventListener('popstate', onPopState, true)
    navigationApi()?.addEventListener('navigate', onNavigate)
  }
  guards.add(guard)
  return () => {
    // Forgotten a turn later, not now. The traversal that unmounts the page
    // is still being delivered when this runs (see onPopState), and the
    // guard's unsaved work has to be there for it to report.
    guard.gone = true
    setTimeout(() => {
      guards.delete(guard)
      if (guards.size > 0) return
      window.removeEventListener('popstate', onPopState, true)
      navigationApi()?.removeEventListener('navigate', onNavigate)
    }, 0)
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
 * - The browser's Back button cannot be stopped from a popstate: by the time
 *   the page hears of it the history has moved. So while there is something to lose
 *   the page stands on a sentinel entry, a second history entry with its own
 *   address. Back from there arrives on the page's first entry, nothing on
 *   screen changes, and the guard puts the sentinel back and asks. Leave then
 *   goes back for real, over both entries.
 * - A jump of several entries (the Back button's menu, two presses at
 *   once, `history.go(n)`) lands past both, and the router has taken the
 *   page down by the time anything hears of it. Where the browser has the
 *   Navigation API it announces the traversal first, as a `navigate` event,
 *   and lets it be canceled: the guard cancels it, opens the same dialog,
 *   and Leave goes to the entry the jump was for.
 *
 * What is not guarded, plainly:
 *
 * - In a browser without the Navigation API, a jump of more than one entry
 *   leaves without asking. Only a single Back is caught there.
 * - A traversal the browser announces but will not let be canceled also
 *   leaves. Browsers may refuse a second cancel of the Back button without a
 *   new tap or key press on the page, to keep pages from trapping people.
 *   That is why the sentinel is kept where the Navigation API exists too: a
 *   single Back that cannot be canceled still only reaches the page's own
 *   entry, and is asked about there.
 *
 * In both of those the work is gone. `onLeave` is still run, when the guard
 * sees the traversal at all, so the upload page deletes its drafts; what it
 * does not see is left to the hourly sweep.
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
 * `onLeave` runs when the work is given up: when Leave is confirmed, before
 * the navigation, and when a traversal that could not be stopped is taking
 * the page down. The upload page deletes its unpublished photos there.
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
    lost: () => onLeaveRef.current?.(),
    gone: false,
  }), [])

  useEffect(() => {
    if (!dirty) return
    if (!onSentinel && !left) {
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
      // To where Back was headed. A traversal that was stopped named its
      // destination, and that entry is gone to directly. After a single
      // Back from the sentinel it is the entry under the page's own; a page
      // that was the first in its tab has nowhere to go back to, so it goes
      // home.
      onSentinel = false
      const key = headingKey
      const api = navigationApi()
      headingKey = null
      if (key && api) {
        // Both promises reject if something else navigates first.
        const going = api.traverseTo(key)
        going.committed.catch(() => {})
        going.finished.catch(() => {})
      } else {
        const steps = leaveSteps(window.history.length)
        if (steps) window.history.go(steps)
        else router.push('/')
      }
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
