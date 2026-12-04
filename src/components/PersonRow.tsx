import Link from 'next/link'
import Avatar from './ui/Avatar'
import { focusRingInset } from './ui/focus'

/**
 * One person in a list: their picture, name and handle, a fact such as how
 * many photos they have, and a control beside them such as Follow.
 *
 * Search results, the photographers suggested on an empty Following feed and
 * the follower and liked-by lists each drew their own, at three avatar sizes
 * with three hover styles. `framed` draws the row as a card for a grid of
 * them; unframed, it is a row in a list such as a dialog's.
 */
export default function PersonRow({
  user,
  detail,
  action,
  framed = false,
  onNavigate,
}: {
  user: { username: string; name: string | null; avatar: string | null }
  /** A fact after the handle: "12 photos". */
  detail?: string
  /** A control beside the person, outside the link. */
  action?: React.ReactNode
  framed?: boolean
  /** Called when the link is followed, so a dialog around the list can close. */
  onNavigate?: () => void
}) {
  const name = user.name || user.username
  return (
    <div
      className={`group/person flex items-center gap-3 transition-colors ${
        framed
          ? 'border border-neutral-800 bg-neutral-900 pr-3 hover:border-neutral-600'
          : 'pr-4 hover:bg-neutral-800 focus-within:bg-neutral-800'
      }`}
    >
      <Link
        href={`/${user.username}`}
        onClick={onNavigate}
        className={`flex min-w-0 flex-1 items-center gap-3 ${framed ? 'p-3' : 'px-4 py-3'} ${focusRingInset}`}
      >
        <Avatar src={user.avatar} name={name} size={40} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{name}</span>
          <span className="block truncate text-xs text-neutral-500">
            @{user.username}
            {detail && <> <span aria-hidden>·</span> {detail}</>}
          </span>
        </span>
      </Link>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
