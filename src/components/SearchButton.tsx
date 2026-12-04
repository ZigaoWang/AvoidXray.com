'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { focusRing } from '@/components/ui/focus'
import { iconButtonClass } from '@/components/ui/Button'
import { useDialogBehavior } from '@/components/ui/dialog'

/** The magnifying glass, also drawn inert by the header's loading placeholder. */
export function SearchGlyph({ className = '' }: { className?: string }) {
  return (
    <svg className={`h-5 w-5 ${className}`.trim()} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
  )
}

/**
 * The header's search: a bar that opens over the header with the keyboard up.
 *
 * It was a link to /search, and a phone does not raise the keyboard for a
 * field that gains focus after a page loads; iOS only does it for focus given
 * in the same tap. So the field is always in the page, out of sight, and the
 * tap focuses it before showing it. Submitting goes to /search, the one search
 * page the rest of the site uses.
 *
 * Open, it is a dialog like any other overlay: Tab stays between the field and
 * Cancel, the page behind does not scroll, and Escape or Cancel puts focus
 * back on the button that opened it.
 */
export default function SearchButton({ variant }: { variant: 'icon' | 'text' }) {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const input = useRef<HTMLInputElement>(null)

  // Closed by a navigation, including the one a search makes.
  const [openedAt, setOpenedAt] = useState(pathname)
  if (open && pathname !== openedAt) {
    setOpen(false)
    setOpenedAt(pathname)
  }

  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useDialogBehavior({ open, onClose: () => setOpen(false), initialFocus: input })

  // The shared behavior hands focus back to whatever had it when the dialog
  // opened, and here that is the field itself, focused inside the tap before
  // anything was shown. So focus is sent on to the button afterwards. Declared
  // after the hook above so that its cleanup runs second.
  useEffect(() => {
    if (!open) return
    const opener = trigger.current
    return () => opener?.focus()
  }, [open])

  function show() {
    // Focus first, inside the tap, which is what lets a phone raise its keyboard.
    input.current?.focus()
    setOpenedAt(pathname)
    setOpen(true)
  }

  return (
    <>
      {variant === 'icon' ? (
        <button
          ref={trigger}
          type="button"
          onClick={show}
          aria-label="Search"
          aria-haspopup="dialog"
          aria-expanded={open}
          className={iconButtonClass}
        >
          <SearchGlyph />
        </button>
      ) : (
        <button
          ref={trigger}
          type="button"
          onClick={show}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`text-xs uppercase tracking-wide font-medium transition-colors ${
            pathname === '/search' ? 'text-white' : 'text-neutral-400 hover:text-white'
          } ${focusRing}`}
        >
          Search
        </button>
      )}

      {/* Always in the page, for the reason above; a dialog only while open,
          in its role too: closed and still called a dialog, it made every
          "is a dialog open" check on the site answer yes.
          pt for the status bar, as the header it covers has: without it the
          field sat under the clock on a notched phone. */}
      <div
        ref={panel}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? 'Search' : undefined}
        aria-hidden={!open}
        className={`fixed inset-x-0 top-0 z-[60] border-b border-neutral-800 bg-page pt-[env(safe-area-inset-top)] transition-opacity ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <form
          role="search"
          action="/search"
          method="get"
          onSubmit={e => {
            e.preventDefault()
            const q = value.trim()
            if (!q) return
            router.push(`/search?${new URLSearchParams({ q })}`)
          }}
          className="mx-auto flex max-w-7xl items-center gap-3 px-6 py-3"
        >
          <SearchGlyph className="shrink-0 text-neutral-500" />
          <input
            ref={input}
            type="search"
            name="q"
            value={value}
            onChange={e => setValue(e.target.value)}
            tabIndex={open ? 0 : -1}
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Search photos, people, cameras and films"
            placeholder="Photos, people, cameras, films"
            // 16px, so iOS does not zoom the page in when the field is focused.
            className="h-11 min-w-0 flex-1 bg-transparent text-base text-white placeholder-neutral-500 outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            tabIndex={open ? 0 : -1}
            // 44px tall, and pulled right so the word ends on the page edge.
            className={`-mr-2 inline-flex h-11 shrink-0 items-center px-2 text-sm text-neutral-400 hover:text-white ${focusRing}`}
          >
            Cancel
          </button>
        </form>
      </div>
      {open && (
        <button
          type="button"
          aria-label="Close search"
          tabIndex={-1}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[55] cursor-default bg-black/60"
        />
      )}
    </>
  )
}
