'use client'

import { signOut } from 'next-auth/react'
import { focusRing } from '@/components/ui/focus'
import { touchSquare } from '@/components/ui/touch'
import { MenuList, useMenu, type MenuItem } from '@/components/ui/OverflowMenu'
import Avatar from '@/components/ui/Avatar'

type UserMenuProps = {
  username: string
  name?: string | null
  avatar?: string | null
}


/**
 * The account menu in the header.
 *
 * It was a bare avatar button with no accessible name, no indication that it
 * opened anything, no way to close it except a click elsewhere, and no return
 * of focus — so opening it by keyboard left you tabbing into a panel with no
 * way out but Tab, and a screen reader announced it only as "button".
 *
 * The overflow menu on photos and comments already does all of this properly,
 * so this is that menu's list and keyboard handling (`useMenu`, `MenuList`)
 * under a different trigger: the avatar, with whose account it is at the top.
 */
export default function UserMenu({ username, name, avatar }: UserMenuProps) {
  const items: MenuItem[] = [
    { href: `/${username}`, label: 'Profile' },
    { href: '/manage', label: 'Your photos' },
    { href: '/albums', label: 'Your albums' },
    { href: '/settings', label: 'Settings' },
    { label: 'Sign out', quiet: true, startsGroup: true, onSelect: () => signOut({ callbackUrl: '/' }) },
  ]
  const menu = useMenu(items.length)

  return (
    <div className="relative">
      <button
        {...menu.trigger}
        aria-label={`Account menu for ${name || username}`}
        // 44px under a finger, for a touch laptop wide enough to show it.
        className={`flex h-8 w-8 ${touchSquare} items-center justify-center overflow-hidden bg-neutral-800 text-sm font-bold
                    text-white transition-colors hover:bg-neutral-700 ${focusRing}`}
      >
        <Avatar src={avatar} name={name || username} size={32} className="bg-transparent" />
      </button>

      {menu.open && (
        <MenuList
          menu={menu}
          items={items}
          label="Account"
          className="right-0 z-50 mt-2 w-48 shadow-xl"
          header={
            <div className="border-b border-neutral-800 px-4 py-3">
              <p className="truncate text-sm font-medium text-white">{name || username}</p>
              <p className="truncate text-xs text-neutral-500">@{username}</p>
            </div>
          }
        />
      )}
    </div>
  )
}
