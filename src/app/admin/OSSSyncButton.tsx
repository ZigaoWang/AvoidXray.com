'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Stat from '@/components/ui/Stat'
import Alert from '@/components/ui/Alert'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'

interface Survey {
  ossTotal: number
  dbTotal: number
  orphaned: number
  skipped: number
  tooRecent: number
  orphanedKeys: string[]
  /** Names this exact set of orphans; the delete is refused if storage has moved since. */
  fingerprint: string
}

/**
 * Checks object storage for files no record points at, then deletes exactly
 * those. The delete carries the check's fingerprint, so it removes the files
 * the check listed or refuses and asks for a new check.
 */
export default function OSSSyncButton() {
  const { toast } = useToast()
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState<Survey | null>(null)
  const [confirming, setConfirming] = useState(false)

  const checkOrphans = async () => {
    setChecking(true)
    try {
      const res = await fetch('/api/admin/oss-sync')
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not check storage'), 'error')
        return
      }
      setStatus(await res.json())
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setChecking(false)
    }
  }

  const cleanOrphans = async () => {
    if (!status) return
    try {
      const res = await fetch('/api/admin/oss-sync', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fingerprint: status.fingerprint }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not delete those files'), 'error')
        // Storage moved since the check: what was shown is no longer the list.
        if (res.status === 409) setStatus(null)
        setConfirming(false)
        return
      }
      const data = await res.json()
      if (data.failed > 0) {
        toast(`Deleted ${data.deleted} of ${plural(data.orphaned, 'file')}. ${data.failed} could not be deleted; see the server log.`, 'error')
      } else {
        toast(`Deleted ${plural(data.deleted, 'orphaned file')}`, 'success')
      }
      setStatus(null)
      setConfirming(false)
    } catch {
      toast('Could not reach the server', 'error')
      setConfirming(false)
    }
  }

  const more = status ? status.orphaned - status.orphanedKeys.length : 0

  return (
    <div>
      <Button variant="outline" size="sm" onClick={checkOrphans} disabled={checking}>
        {checking ? 'Checking…' : status ? 'Check again' : 'Check storage'}
      </Button>

      {status && (
        <div className="mt-4 space-y-3 border-t border-neutral-800 pt-4">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Files" value={status.ossTotal} />
            <Stat label="Referenced" value={status.dbTotal} />
            <Stat label="Orphaned" value={status.orphaned} />
          </div>

          {(status.tooRecent > 0 || status.skipped > 0) && (
            <p className="text-xs text-neutral-400">
              {[
                status.tooRecent > 0 && `${plural(status.tooRecent, 'file')} under an hour old left for the next check`,
                status.skipped > 0 && `${plural(status.skipped, 'file')} outside the known folders left alone`,
              ].filter(Boolean).join('. ')}.
            </p>
          )}

          {status.orphaned > 0 ? (
            <Button size="sm" variant="destructive" fullWidth onClick={() => setConfirming(true)}>
              {`Delete ${plural(status.orphaned, 'orphaned file')}`}
            </Button>
          ) : (
            <Alert tone="success">No orphaned files.</Alert>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title={`Delete ${plural(status?.orphaned ?? 0, 'orphaned file')}?`}
        confirmLabel={`Delete ${plural(status?.orphaned ?? 0, 'file')}`}
        busyLabel="Deleting…"
        onConfirm={cleanOrphans}
        onClose={() => setConfirming(false)}
      >
        <p className="mb-3">No record points at these. This cannot be undone.</p>
        <ul className="max-h-48 overflow-y-auto border border-neutral-800 bg-neutral-950 p-2 font-mono text-xs text-neutral-400">
          {status?.orphanedKeys.map(key => <li key={key} className="truncate">{key}</li>)}
          {more > 0 && <li className="text-neutral-500">and {plural(more, 'more file')}</li>}
        </ul>
      </ConfirmDialog>
    </div>
  )
}
