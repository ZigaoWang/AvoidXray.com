'use client'

import { useRouter } from 'next/navigation'
import { toolbarFieldClass } from '@/components/ui/Field'

/**
 * Narrows the activity log to one admin. The choice lives in the URL, as the
 * page does, so a filtered view can be shared and reloaded.
 */
export default function AdminFilter({
  admins,
  active,
}: {
  admins: { id: string; username: string }[]
  active: string
}) {
  const router = useRouter()
  return (
    <select
      value={active}
      onChange={e => router.push(e.target.value ? `/admin/activity?admin=${encodeURIComponent(e.target.value)}` : '/admin/activity')}
      aria-label="Filter by admin"
      className={`${toolbarFieldClass()} min-w-[200px] flex-1`}
    >
      <option value="">All admins</option>
      {admins.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}
    </select>
  )
}
