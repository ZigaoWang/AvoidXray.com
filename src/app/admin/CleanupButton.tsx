'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'

/**
 * Deletes unfinished uploads older than an hour and their stored files, which
 * the hourly cleanup would do anyway.
 *
 * Used the browser's confirm and alert, which is the one part of the site an
 * administrator sees most and the last place a destructive action should be
 * relying on an OS box that cannot say what it is about to remove.
 */
export default function CleanupButton() {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const handleCleanup = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/upload/cleanup', { method: 'DELETE' })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not clean up'), 'error')
        return
      }
      const data = await res.json()
      toast(
        data.deleted === 0 ? 'Nothing to delete' : `Deleted ${plural(data.deleted, 'unfinished upload')}`,
        'success'
      )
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
      {/* Was a filled yellow-600 chip, a color used nowhere else and read as
          a warning label rather than a control. */}
      <Button variant="destructive" size="sm" onClick={() => setConfirming(true)} disabled={loading}>
        {loading ? 'Deleting…' : 'Delete unfinished uploads'}
      </Button>

      <ConfirmDialog
        open={confirming}
        title="Delete unfinished uploads?"
        confirmLabel="Delete unfinished uploads"
        busyLabel="Deleting…"
        onConfirm={handleCleanup}
        onClose={() => setConfirming(false)}
      >
        Every upload left unfinished for over an hour is deleted, with its files in storage. This
        cannot be undone.
      </ConfirmDialog>
    </>
  )
}
