'use client'

import Link from 'next/link'
import { useDismiss } from '@/components/ui/useDismiss'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { focusRingInset } from './focus'
import { buttonClass, iconButtonClass } from './Button'

export type MenuItem = {
  label: string
  /** Red, for actions that remove something or act against someone. */
  destructive?: boolean
  /** A way out rather than an action, such as Sign out: dimmer at rest. */
  quiet?: boolean
  disabled?: boolean
  /**
   * Draws a divider above this item. Used to set the everyday actions apart
   * from the ones you cannot undo, so Delete is not one careless pixel below
   * Copy link.
   */
  startsGroup?: boolean
  /**
   * Drawn beside the label when this is the menu's only item and so is shown
   * as a button. Never drawn inside an open menu.
   */
  icon?: React.ReactNode
} & (
  /** Something the menu does. Focus goes back to the trigger first. */
  | { onSelect: () => void; href?: never }
  /** Somewhere the menu goes: a real link, so it can be opened in a new tab. */
  | { href: string; onSelect?: never }
)

/**
 * What every dropdown menu on the site does, apart from what its trigger
 * looks like: the open state, the item the arrow keys are on, closing on an
 * outside press or Escape with focus back on the trigger, and the trigger's
 * own keys and ARIA.
 *
 * The three-dot menu and the account menu each had a copy of this, and the
 * copies had drifted: one moved a roving tabindex and the other queried the
 * DOM, and they closed, layered and shadowed differently.
 *
 * Spread `trigger` onto the button that opens the menu, and render `MenuList`
 * with the returned handle while `open` is true.
 */
export function useMenu(count: number) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Stable, so a listener added with it can be removed with it.
  const close = useCallback(() => setOpen(false), [])

  // Close on an outside click or on Escape, and put focus back where it was.
  useDismiss(open, close, [menuRef, triggerRef], triggerRef)

  function openAt(index: number) {
    setActive(index)
    setOpen(true)
  }

  const trigger = {
    ref: triggerRef,
    type: 'button' as const,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    onClick: () => (open ? setOpen(false) : openAt(0)),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openAt(0)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        openAt(Math.max(0, count - 1))
      }
    },
  }

  return { open, active, setActive, close, trigger, triggerRef, menuRef }
}

type MenuHandle = ReturnType<typeof useMenu>

const ITEM_TONE = {
  normal: 'text-neutral-300 hover:bg-neutral-800 hover:text-white focus:bg-neutral-800 focus:text-white',
  destructive: 'text-brand-light hover:bg-brand/10 focus:bg-brand/10',
  quiet: 'text-neutral-400 hover:bg-neutral-800 hover:text-white focus:bg-neutral-800 focus:text-white',
}

/**
 * The open list of a menu: the panel, its items and their keys. Rendered only
 * while the menu is open. `items` must already have the disabled ones removed,
 * and be the same list whose length went to `useMenu`.
 *
 * Arrow keys, Home and End move a roving tabindex and focus follows, so each
 * item is read out as you reach it. Tab closes the menu rather than walking
 * the page behind it. Rows are 36px under a mouse and 44px under a finger.
 */
