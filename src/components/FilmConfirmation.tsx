import type { RefObject } from 'react'
import Link from 'next/link'
import { checkboxClass, FieldError } from '@/components/ui/Field'

/**
 * The promise asked before photos go public: shot on film, not nude or
 * sexual, and the uploader's to post. Ticked each time, never remembered: the
 * point is that reading it is unavoidable, between the last choice and the
 * button that publishes.
 *
 * `error` is why publishing did not go ahead, said under the box it is about.
 * The button used to sit disabled until this was ticked, with nothing to say
 * what it was waiting for.
 */
export default function FilmConfirmation({ checked, onChange, error, inputRef, single = false }: {
  /** One photo is being published, so the sentence is about it and not "these". */
  single?: boolean
  checked: boolean
  onChange: (checked: boolean) => void
  error?: string | null
  /** So the page can put focus on the box when it is what is missing. */
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  return (
    <div>
      <label className={`group flex cursor-pointer items-start gap-3 border bg-neutral-900 p-4 ${error ? 'border-brand' : 'border-neutral-800'}`}>
        <input
          ref={inputRef}
          type="checkbox"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'film-confirmation-error' : undefined}
          className={`mt-0.5 ${checkboxClass}`}
        />
        <span className="text-sm">
          <span className="block font-semibold text-white transition-colors group-hover:text-brand">{single ? 'This was shot on film' : 'These were shot on film'}</span>
          <span className="mt-0.5 block text-xs text-neutral-500">
            {/* The nudity rule is stated here rather than only on the guidelines
                page: this is the last screen before a photo goes up, and it is
                the one rule with no warning step. */}
            Not a phone, not a filter, nothing nude or sexual, and {single ? 'it’s' : 'they’re'} mine to post.{' '}
            {/* A new tab, so reading the guidelines does not leave the roll. */}
            <Link href="/guidelines" target="_blank" onClick={e => e.stopPropagation()} className="underline underline-offset-2 hover:text-neutral-300">
              Guidelines
            </Link>
          </span>
        </span>
      </label>
      {error && <FieldError id="film-confirmation-error">{error}</FieldError>}
    </div>
  )
}
