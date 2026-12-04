'use client'

import { useState, useEffect, useCallback } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import ModerationDetailModal, { type Submission } from './ModerationDetailModal'
import { useToast } from '@/components/ui/Toast'
import Button from '@/components/ui/Button'
import EmptyState, { PhotoIcon } from '@/components/ui/EmptyState'
import SectionError from '@/components/ui/SectionError'
import SectionHeader from '@/components/ui/SectionHeader'
import { Bar } from '@/components/ui/Skeleton'
import { apiErrorMessage } from '@/lib/apiError'
import { formatDate } from '@/lib/formatDate'
import { plural } from '@/lib/plural'

/** One submission as the queue route sends it, for a camera or a film stock alike. */
type Item = {
  submissionId: string
  id: string
  name: string
  brand: string | null
  iso?: number | null
  imageUrl: string | null
  description: string | null
  imageUploadedAt: string | null
  originalImage: string | null
  originalData: Record<string, unknown>
  proposedData: Record<string, unknown>
  uploader: {
    id: string
    username: string
    name: string | null
    avatar: string | null
  } | null
}

type ModerationData = {
  cameras: Item[]
  filmStocks: Item[]
  total: number
  /** Every pending submission, of which the route sends the newest hundred. */
  waiting: number
}

/** How many things a submission would change: the image, and each field that differs. */
function changesIn(item: Item): number {
  let count = item.imageUrl && item.imageUrl !== item.originalImage ? 1 : 0
  for (const key of Object.keys(item.proposedData || {})) {
    const before = (item.originalData || {})[key]
    const after = item.proposedData[key]
    if (before !== after && after !== undefined && after !== null && after !== '') count++
  }
  return count
}

function toSubmission(item: Item, resourceType: Submission['resourceType']): Submission {
  return {
    submissionId: item.submissionId,
    id: item.id,
    name: item.name,
    brand: item.brand,
    resourceType,
    // imageUrl from the route is the proposed image.
    proposedImage: item.imageUrl,
    originalImage: item.originalImage,
    originalData: item.originalData || {},
    proposedData: item.proposedData || {},
    submittedBy: item.uploader?.id ?? '',
    submitterName: item.uploader?.username ?? 'Unknown',
    submittedAt: item.imageUploadedAt || new Date().toISOString(),
  }
}

