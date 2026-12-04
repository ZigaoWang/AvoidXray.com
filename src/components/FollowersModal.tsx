'use client'

import { useState } from 'react'
import Modal from './ui/Modal'
import PeopleList from './PeopleList'
import { focusRing } from './ui/focus'
import { touchLink } from './ui/touch'
import { profileCountClass, profileCountWordClass } from './ui/Stat'

interface Props {
  username: string
  type: 'followers' | 'following'
  count: number
}

export default function FollowersModal({ username, type, count }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        // Underlined at rest, so it reads as something to press beside the
        // plain counts next to it, on a screen with no hover too.
        className={`group text-left ${touchLink} ${focusRing} ${profileCountClass}`}
      >
        <span className="text-white font-bold">{count.toLocaleString('en-US')}</span>
        <span className={`${profileCountWordClass} underline decoration-neutral-700 underline-offset-4 transition-colors group-hover:text-white group-hover:decoration-white`}>
          {type === 'followers' ? (count === 1 ? 'follower' : 'followers') : 'following'}
        </span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={type === 'followers' ? 'Followers' : 'Following'}>
        <div className="max-h-96 overflow-y-auto">
          {/* Mounted only while open, so every opening asks again. */}
          {open && (
            <PeopleList
              url={`/api/${type}/${encodeURIComponent(username)}`}
              emptyMessage={type === 'followers' ? 'No followers yet' : 'Not following anyone yet'}
              onNavigate={() => setOpen(false)}
              followable
            />
          )}
        </div>
      </Modal>
    </>
  )
}
