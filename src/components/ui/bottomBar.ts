'use client'

import { useEffect, useRef } from 'react'

/**
 * A bar fixed to the bottom of the screen says how tall it is, so whatever
 * else sits down there can stand clear of it.
 *
 * The bar's height is published as `--bottom-bar-h` on the root element while
 * the bar is mounted and visible, and removed when it goes. Toasts read it to
 * rise above the bar, and the room left under a grid reads it so the last row
 * can scroll out from under a bar that wrapped onto a third line.
 *
 * Measured rather than typed: the selection bar is one row on a desktop and
 * up to three on a phone, and a bar hidden by a breakpoint measures zero.
 * Should two bars ever be up at once, the taller one wins.
 */
const heights = new Map<HTMLElement, number>()

function publish() {
  const tallest = Math.max(0, ...heights.values())
  const root = document.documentElement
  if (tallest > 0) root.style.setProperty('--bottom-bar-h', `${tallest}px`)
  else root.style.removeProperty('--bottom-bar-h')
}

/** Put the returned ref on the fixed bar itself. */
export function useBottomBar<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const bar = ref.current
    if (!bar) return
    const measure = () => {
      heights.set(bar, bar.offsetHeight)
      publish()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => {
      observer.disconnect()
      heights.delete(bar)
      publish()
    }
  }, [])

  return ref
}
