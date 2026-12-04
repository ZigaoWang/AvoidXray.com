'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { apiErrorMessage } from '@/lib/apiError'
import { plural } from '@/lib/plural'
import { useToast } from '@/components/ui/Toast'
import { textLinkClass } from '@/components/ui/TextLink'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import SectionError from '@/components/ui/SectionError'
import FieldLabel from '@/components/ui/FieldLabel'
import { FieldError, FieldInput } from '@/components/ui/Field'
import { eyebrowClass } from '@/components/ui/PageHeader'
import { Bar } from '@/components/ui/Skeleton'

/**
 * Working through proposed changes.
 *
 * Built for a batch rather than a single item, because that is the shape the
 * work actually arrives in: a generated pass produces dozens of proposals at
 * once, most of them correct, and reviewing them one screen at a time is the
 * thing that decides whether the pass is usable at all.
 *
 * Every field starts undecided rather than accepted, so the footer never claims
 * a decision the reviewer has not made. Accept all is the one-click path for a
 * proposal that has been read and is right: it accepts every field not refused
 * and applies, where clicking through twenty-odd fields one at a time was busy
 * work rather than review.
 *
 * Refusing asks for a reason, because "no" without one is not something the
 * next person can act on, and it is what a later re-proposal gets judged
 * against.
 */

interface Field {
  field: string
  label: string
  current: string
  proposed: string
  /** One entry per claim, so a paragraph resting on a weaker page is visible. */
  citations: Array<{ claim: string; url?: string; editorial?: boolean }>
  /** Carries house voice, so the question is taste rather than sourcing. */
  editorial: boolean
  uncited: boolean
}

interface Revision {
  id: string
  entityType: string
  entityId: string | null
  entityName: string
  source: string
  submittedBy: string | null
  submittedAt: string
  stale: boolean
  fields: Field[]
  priorRejections: Array<{ field: string; reason: string; at: string | null }>
}

/**
 * Where the record a revision targets can be seen.
 *
 * Labs have no public page yet, so theirs opens the admin table searched to
 * that one row. The id always matches there exactly.
 */
function entityHref(entityType: string, entityId: string): string {
  if (entityType === 'LAB') return `/admin/labs?q=${encodeURIComponent(entityId)}`
  return `/${entityType === 'FILM_STOCK' ? 'films' : 'cameras'}/${entityId}`
}

/** The domain a citation points at, for the reviewer to weigh at a glance. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'source'
  }
}

/** How a proposal's origin reads. The wording matters more than the code. */
const SOURCE_LABEL: Record<string, string> = {
  USER: 'Suggested by a contributor',
  ADMIN: 'Admin edit',
  LLM: 'Proposed automatically',
  RESEARCH: 'From research',
  DATASHEET: 'From a datasheet',
  IMPORT: 'Imported',
}

