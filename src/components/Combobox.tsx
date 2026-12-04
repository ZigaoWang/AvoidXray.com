'use client'

import { useState, useRef, useEffect, useLayoutEffect, useId } from 'react'
import Image from 'next/image'
import { fieldClass, toolbarFieldClass } from '@/components/ui/Field'
import FieldLabel from '@/components/ui/FieldLabel'
import { activeOption, idleOption } from '@/components/ui/focus'
import { touchMinHeight } from '@/components/ui/touch'
import { filmMatchesQuery } from '@/lib/filmSearch'
import { displayName } from '@/lib/seo/alt'

type Option = {
  id: string
  name: string
  brand?: string | null
  manufacturer?: string | null
  imageUrl?: string | null
  /** Alternate names, so "5219" finds Kodak Vision3 500T. */
  aliases?: string[]
}

type Props = {
  options: Option[]
  value: string
  onChange: (id: string) => void
  placeholder?: string
  label: string
  /** Given what was typed, so a caller can create exactly that. */
  onAddNewClick?: (typed: string) => void
  /**
   * The add row only appears once something has been typed.
   *
   * For a caller that creates from the text itself — the brand picker — rather
   * than opening a form of its own. Without it the row is on screen before
   * there is a name to create, and clicking it can only do nothing.
   */
  addRequiresQuery?: boolean
  disabled?: boolean
  /**
   * Keep the label for a screen reader and take it off the screen.
   *
   * For a row of filters, where a stack of captions over every control is the
   * thing that makes a toolbar look like a form. The placeholder already says
   * what each one is.
   */
  hideLabel?: boolean
  /** Toolbar height, for a picker in a row of filters rather than in a form. */
  compact?: boolean
}


/**
 * "Kodak Gold 200" from brand and name, without repeating the brand.
 *
 * That is what the comment always said and not what the code did: it joined the
 * two unconditionally, so an option whose name already led with its maker read
 * "Kodak Kodak Gold 200". It only stayed invisible while the brand column was
 * empty on most rows.
 */
function getDisplayName(o: Option): string {
  return displayName(o) ?? o.name
}

/** The alias responsible for a match, when the visible name does not contain the query. */
function matchedAliasFor(option: Option, query: string): string | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  if (getDisplayName(option).toLowerCase().includes(q)) return null
  return option.aliases?.find((a) => a.toLowerCase().includes(q)) ?? null
}

/** The list's tallest (Tailwind's max-h-64), its shortest, and the room it wants below the field. */
const LIST_MAX = 256
const LIST_MIN = 132
const LIST_GAP = 16
const LIST_ROOM = LIST_MAX + 32
/** Kept clear above the label when the page is scrolled to make room: the header's height and a little air. */
const HEADROOM = 80
/** How soon after "+ Add" a form has to take focus to count as the one it opened. */
const ADD_FORM_OPENS_WITHIN_MS = 2000