/** One waiting submission. Cameras and film stocks were two copies of this. */
function QueueRow({ item, onReview }: { item: Item; onReview: () => void }) {
  const changes = changesIn(item)
  const facts = [item.brand, item.iso ? `ISO ${item.iso}` : null].filter(Boolean).join(' · ')
  return (
    <div className="flex flex-wrap items-center gap-4 border border-neutral-800 bg-neutral-900 p-4 sm:flex-nowrap">
      <div className="relative h-20 w-20 flex-shrink-0 bg-neutral-800">
        {item.imageUrl ? (
          <Image src={item.imageUrl} alt={item.name} fill className="object-contain" unoptimized sizes="80px" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-neutral-700">
            <PhotoIcon size={8} />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="font-bold text-white">{item.name}</h3>
        {facts && <p className="text-sm text-neutral-500">{facts}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-500">
          <span>{plural(changes, 'change')}</span>
          {item.uploader && (
            <Link href={`/${item.uploader.username}`} className="hover:text-white">
              @{item.uploader.username}
            </Link>
          )}
          <span>{item.imageUploadedAt ? formatDate(item.imageUploadedAt) : 'Unknown date'}</span>
        </p>
      </div>

      <Button variant="secondary" size="sm" className="whitespace-nowrap" onClick={onReview}>
        Review
      </Button>
    </div>
  )
}

export default function ModerationQueue() {
  const [data, setData] = useState<ModerationData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useToast()
  // The submission being decided, and which way. The modal shows the busy
  // label on the button that was pressed; with the id alone it lit both.
  const [processing, setProcessing] = useState<{ id: string; action: 'approve' | 'reject' } | null>(null)
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null)

  const fetchPendingItems = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/moderation')
      if (!res.ok) {
        // The route names what went wrong, such as an expired session or a
        // rate limit, and none of that survived being shown as a status code.
        setError(await apiErrorMessage(res, 'Could not load the queue'))
        return
      }
      setData(await res.json())
      setError(null)
    } catch {
      setError('Could not reach the server')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPendingItems()
  }, [fetchPendingItems])

  /** Resolves true when the decision landed, so the modal knows to stay open otherwise. */
  const handleModeration = async (
    submissionId: string,
    type: 'camera' | 'filmstock',
    action: 'approve' | 'reject',
    editedData?: Record<string, unknown>
  ): Promise<boolean> => {
    setProcessing({ id: submissionId, action })
    try {
      const res = await fetch(`/api/admin/moderation/${type}/${submissionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, editedData }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not save that decision'), 'error')
        return false
      }
      const result = await res.json()
      toast(result.message ?? (action === 'approve' ? 'Approved' : 'Rejected'), 'success')
      setSelectedSubmission(null)
      await fetchPendingItems()
      return true
    } catch {
      toast('Could not reach the server', 'error')
      return false
    } finally {
      setProcessing(null)
    }
  }

  /**
   * The queue's own shape while it loads: a section heading over the rows
   * that replace it. Only one section is drawn even though the queue has two,
   * because how many are coming is not known until the response lands.
   */
  if (loading) {
    return (
      <div aria-busy="true">
        <span className="sr-only" role="status">
          Loading
        </span>
        {/* h-7 is the line height of the section heading. */}
        <Bar className="mb-4 h-7 w-44" />
        <div className="space-y-3">
          {[0, 1, 2].map(i => (
            // The border and the padding are the row's, but its neutral-900
            // fill is left off: a placeholder bar is that same color, so a
            // filled row swallows every bar in it.
            <div key={i} className="flex items-center gap-4 border border-neutral-800 p-4">
              <Bar className="h-20 w-20 flex-shrink-0" delay={i * 160} />
              <div className="min-w-0 flex-1">
                <Bar className="h-6 w-56 max-w-full" delay={i * 160} />
                <Bar className="mt-1 h-5 w-24" delay={i * 160 + 80} />
                <Bar className="mt-2 h-5 w-64 max-w-full" delay={i * 160 + 160} />
              </div>
              <Bar className="h-8 w-20 flex-shrink-0" delay={i * 160} />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <SectionError
        className="border border-neutral-800 py-12"
        message={error}
        onRetry={() => {
          setLoading(true)
          fetchPendingItems()
        }}
      />
    )
  }

  if (!data || data.total === 0) {
    return <EmptyState size="compact" message="No catalog images waiting" />
  }

  const sections = [
    { title: 'Cameras', items: data.cameras, type: 'camera' as const },
    { title: 'Films', items: data.filmStocks, type: 'filmstock' as const },
  ].filter(section => section.items.length > 0)

  return (
    <>
      {data.waiting > data.total && (
        <p className="mb-6 text-sm text-neutral-400">
          Showing the newest {data.total} of {data.waiting.toLocaleString('en-US')}. The rest appear as these are decided.
        </p>
      )}
      <div className="space-y-8">
        {sections.map(section => (
          <section key={section.type}>
            <SectionHeader title={`${section.title} (${section.items.length})`} className="mb-4" />
            <div className="space-y-3">
              {section.items.map(item => (
                <QueueRow
                  key={item.submissionId}
                  item={item}
                  onReview={() => setSelectedSubmission(toSubmission(item, section.type))}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {selectedSubmission && (
        <ModerationDetailModal
          submission={selectedSubmission}
          onClose={() => setSelectedSubmission(null)}
          onApprove={editedData => handleModeration(
            selectedSubmission.submissionId,
            selectedSubmission.resourceType,
            'approve',
            editedData
          )}
          onReject={() => handleModeration(
            selectedSubmission.submissionId,
            selectedSubmission.resourceType,
            'reject'
          )}
          processing={processing?.id === selectedSubmission.submissionId ? processing.action : null}
        />
      )}
    </>
  )
}
