'use client'

import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react'

type ToastType = 'success' | 'error' | 'info'

/** One thing the reader can do about the message, such as Undo. */
interface ToastAction {
  label: string
  onClick: () => void
}

interface Toast {
  id: string
  message: string
  type: ToastType
  action?: ToastAction
}

interface ToastContextType {
  toast: (message: string, type?: ToastType, action?: ToastAction) => void
}

const ToastContext = createContext<ToastContextType | null>(null)

/**
 * How long a message stays up.
 *
 * Was three seconds, which is under the time it takes to read a sentence like
 * "Could not change who can see this photo" if you were not already looking at
 * the corner of the screen when it appeared.
 *
 * An error has no time at all: it stays until it is dismissed. It reports
 * that something the reader asked for did not happen, and a message that
 * leaves on its own can leave before it is seen.
 */
const DISMISS_AFTER_MS = 5000

/** Longer for a message with an action: it has to be read and then reached. */
const DISMISS_ACTION_AFTER_MS = 10000

/**
 * The least a message stays after the pointer or the keyboard leaves it, so
 * one that was nearly out of time does not vanish from under the reader.
 */
const RESUME_AT_LEAST_MS = 2000

/**
 * Most of what this reports is the outcome of something the reader just did.
 * More than a few at once means the oldest is still being read while the
 * newest arrives, so the stack is capped and the oldest is dropped.
 */
const MAX_VISIBLE = 3

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used within ToastProvider')
  return context
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)

  const remove = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  // Each row keeps its own clock (see ToastRow), so there is nothing to time
  // here and nothing left pending when the provider unmounts.
  const toast = useCallback(
    (message: string, type: ToastType = 'info', action?: ToastAction) => {
      // A counter rather than Math.random(): ids only have to be unique within
      // this provider, and a counter cannot collide.
      const id = String(nextId.current++)
      setToasts(prev => [...prev, { id, message, type, action }].slice(-MAX_VISIBLE))
    },
    []
  )

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}

      {/*
        Every outcome on this site is reported here and nowhere else: a comment
        posted, a photo that would not delete, a rate limit. None of it was
        announced. A screen reader user pressed Post and was told nothing,
        either way.

        Two regions, because the two urgencies differ. A failure interrupts —
        the thing the reader asked for did not happen. A confirmation waits its
        turn. Both wrappers stay mounted whether or not they hold anything: a
        live region inserted at the same moment as its content is not reliably
        announced, because the screen reader was not already watching it.

        The stack itself ignores pointer events and each message takes them
        back, so an empty container cannot sit over the corner of the page
        swallowing clicks.

        The two regions are real boxes rather than display: contents, which
        some browser and screen reader pairs drop the live role from. The gap
        between them is only drawn when the lower one holds something, so an
        empty region does not lift the stack.
      */}
      {/* Above a fixed bottom bar when one is up: SelectionBar and AlbumSaveBar
          publish their height as --bottom-bar-h (see ./bottomBar). */}
      <div className="pointer-events-none fixed z-[60] flex max-w-[calc(100vw-2rem)] flex-col items-end
                      bottom-[max(1rem,env(safe-area-inset-bottom),calc(var(--bottom-bar-h,0px)_+_0.75rem))]
                      right-[max(1rem,env(safe-area-inset-right))]">
        <div role="status" aria-live="polite" className="flex flex-col items-end gap-2">
          {toasts.filter(t => t.type !== 'error').map(t => (
            <ToastRow key={t.id} toast={t} onDismiss={remove} />
          ))}
        </div>
        <div role="alert" aria-live="assertive" className="flex flex-col items-end gap-2 [&:not(:empty)]:mt-2">
          {toasts.filter(t => t.type === 'error').map(t => (
            <ToastRow key={t.id} toast={t} onDismiss={remove} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  )
}

/**
 * Tone colors.
 *
 * Success and error were Tailwind's `green-600` and `red-600`, neither of
 * which appears anywhere else on the site — so the one red the reader has been
 * taught to read as "AvoidXray" was not the red used to tell them something
 * had failed.
 */
const TONE: Record<ToastType, string> = {
  error: 'bg-brand text-white',
  success: 'bg-success-dark text-white border border-success',
  info: 'bg-neutral-800 text-white border border-neutral-700',
}

/**
 * One message.
 *
 * The row used to be a div with an onClick: not focusable, not operable from a
 * keyboard, and announcing nothing about being clickable — so the only way to
 * clear a toast was to wait it out. The close control is a real button now,
 * and the message itself is no longer clickable, because a stray click near
 * the corner of the page should not discard something still being read.
 *
 * The clock lives here. It stops while a mouse is over the message or the
 * keyboard is inside it, because both mean somebody is reading it or reaching
 * for its button, and it starts again with what was left. A touch does not
 * count as hovering: a finger has no way to leave.
 */
function ToastRow({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const stays = toast.type === 'error'
  const paused = hovered || focused
  const remaining = useRef(toast.action ? DISMISS_ACTION_AFTER_MS : DISMISS_AFTER_MS)
  const everPaused = useRef(false)

  useEffect(() => {
    if (stays) return
    if (paused) {
      everPaused.current = true
      return
    }
    const wait = everPaused.current ? Math.max(remaining.current, RESUME_AT_LEAST_MS) : remaining.current
    const started = Date.now()
    const timer = setTimeout(() => onDismiss(toast.id), wait)
    return () => {
      clearTimeout(timer)
      remaining.current = wait - (Date.now() - started)
    }
  }, [stays, paused, toast.id, onDismiss])

  return (
    <div
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
      className={`animate-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 px-4 py-3
                  text-sm font-medium shadow-lg shadow-black/50 ${TONE[toast.type]}`}
    >
      <span className="min-w-0 flex-1 break-words py-0.5">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => { toast.action?.onClick(); onDismiss(toast.id) }}
          className="-my-2 shrink-0 px-2 py-2 pointer-coarse:-my-3 pointer-coarse:py-3 font-bold underline underline-offset-4 focus-visible:outline
                     focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-current"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss"
        // Not the shared icon button: this one sits on a colored fill, so it
        // takes its color from the toast and draws its ring in the same ink.
        // Brand red on a red toast would be invisible.
        //
        // 40px under a mouse and 44px under a finger, up from an explicit
        // h-4 w-4: it was the smallest control on the site.
        className="-my-2 -mr-2.5 grid h-10 w-10 pointer-coarse:-my-2.5 pointer-coarse:h-11 pointer-coarse:w-11 flex-shrink-0 place-items-center opacity-70
                   transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline
                   focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-current"
      >
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
