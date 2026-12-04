'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'

/** Removes records left behind by deleted accounts. */
export default function OrphanCleanupButton() {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const handleCleanup = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'cleanup' }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not clean up'), 'error')
        return
      }
      const { cleaned } = await res.json()
      const total = cleaned.notifications + cleaned.moderationSubmissions
      // One line rather than the four-line list the alert used: the detail is
      // on screen after the refresh anyway.
      toast(total === 0 ? 'Nothing to remove' : `Removed ${plural(total, 'leftover record')}`, 'success')
      router.refresh()
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setLoading(false)
      setConfirming(false)
    }
  }

  return (
    <>
      {/* A card-shaped button inside a section that already carries the same
          title and a fuller description, in an orange nothing else uses. */}
      <Button variant="destructive" size="sm" onClick={() => setConfirming(true)} disabled={loading}>
        {loading ? 'Removing…' : 'Remove leftover records'}
      </Button>

      <ConfirmDialog
        open={confirming}
        title="Remove leftover records?"
        confirmLabel="Remove leftover records"
        busyLabel="Removing…"
        onConfirm={handleCleanup}
        onClose={() => setConfirming(false)}
      >
        Notifications and image submissions left behind by deleted accounts. Photos and the
        catalog are not affected.
      </ConfirmDialog>
    </>
  )
}
