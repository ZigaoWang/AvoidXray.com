import { ButtonLink } from './Button'

/**
 * What a list shows when it has nothing in it.
 *
 * Two shapes, by where it sits:
 *
 * - The block (`default`, or `compact` with less air): the empty state is the
 *   whole section. A solid hairline box, no fill, centered text, an optional
 *   glyph and one action. `compact` stands in for a section rather than a
 *   page; a full-height box inside a stats strip reads as a failed load.
 * - `inline`: one plain gray sentence, for a place that already has its own
 *   border or heading (a panel, a dialog, a thread). A box inside a box is
 *   one frame too many.
 *
 * Never dashed: a dashed border on this site means "drop files here", and
 * the upload drop zone is the only thing drawn that way.
 */
export default function EmptyState({
  icon,
  message,
  hint,
  action,
  actions,
  size = 'default',
  className = '',
}: {
  /** Optional glyph. Omitted where the surrounding page already has one. Block only. */
  icon?: React.ReactNode
  message: string
  /** A second line, for the states that have advice as well as a fact. */
  hint?: string
  /** The way forward. An empty state without one is a dead end. */
  action?: { href: string; label: string }
  /** Several ways forward, drawn as a row inside the box. */
  actions?: React.ReactNode
  size?: 'default' | 'compact' | 'inline'
  /** Spacing from the surroundings, such as padding inside a panel. */
  className?: string
}) {
  if (size === 'inline') {
    return (
      <div className={className}>
        <p className="text-sm text-neutral-500">
          {message}
          {hint && <> {hint}</>}
        </p>
        {action && (
          <ButtonLink href={action.href} variant="outline" size="sm" className="mt-3">
            {action.label}
          </ButtonLink>
        )}
        {actions && <div className="mt-3 flex flex-wrap gap-3">{actions}</div>}
      </div>
    )
  }

  return (
    <div
      className={`border border-neutral-800 px-4 text-center ${
        size === 'compact' ? 'py-12' : 'py-24'
      } ${className}`.trim()}
    >
      {icon && <div className="mx-auto mb-4 flex justify-center text-neutral-700">{icon}</div>}
      <p className={`text-neutral-500 ${hint ? 'mb-2' : action ? 'mb-4' : ''}`}>{message}</p>
      {hint && <p className={`text-sm text-neutral-500 ${action || actions ? 'mb-4' : ''}`}>{hint}</p>}
      {action && (
        <ButtonLink href={action.href} variant="outline" size="sm">
          {action.label}
        </ButtonLink>
      )}
      {actions && <div className="flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  )
}

/**
 * The sizes the glyphs below are drawn at. Tailwind needs the whole
 * class name in the source, so the map is written out rather than built from
 * the number: `h-${size}` would compile to nothing.
 *
 * 16 is the empty-state size. The smaller ones stand in for a missing
 * thumbnail — 6 in a grid tile, 8 in a list row, 10 in the upload drop zone,
 * 12 in a gear card's picture box — and 24 fills the image panel on a film or
 * camera page.
 */
const ICON_SIZE = {
  6: 'h-6 w-6',
  8: 'h-8 w-8',
  10: 'h-10 w-10',
  12: 'h-12 w-12',
  16: 'h-16 w-16',
  24: 'h-24 w-24',
} as const

type IconProps = {
  size?: keyof typeof ICON_SIZE
}

/** The film canister used across the film surfaces. */
export function FilmIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
    </svg>
  )
}

/** The photo stack used wherever a list of photographs is empty. */
export function PhotoIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  )
}

/** The camera body used across the camera surfaces. */
export function CameraIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}

/** The stacked sleeves used wherever a list of albums is empty. */
export function AlbumIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
    </svg>
  )
}

/** The flask used across the lab surfaces. */
export function LabIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 001.3 2.25h12.4A1.5 1.5 0 0019.5 19L14 9.5V3M7.5 15h9" />
    </svg>
  )
}

/** The magnifier, for a search that found nothing. */
export function SearchIcon({ size = 16 }: IconProps) {
  return (
    <svg
      className={ICON_SIZE[size]}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
  )
}