export function MenuList({
  menu,
  items,
  label,
  header,
  className,
  fixed = false,
}: {
  menu: MenuHandle
  items: MenuItem[]
  label: string
  /** Set above the items inside the panel, such as whose account this is. */
  header?: React.ReactNode
  /** Where the panel sits against its trigger, its width, layer and shadow. */
  className: string
  /**
   * Placed against the viewport rather than its trigger's box, for a panel
   * drawn through a portal (see OverflowMenu's `floating`). The caller sets
   * its position.
   */
  fixed?: boolean
}) {
  const { active, setActive, close, triggerRef, menuRef } = menu
  const itemRefs = useRef<(HTMLElement | null)[]>([])

  // Focus follows the active item, so arrow keys read out as you move.
  useEffect(() => {
    itemRefs.current[active]?.focus()
  }, [active])

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(i => (i + 1) % items.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(i => (i - 1 + items.length) % items.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActive(items.length - 1)
    } else if (event.key === 'Tab') {
      // Tabbing out of a menu closes it rather than walking the page behind.
      close()
    }
  }

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`${fixed ? 'fixed' : 'absolute'} animate-overlay-rise border border-neutral-800 bg-neutral-900 ${className}`}
    >
      {header}
      <div className="py-1">
        {items.map((item, index) => {
          const shared = {
            ref: (el: HTMLElement | null) => {
              itemRefs.current[index] = el
            },
            role: 'menuitem',
            tabIndex: index === active ? 0 : -1,
            onMouseEnter: () => setActive(index),
            className: `block w-full px-4 py-2 pointer-coarse:py-3 text-left text-sm transition-colors ${focusRingInset} ${
              ITEM_TONE[item.destructive ? 'destructive' : item.quiet ? 'quiet' : 'normal']
            }`,
          }
          return (
            <div key={item.label}>
              {/* Never above the first item, where it would read as a stray
                  line under the trigger. */}
              {item.startsGroup && index > 0 && (
                <div role="separator" className="my-1 border-t border-neutral-800" />
              )}
              {item.href !== undefined ? (
                <Link {...shared} href={item.href} onClick={close}>
                  {item.label}
                </Link>
              ) : (
                <button
                  {...shared}
                  type="button"
                  onClick={() => {
                    close()
                    triggerRef.current?.focus()
                    item.onSelect()
                  }}
                >
                  {item.label}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * The three-dot menu for an item's secondary actions.
 *
 * Report, Block and Delete were bare text links sitting next to the content
 * they acted on: two words competing with a name on a profile, "Report" beside
 * every comment, "Report this photo" in its own bordered row. Rare and
 * destructive actions should be one deliberate click away rather than
 * permanently on screen, which is why every social product puts them here.
 *
 * Replacing a plain button with a menu costs accessibility unless the menu
 * implements what a button gave for free, so this one does: it is reachable
 * and operable from the keyboard, announces its state, moves focus into the
 * list and returns it to the trigger on close.
 */
export default function OverflowMenu({
  items,
  label,
  align = 'right',
  text,
  up = false,
  fullWidth = false,
  floating = false,
}: {
  items: MenuItem[]
  /** Describes what the menu acts on, e.g. "Comment actions". */
  label: string
  align?: 'left' | 'right'
  /** A worded trigger, styled as a small outline button, instead of the dots. */
  text?: string
  /** Opens above the trigger, for a menu in a bar at the bottom of the screen. */
  up?: boolean
  /** A worded trigger that fills its cell, as in the phone's selection bar. */
  fullWidth?: boolean
  /**
   * Draws the open panel at the end of the page, placed against the viewport,
   * for a menu inside a box that clips: a row of a table that scrolls
   * sideways, where an ordinary panel was cut off at the box's edge and the
   * last rows' menus opened into a scrollbar. Opens below the trigger, or above
   * it when there is no room below, and closes when anything scrolls, since it
   * would otherwise drift away from its row.
   */
  floating?: boolean
}) {
  const enabled = items.filter((i) => !i.disabled)
  const menu = useMenu(enabled.length)
  const { open, close, triggerRef, menuRef } = menu

  // Placed before the first paint, so the panel never shows at the corner.
  useLayoutEffect(() => {
    if (!floating || !open) return
    const trigger = triggerRef.current
    const panel = menuRef.current
    if (!trigger || !panel) return
    const gap = 4
    const edge = 8
    const box = trigger.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = panel
    const roomBelow = window.innerHeight - box.bottom - gap
    const above = height > roomBelow && box.top - gap >= height
    const left = align === 'right' ? box.right - width : box.left
    panel.style.top = `${above ? box.top - gap - height : box.bottom + gap}px`
    panel.style.left = `${Math.max(edge, Math.min(left, window.innerWidth - width - edge))}px`
  }, [floating, open, align, triggerRef, menuRef])

  useEffect(() => {
    if (!floating || !open) return
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [floating, open, close])

  if (enabled.length === 0) return null

  // A menu with one item is a button: three dots that open onto a single
  // "Copy link" or "Report" hid the one thing there was to do behind a tap.
  if (enabled.length === 1) {
    const item = enabled[0]
    const look = text
      ? `${buttonClass(item.destructive ? 'destructive' : 'outline', 'sm')} ${fullWidth ? 'w-full' : ''}`
      : `${buttonClass('ghost', 'sm')} ${item.destructive ? 'text-brand-light hover:text-brand' : ''}`
    const content = <>{item.icon}{item.label}</>
    return (
      <div className={fullWidth ? 'flex w-full' : 'inline-flex'}>
        {item.href !== undefined ? (
          <Link href={item.href} className={look}>{content}</Link>
        ) : (
          <button type="button" onClick={item.onSelect} className={look}>{content}</button>
        )}
      </div>
    )
  }

  return (
    <div className={`relative ${fullWidth ? 'flex w-full' : 'inline-flex'}`}>
      <button
        {...menu.trigger}
        aria-label={text ? undefined : label}
        // The dots are the shared icon button: a 44px target with the site's
        // focus ring. This menu is the only route to Delete and Report on a
        // phone, so the target has to be comfortable to hit. Under a mouse it
        // is pulled in by 4px a side, so it takes the 36px of room it always
        // has and nothing around it moves.
        className={text
          ? `${buttonClass('outline', 'sm')} ${fullWidth ? 'w-full' : ''} ${menu.open ? 'border-neutral-600 text-white' : ''}`
          : `${iconButtonClass} pointer-fine:-m-1 aria-expanded:text-white`}
      >
        {text ?? (
          // Three dots, drawn rather than typed: the character renders at
          // different weights across platforms and cannot be sized reliably.
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
            <circle cx="8" cy="3" r="1.4" />
            <circle cx="8" cy="8" r="1.4" />
            <circle cx="8" cy="13" r="1.4" />
          </svg>
        )}
      </button>

      {menu.open && floating && createPortal(
        <MenuList
          menu={menu}
          items={enabled}
          label={label}
          fixed
          className="left-0 top-0 z-40 min-w-[11rem] shadow-lg shadow-black/50"
        />,
        document.body,
      )}

      {menu.open && !floating && (
        <MenuList
          menu={menu}
          items={enabled}
          label={label}
          className={`${up ? 'bottom-full mb-1' : 'top-full mt-1'} z-40 min-w-[11rem] shadow-lg shadow-black/50 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        />
      )}
    </div>
  )
}