export default function RevisionQueue() {
  const { toast } = useToast()
  const [revisions, setRevisions] = useState<Revision[]>([])
  const [waiting, setWaiting] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // Proposals whose Apply was pressed with a refusal still missing its reason,
  // so the box that needs one says so.
  const [attempted, setAttempted] = useState<Set<string>>(new Set())

  /**
   * Decisions, keyed by revision then field. A field absent from the map is
   * undecided, which is the state everything starts in.
   */
  const [decisions, setDecisions] = useState<
    Record<string, Record<string, { verdict: 'accept' | 'refuse'; reason: string }>>
  >({})

  // A failed load is kept as a failure. It used to toast and then render
  // "Nothing waiting", so a server error looked like an empty queue.
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/revisions')
      if (!res.ok) {
        setError(await apiErrorMessage(res, 'Could not load the queue'))
        return
      }
      const data = await res.json()
      setRevisions(data.revisions ?? [])
      setWaiting(data.waiting ?? 0)
      setError(null)
    } catch {
      setError('Could not reach the server')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const decide = (revisionId: string, field: string, verdict: 'accept' | 'refuse') => {
    setDecisions(prev => {
      const forRevision = { ...(prev[revisionId] ?? {}) }
      // Clicking the current verdict again returns the field to undecided,
      // so a misclick does not have to be corrected by choosing the opposite.
      if (forRevision[field]?.verdict === verdict) delete forRevision[field]
      else forRevision[field] = { verdict, reason: forRevision[field]?.reason ?? '' }
      return { ...prev, [revisionId]: forRevision }
    })
  }

  const setReason = (revisionId: string, field: string, reason: string) => {
    setDecisions(prev => ({
      ...prev,
      [revisionId]: {
        ...(prev[revisionId] ?? {}),
        [field]: { verdict: 'refuse', reason },
      },
    }))
  }

  const submit = async (revision: Revision, acceptRest = false) => {
    const made = { ...(decisions[revision.id] ?? {}) }
    if (acceptRest) {
      for (const f of revision.fields) {
        if (!made[f.field]) made[f.field] = { verdict: 'accept', reason: '' }
      }
    }

    const undecided = revision.fields.filter(f => !made[f.field])
    if (undecided.length > 0) {
      toast(`Decide on ${undecided.map(f => f.label.toLowerCase()).join(', ')} first`, 'error')
      return
    }

    const reject: Record<string, string> = {}
    for (const [field, d] of Object.entries(made)) {
      if (d.verdict === 'refuse') reject[field] = d.reason
    }

    if (Object.values(reject).some(reason => !reason.trim())) {
      setAttempted(prev => new Set(prev).add(revision.id))
      return
    }

    const approve = Object.entries(made)
      .filter(([, d]) => d.verdict === 'accept')
      .map(([field]) => field)

    setBusy(revision.id)
    try {
      const res = await fetch(`/api/admin/revisions/${revision.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve, reject }),
      })
      if (!res.ok) {
        toast(await apiErrorMessage(res, 'Could not save that decision'), 'error')
        return
      }
      const result = await res.json()
      const applied = result.applied?.length ?? 0
      const refusedCount = result.rejected?.length ?? 0
      const orphaned = result.orphanedCitations?.length ?? 0

      toast(
        applied === 0
          ? refusedCount ? `${plural(refusedCount, 'field')} refused` : 'Nothing applied'
          : `${plural(applied, 'field')} applied` + (refusedCount ? `, ${refusedCount} refused` : ''),
        'success'
      )

      // Losing a manufacturer citation because a sentence was reworded is
      // worth saying out loud. The alternative is leaving it attached to text
      // it never stood behind, which is the failure this whole thing guards.
      if (orphaned > 0) {
        toast(`${plural(orphaned, 'citation')} dropped: the words they supported are gone`, 'info')
      }
      setRevisions(prev => prev.filter(r => r.id !== revision.id))
      setWaiting(w => Math.max(0, w - 1))
    } catch {
      toast('Could not reach the server', 'error')
    } finally {
      setBusy(null)
    }
  }

  if (loading && revisions.length === 0) {
    return (
      <div aria-busy="true" className="space-y-4">
        <span className="sr-only" role="status">Loading</span>
        {[0, 1].map(i => (
          <div key={i} className="border border-neutral-800">
            <div className="border-b border-neutral-800 px-4 py-3">
              <Bar className="h-5 w-48" delay={i * 160} />
              <Bar className="mt-1 h-4 w-32" delay={i * 160 + 80} />
            </div>
            {[0, 1, 2].map(j => (
              <div key={j} className="px-4 py-3">
                <Bar className="h-4 w-24" delay={(i + j) * 120} />
                <Bar className="mt-2 h-5 w-full" delay={(i + j) * 120 + 80} />
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  }

  if (error) {
    return <SectionError className="border border-neutral-800 py-12" message={error} onRetry={load} />
  }

  if (revisions.length === 0) {
    return <EmptyState size="compact" message="No proposed changes waiting" />
  }

  return (
    <div className="space-y-4">
      {waiting > revisions.length && (
        <p className="text-sm text-neutral-400">
          Showing the oldest {revisions.length} of {waiting.toLocaleString('en-US')}. The rest appear as these are decided.
        </p>
      )}
      {revisions.map(revision => {
        const made = decisions[revision.id] ?? {}
        const acceptCount = Object.values(made).filter(d => d.verdict === 'accept').length
        const decidedCount = Object.keys(made).length
        const allDecided = decidedCount === revision.fields.length

        return (
          <article key={revision.id} className="border border-neutral-800 bg-neutral-900">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  {revision.entityId ? (
                    <Link
                      href={entityHref(revision.entityType, revision.entityId)}
                      target="_blank"
                      className={textLinkClass}
                    >
                      {revision.entityName}
                    </Link>
                  ) : revision.entityName}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {SOURCE_LABEL[revision.source] ?? revision.source}
                  {revision.submittedBy && ` · @${revision.submittedBy}`}
                </p>
              </div>
              {revision.stale && (
                <p className="text-xs text-brand-light">
                  This record changed after the proposal was drafted. Check before accepting.
                </p>
              )}
            </header>

            {revision.priorRejections.length > 0 && (
              <div className="border-b border-neutral-800 px-4 py-2">
                <p className="text-xs text-neutral-500">
                  Refused here before:{' '}
                  {revision.priorRejections.slice(0, 3).map((p, i) => (
                    <span key={i} className="text-neutral-400">
                      {i > 0 && '; '}
                      {p.field} ({p.reason})
                    </span>
                  ))}
                </p>
              </div>
            )}

            <div className="divide-y divide-neutral-900">
              {revision.fields.map(f => {
                const verdict = made[f.field]?.verdict
                const isRefused = verdict === 'refuse'
                return (
                  <div key={f.field} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={eyebrowClass}>{f.label}</span>
                      <span className="-my-2 flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-pressed={verdict === 'accept'}
                          onClick={() => decide(revision.id, f.field, 'accept')}
                          className={`px-2! ${verdict === 'accept' ? 'text-success-light!' : ''}`}
                        >
                          {verdict === 'accept' ? 'Accepted' : 'Accept'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-pressed={isRefused}
                          onClick={() => decide(revision.id, f.field, 'refuse')}
                          className={`px-2! ${isRefused ? 'text-brand-light!' : ''}`}
                        >
                          {isRefused ? 'Refused' : 'Refuse'}
                        </Button>
                      </span>
                    </div>

                    <div className={`mt-1 grid gap-1 sm:grid-cols-2 ${isRefused ? 'opacity-40' : ''}`}>
                      <p className="text-sm text-neutral-500 line-through decoration-neutral-700">
                        {f.current || 'Not set'}
                      </p>
                      <p className="text-sm text-neutral-200">{f.proposed || 'Cleared'}</p>
                    </div>

                    {/* One line per claim. The domain rather than the word
                        "source", because seeing that a paragraph rests on a wiki
                        while the one above it rests on a manufacturer is most of
                        what tells a reviewer how hard to look. */}
                    <ul className="mt-1 space-y-0.5">
                      {f.citations.map((c, i) => (
                        <li key={i} className="text-xs text-neutral-500">
                          {c.claim && <span className="text-neutral-500">{c.claim}… </span>}
                          {c.editorial ? (
                            <span className="text-neutral-500">house voice, no source needed</span>
                          ) : (
                            <>
                              <a
                                href={c.url}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="text-neutral-500 underline decoration-neutral-700 underline-offset-2 hover:text-neutral-300"
                              >
                                {hostOf(c.url ?? '')}
                              </a>
                            </>
                          )}
                        </li>
                      ))}
                      {f.citations.length === 0 && f.uncited && (
                        <li className="text-xs text-brand-light">no source given</li>
                      )}
                    </ul>

                    {f.editorial && revision.source === 'USER' && (
                      <p className="mt-1 text-xs text-neutral-500">
                        This passage is written in the site&apos;s voice. The question is
                        whether it is true to the film, not what a source says.
                      </p>
                    )}

                    {isRefused && (() => {
                      const id = `reason-${revision.id}-${f.field}`
                      const missing = attempted.has(revision.id) && !(made[f.field]?.reason ?? '').trim()
                      return (
                        <div className="mt-3">
                          <FieldLabel htmlFor={id} required>Why it is refused</FieldLabel>
                          <FieldInput
                            id={id}
                            value={made[f.field]?.reason ?? ''}
                            onChange={e => setReason(revision.id, f.field, e.target.value)}
                            maxLength={300}
                            aria-invalid={missing || undefined}
                            aria-describedby={missing ? `${id}-error` : undefined}
                            placeholder={f.editorial ? 'Reads as opinion; better as a community note' : 'The datasheet says ISO 400'}
                          />
                          {missing && <FieldError id={`${id}-error`}>Say why, so the next person can act on it.</FieldError>}
                        </div>
                      )
                    })()}
                  </div>
                )
              })}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 px-4 py-3">
              <p className="text-xs text-neutral-500">
                {allDecided
                  ? `${acceptCount} of ${revision.fields.length} accepted`
                  : `${revision.fields.length - decidedCount} still to decide`}
              </p>
              {allDecided ? (
                <Button size="sm" onClick={() => submit(revision)} disabled={busy === revision.id}>
                  {busy === revision.id ? 'Saving…' : 'Apply decision'}
                </Button>
              ) : (
                <Button size="sm" onClick={() => submit(revision, true)} disabled={busy === revision.id}>
                  {busy === revision.id ? 'Saving…' : decidedCount === 0 ? 'Accept all' : 'Accept the rest and apply'}
                </Button>
              )}
            </footer>
          </article>
        )
      })}
    </div>
  )
}