export default function Combobox({ options, value, onChange, placeholder, label, onAddNewClick, addRequiresQuery = false, disabled = false, hideLabel = false, compact = false }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  /** Index into `rows` of the keyboard-highlighted row, or -1 for none. */
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  /**
   * Where the list is drawn: below the field, or above the field and its
   * label, and how tall it may be. See `place`.
   */
  const [placement, setPlacement] = useState<{ upward: boolean; maxHeight: number; lift: number }>(
    { upward: false, maxHeight: LIST_MAX, lift: 0 }
  )
  const containerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const isSelectingRef = useRef(false)
  /** Focus given by code, which must not open the list as a tap would. */
  const quietFocus = useRef(false)
  /**
   * When the add row was last chosen, and whether the form it opened has
   * taken focus and will hand it back here. A caller that opens no form (the
   * brand picker creates from the text) never takes focus, so nothing waits.
   */
  const addStartedAt = useRef(0)
  const returningFocus = useRef(false)
  /**
   * The two deferred callbacks below, so unmount can cancel them.
   *
   * The blur handler waits 150ms and then calls `onChange`. Nothing canceled
   * it, so blurring the field and immediately closing the dialog still
   * committed a selection a moment later, to a form that had been dismissed.
   */
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /**
   * Measured on opening rather than guessed from a breakpoint, against the
   * part of the window that can be seen: on a phone the keyboard takes the
   * lower half, and the visual viewport is what is left.
   *
   * Below the field is where a list belongs, so it goes there whenever it
   * fits. When it does not, a touch screen first scrolls the page to make
   * the room, as far as keeps the label in view: the list used to open
   * upward instead, over the fields above and over its own label, so the
   * reader could no longer see which question the options answered. Only
   * with a finger: under a mouse a page that moves on a click moves out from
   * under the pointer.
   *
   * Where the page cannot move (a dialog, the end of the page), the list
   * takes the side with more room, shortened to fit it. Upward it sits above
   * the label, not over it.
   */
  const place = () => {
    const field = inputRef.current
    const box = containerRef.current
    if (!field || !box) return
    const view = window.visualViewport
    const top = view?.offsetTop ?? 0
    const bottom = top + (view?.height ?? window.innerHeight)
    const measure = () => {
      const fieldRect = field.getBoundingClientRect()
      const boxTop = box.getBoundingClientRect().top
      return { below: bottom - fieldRect.bottom, above: boxTop - top, lift: fieldRect.top - boxTop }
    }
    let room = measure()
    // Not inside a dialog: it is fixed over the page, so scrolling would
    // move the page behind it and leave the field where it was.
    const pageCanMove = !box.closest('[role="dialog"]') && window.matchMedia('(pointer: coarse)').matches
    if (room.below < LIST_ROOM && pageCanMove) {
      const by = Math.min(LIST_ROOM - room.below, room.above - HEADROOM)
      if (by > 0) {
        window.scrollBy({ top: by, behavior: 'instant' })
        room = measure()
      }
    }
    const upward = room.below < LIST_ROOM && room.above > room.below
    const fits = Math.max(LIST_MIN, Math.min(LIST_MAX, (upward ? room.above : room.below) - LIST_GAP))
    setPlacement(was => (
      was.upward === upward && was.maxHeight === fits && was.lift === room.lift
        ? was
        : { upward, maxHeight: fits, lift: room.lift }
    ))
  }

  // Before paint, so the list is never seen in the wrong place first. Again
  // when the visible area changes size, which is the keyboard arriving a
  // moment after the tap that opened the list.
  useLayoutEffect(() => {
    if (!open) return
    place()
    const view = window.visualViewport
    view?.addEventListener('resize', place)
    return () => view?.removeEventListener('resize', place)
  }, [open])

  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current)
    if (selectTimer.current) clearTimeout(selectTimer.current)
  }, [])
  const listId = useId()

  const selected = options.find((o) => o.id === value)


  // Show all options when query matches selected or is empty, otherwise filter
  const isQueryMatchingSelected = selected && query.toLowerCase() === getDisplayName(selected).toLowerCase()
  const filtered =
    isQueryMatchingSelected || !query
      ? options
      : options.filter(
          (o) => filmMatchesQuery(o, query) || getDisplayName(o).toLowerCase().includes(query.toLowerCase())
        )
  const inputValue = open ? query : (selected ? getDisplayName(selected) : query)

  /**
   * Follow the selection when the parent changes it.
   *
   * `value` is the source of truth and the parent can change it underneath
   * this component: the upload form swaps between one photo's metadata and the
   * batch default when you press "All photos", and the batch default is often
   * empty. `query` still held whatever was last typed, and a closed input with
   * nothing selected falls back to it, so the Camera field went on naming a
   * body that was not going to be saved.
   *
   * Guarded on the value actually changing, so text somebody typed and then
   * clicked away from without choosing anything is left alone.
   */
  const lastValue = useRef(value)
  useEffect(() => {
    if (lastValue.current === value) return
    lastValue.current = value
    setQuery(selected ? getDisplayName(selected) : '')
  }, [value, selected])

  // "Add new" is a row like any other so one index walks the whole dropdown and
  // the keyboard can reach it. It is the first row on screen, so it is first here.
  type Row = { kind: 'add' } | { kind: 'option'; option: Option }
  const rows: Row[] = [
    ...(onAddNewClick && (!addRequiresQuery || query.trim()) ? [{ kind: 'add' } as Row] : []),
    ...filtered.map((option) => ({ kind: 'option', option }) as Row),
  ]
  const rowId = (index: number) => `${listId}-row-${index}`
  // Derived from listId so the pair cannot drift. Without an id here the
  // label was a <label> pointing at nothing, so "Camera" and "Film stock"
  // on the upload form were visible text next to an unnamed combobox: a
  // screen reader announced the role and the value and never the question.
  const inputId = `${listId}-input`

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setActive(-1)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Nothing is highlighted until an arrow key asks for it, so Enter on a typed
  // name still falls through to the exact-match handling rather than picking
  // whatever happened to sort first. Retyping drops the highlight, because the
  // row it pointed at is not the row now under that index.
  useEffect(() => { setActive(-1) }, [query])

  // Keep the highlighted row on screen when arrowing past the visible edge.
  useEffect(() => {
    if (active < 0) return
    listRef.current?.querySelector(`#${CSS.escape(rowId(active))}`)?.scrollIntoView({ block: 'nearest' })
    // rowId is derived from listId, which is stable for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  const close = () => {
    setOpen(false)
    setActive(-1)
  }

  /**
   * A row's mousedown raises `isSelectingRef` so the blur it causes cannot
   * commit something else while the click is still on its way. Every path that
   * raises it has to lower it again: choosing "Add New" never did, so the flag
   * stayed raised for the life of the field and every later blur was skipped,
   * leaving unmatched text on screen.
   */
  const releaseSelecting = () => {
    selectTimer.current = setTimeout(() => {
      isSelectingRef.current = false
    }, 200)
  }

  const handleSelect = (o: Option) => {
    isSelectingRef.current = true
    onChange(o.id)
    setQuery(getDisplayName(o))
    close()
    releaseSelecting()
  }

  const chooseRow = (row: Row) => {
    if (row.kind === 'add') {
      const typed = query.trim()
      // Focus goes back to the field before the form opens. The row that was
      // pressed is about to leave the page with the list, and a dialog hands
      // focus back to whatever had it when it opened: with the row gone that
      // was nothing, so closing "Add a camera" left the keyboard on the body.
      // Quietly, so the list does not open again under the form or when
      // focus returns; and with the typed text put away, so the blur the
      // form causes cannot pick a near match on its own.
      quietFocus.current = true
      inputRef.current?.focus()
      quietFocus.current = false
      setQuery(selected ? getDisplayName(selected) : '')
      addStartedAt.current = Date.now()
      onAddNewClick?.(typed)
      close()
      releaseSelecting()
      return
    }
    handleSelect(row.option)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (rows.length === 0) return
      if (!open) {
        // Opening and highlighting together, so one press reaches the first row.
        setOpen(true)
        setActive(e.key === 'ArrowDown' ? 0 : rows.length - 1)
        return
      }
      const step = e.key === 'ArrowDown' ? 1 : -1
      // Wraps, so holding one arrow key cannot strand the highlight at an end.
      setActive((current) => (current + step + rows.length) % rows.length)
      return
    }

    if (e.key === 'Enter') {
      if (!open) return
      // Always swallowed while the list is open: this sits inside the upload
      // form, where a stray Enter would submit a half-filled photograph.
      e.preventDefault()
      if (active >= 0 && rows[active]) { chooseRow(rows[active]); return }
      // No highlight, but the query narrowed to exactly one film — take it,
      // which is what blurring the field already does.
      if (query.trim() && filtered.length === 1) handleSelect(filtered[0])
      return
    }

    if (e.key === 'Escape') {
      if (!open) return
      // Closes the dropdown only. Without this the keypress carries on to the
      // dialog this can be rendered inside and shuts the whole form.
      e.preventDefault()
      e.stopPropagation()
      close()
      setQuery(selected ? getDisplayName(selected) : '')
      return
    }

    // Tab leaves the field; the list must not be left hanging over the page.
    if (e.key === 'Tab') close()
  }

  const handleBlur = () => {
    if (Date.now() - addStartedAt.current < ADD_FORM_OPENS_WITHIN_MS) returningFocus.current = true
    addStartedAt.current = 0
    blurTimer.current = setTimeout(() => {
      if (isSelectingRef.current) return

      if (!query.trim()) {
        // Erasing the text clears the selection. It used to come back on
        // blur, so a camera or film once chosen could be swapped but never
        // removed. Only a selection that was on screen: a value whose option
        // has not loaded yet is left alone.
        if (selected) onChange('')
        close()
        return
      }

      // Auto-select exact match
      const match = options.find((o) => {
        const displayName = getDisplayName(o).toLowerCase()
        const q = query.toLowerCase()
        return o.name.toLowerCase() === q || displayName === q
      })

      // Only a change is reported. The field shows the selection's name
      // while focused, so leaving it untouched matched that name and
      // "chose" the same camera again, and the upload form answers a camera
      // choice by setting that camera's usual film over the one picked.
      if (match) {
        if (match.id !== value) onChange(match.id)
        setQuery(getDisplayName(match))
      } else if (filtered.length === 1) {
        if (filtered[0].id !== value) onChange(filtered[0].id)
        setQuery(getDisplayName(filtered[0]))
      } else {
        // Text that matched nothing was never a selection, and leaving it in
        // the field reads as one: the form said "Portra 401" while it was
        // about to save whatever the field held before, or nothing at all.
        // So show what is actually selected, and empty when that is nothing,
        // which is a real answer here for a camera or a film stock.
        setQuery(selected ? getDisplayName(selected) : '')
      }

      close()
    }, 150)
  }

  return (
    <div ref={containerRef} className="relative">
      <FieldLabel htmlFor={inputId} className={hideLabel ? 'sr-only' : ''}>
        {label}
      </FieldLabel>

      {/* The field and everything that has to line up with it.
          The thumbnail used to be placed against the outer box at a fixed 34px,
          which is where the input starts only while the label above it takes up
          room. Hiding the label for a row of filters collapsed that room and
          dropped the camera's picture out of the bottom of its own field. It
          hangs off the field itself now, centered, so it is right whether the
          label is drawn or read aloud. */}
      <div className="relative">
        {selected && !open && selected.imageUrl && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none">
            <div className={`relative ${compact ? 'w-5 h-5' : 'w-6 h-6'}`}>
              <Image src={selected.imageUrl} alt="" fill className="object-contain" sizes="24px" />
            </div>
          </div>
        )}

      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open && !disabled}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? rowId(active) : undefined}
        autoComplete="off"
        onKeyDown={handleKeyDown}
        value={inputValue}
        onChange={(e) => {
          if (disabled) return
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => {
          if (disabled) return
          if (quietFocus.current) return
          if (returningFocus.current) {
            returningFocus.current = false
            return
          }
          if (selected) {
            setQuery(getDisplayName(selected))
          }
          setOpen(true)
        }}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        // The shared field look, so this sits at the same height with the same
        // border and focus as every select and input beside it. It used to
        // carry its own p-3, which made it 42px next to a 40px field and gave
        // it a different focus treatment — visible wherever the two are paired,
        // as the maker row on the film form is.
        className={
          compact
            ? toolbarFieldClass(selected?.imageUrl && !open ? 'pl-10 pr-3' : 'px-3')
            : `${fieldClass} ${selected?.imageUrl && !open ? 'pl-11' : ''}`
        }
      />

      {open && !disabled && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className={`absolute z-50 w-full bg-neutral-900 border border-neutral-800 overflow-auto ${
            placement.upward ? 'mb-1' : 'mt-1'
          }`}
          style={{
            maxHeight: placement.maxHeight,
            // Above the label as well as the field, so the label stays readable.
            bottom: placement.upward ? `calc(100% + ${placement.lift}px)` : undefined,
          }}
        >
          {rows.map((row, index) => {
            const highlighted = index === active
            // Rows are driven from the input, which keeps the highlight and the
            // announced option in one place. Tabbing into the list would blur
            // the input and close the dropdown out from under the focus.
            const shared = {
              id: rowId(index),
              type: 'button' as const,
              role: 'option',
              tabIndex: -1,
              'aria-selected': highlighted,
              onMouseEnter: () => setActive(index),
              onMouseDown: () => { isSelectingRef.current = true },
            }

            if (row.kind === 'add') {
              return (
                <button
                  key="add-new"
                  {...shared}
                  onClick={() => chooseRow(row)}
                  className={`flex w-full items-center px-3 py-2 text-left text-sm text-brand-light border-b border-neutral-800 transition-colors ${touchMinHeight} ${
                    highlighted ? activeOption : idleOption
                  }`}
                >
                  {query.trim() ? `+ Add “${query.trim()}”` : '+ Add new'}
                </button>
              )
            }

            const o = row.option
            const alias = matchedAliasFor(o, query)
            return (
              <button
                key={o.id}
                {...shared}
                onClick={() => handleSelect(o)}
                className={`w-full px-3 py-2 text-left text-sm transition-colors flex items-center gap-2 ${touchMinHeight} ${
                  highlighted ? `${activeOption} text-white` : `${idleOption} text-neutral-300`
                }`}
              >
                {o.imageUrl && (
                  <div className="relative w-8 h-8 flex-shrink-0">
                    <Image src={o.imageUrl} alt="" fill className="object-contain" sizes="32px" />
                  </div>
                )}
                <span className="min-w-0">
                  <span className="block truncate">{getDisplayName(o)}</span>
                  {/* Shown only when the alias is what matched, so the row
                      explains itself instead of looking like a stray result. */}
                  {alias && <span className="block truncate text-xs text-neutral-500">{alias}</span>}
                </span>
              </button>
            )
          })}

          {/* Empty state */}
          {filtered.length === 0 && (
            <div className="px-3 py-2 text-neutral-500 text-sm">
              {query ? 'No matches found' : 'Type to search'}
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  )
}
