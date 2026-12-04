'use client'

import { useSession } from 'next-auth/react'
import { buttonClass } from './Button'
import Avatar from './Avatar'
import { touchLink, touchSquare } from './touch'
import { SearchGlyph } from '@/components/SearchButton'
import { BellGlyph } from '@/components/NotificationBell'
import { MenuGlyph } from '@/components/MobileMenu'
import type { HeaderUser } from '@/components/HeaderBar'

/**
 * The right-hand end of the header's loading placeholder: the same controls
 * the real header draws there, as shapes that do nothing.
 *
 * The placeholder used to end at the nav links, so every arrival moved them:
 * the links sat against the right edge while loading, then slid left when the
 * Upload button, the bell and the avatar appeared, and on a phone the search
 * and menu buttons blinked in.
 *
 * Which controls there are depends on who is signed in, and the session is
 * already in the browser by the time a link is followed, so this reads it and
 * draws that set. On a first load it is not known yet: a phone gets the two
 * buttons every visitor has, and a wide screen gets nothing, as before.
 *
 * Keep this in step with HeaderBar. The glyphs are HeaderBar's own; the
 * "Upload" and "Join" labels and the touch sizes are copies of its.
 */
const iconShape = 'grid h-11 w-11 place-items-center text-neutral-500'

export default function HeaderShellControls({ variant }: { variant: 'wide' | 'phone' }) {
  const { data: session, status } = useSession()
  const user = session?.user as HeaderUser | undefined
  const signedIn = status === 'authenticated' && Boolean(user?.username)

  if (variant === 'phone') {
    return (
      <div className="flex items-center gap-1 md:hidden" aria-hidden>
        <span className={iconShape}><SearchGlyph /></span>
        {signedIn && <span className={iconShape}><BellGlyph /></span>}
        <span className={`-mr-2 ${iconShape}`}><MenuGlyph /></span>
      </div>
    )
  }

  if (status === 'loading') return null

  return signedIn ? (
    <>
      <span className={buttonClass('primary', 'sm')}>
        <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
        </svg>
        Upload
      </span>
      <span className={`${iconShape} pointer-fine:-m-1.5`}><BellGlyph /></span>
      <span className={`flex h-8 w-8 ${touchSquare} items-center justify-center overflow-hidden bg-neutral-800`}>
        <Avatar src={user?.avatar} name={user?.name || user?.username || ''} size={32} className="bg-transparent" />
      </span>
    </>
  ) : (
    <>
      <span className={`py-2 text-xs font-medium uppercase tracking-wide text-neutral-400 ${touchLink}`}>Sign in</span>
      <span className={buttonClass('primary', 'sm')}>Join</span>
    </>
  )
}
