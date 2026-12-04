/**
 * The one inline busy indicator: a ring that turns, in the color of the text
 * around it.
 *
 * For a wait that has no shape to draw a skeleton of: a button that is
 * working, a tile that is uploading, a preview being rendered. A page or a
 * list that is loading shows a skeleton instead.
 *
 * There were five of these made by hand, at four sizes and two ring colors.
 *
 * With a `label` it is announced as a status. Without one it is decoration,
 * for when the words beside it already say what is happening ("Saving...").
 */
const SIZES = {
  /** Inside a small button or beside a line of 12px text. */
  sm: 'h-3 w-3 border-2',
  /** Beside body text or in a medium button. */
  md: 'h-5 w-5 border-2',
  /** Alone in a panel that is waiting on something. */
  lg: 'h-8 w-8 border-2',
} as const

export default function Spinner({
  size = 'md',
  label,
  className = '',
}: {
  size?: keyof typeof SIZES
  /** What is happening, for a screen reader. Omit when visible text says it. */
  label?: string
  className?: string
}) {
  const ring = (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-current/30 border-t-current ${SIZES[size]} ${
        label ? '' : className
      }`.trim()}
    />
  )
  if (!label) return ring
  return (
    <span role="status" className={`inline-flex items-center ${className}`.trim()}>
      {ring}
      <span className="sr-only">{label}</span>
    </span>
  )
}
