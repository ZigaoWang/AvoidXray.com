'use client'

import dynamic from 'next/dynamic'
import { Suspense, useState } from 'react'
import type { ExportPhoto } from '@/components/ExportDialog'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { MAX_BATCH } from '@/lib/exportBatch'

// Rendered inside its own Suspense boundary so loading it never suspends the page around it.
const ExportDialog = dynamic(() => import('@/components/ExportDialog'))

/**
 * Frame & watermark for a selection in Your photos.
 *
 * Opened by the caller, because the selection bar offers it as a button on a
 * wide screen and as a menu item on a phone, and both lead here.
 *
 * Asked first when a selection is larger than one export takes: one press
 * takes sixty, Select all reaches thousands, and an export cannot include a
 * photo it cannot describe, because the proportions, camera and film come
 * from the pages the browser has fetched. Finding out from the zip is the
 * bad outcome.
 */
export default function ExportSelection({ open, onClose, photos, selectedCount, onExportedBatch }: {
  open: boolean
  onClose: () => void
  /** The selected photos this page can describe, in the order shown. */
  photos: ExportPhoto[]
  selectedCount: number
  /** Called with the ids just exported when more were selected than one export takes. */
  onExportedBatch: (ids: string[]) => void
}) {
  const { toast } = useToast()
  /** True once the "start with the first sixty" question has been answered yes. */
  const [agreed, setAgreed] = useState(false)
  const exporting = photos.slice(0, MAX_BATCH)
  const short = selectedCount - exporting.length
  const close = () => { setAgreed(false); onClose() }

  if (!open || exporting.length === 0) return null

  if (short > 0 && !agreed) {
    return (
      <ConfirmDialog
        open
        title={`Start with the first ${exporting.length}?`}
        confirmLabel={`Frame & watermark ${exporting.length}`}
        onConfirm={() => setAgreed(true)}
        onClose={close}
      >
        {selectedCount.toLocaleString('en-US')} photos are selected, and Frame & watermark takes {MAX_BATCH} at a time.
        The other {short.toLocaleString('en-US')} stay selected, so the next time takes the next {Math.min(MAX_BATCH, short)}.
      </ConfirmDialog>
    )
  }

  return (
    <Suspense fallback={null}>
      <ExportDialog
        photos={exporting}
        onClose={close}
        // Taken out of the selection once they are in an archive, so the next
        // press carries on with the next sixty. Only when there were more than
        // one export takes: somebody who exported exactly what they picked may
        // want to file the same set next.
        onExported={short > 0 ? ids => {
          onExportedBatch(ids)
          toast(`Saved ${ids.length}. ${(selectedCount - ids.length).toLocaleString('en-US')} still selected.`, 'success')
        } : undefined}
      />
    </Suspense>
  )
}
