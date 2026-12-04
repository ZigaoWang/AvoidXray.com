/**
 * A small piece of state attached to something else: an album's visibility, a
 * submission's status, a changed field.
 *
 * These were written out wherever one was needed, so the same "Private" chip
 * came out at `px-2 py-0.5` on the albums index and `px-1.5 py-0.5` on the
 * photo page, and the colored ones in the moderation queue carried no border
 * while the album ones did. One place to change means they stay one thing.
 *
 * Sentence case at the weight of the text around it. They were bold, uppercase
 * and letter-spaced, so a "Private" on every tile and card shouted over the
 * name it was attached to.
 *
 * Every tone is drawn from the status tokens in globals.css, as Alert's are.
 * Color is never the only signal: the word is the state.
 *
 * Not a button and never clickable: a badge reports, it does not act. Anything
 * that responds to a click belongs in Button.
 */

type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'warningSolid'

const TONES: Record<Tone, string> = {
  /** The unremarkable state — private, draft, closed. */
  neutral: 'bg-neutral-800 text-neutral-400 border-neutral-700',
  /** Live, published, visible to everyone. */
  success: 'bg-success/15 text-success-light border-success/60',
  /** Categorizes rather than warns — a type, a kind, a source. */
  info: 'bg-info/10 text-info border-info/40',
  /** Wants attention but is not an error — pending, edited, awaiting review. */
  warning: 'bg-warning/10 text-warning-light border-warning/40',
  /**
   * The same warning, for a badge that sits on top of a photograph.
   *
   * `warning` is a nearly transparent fill tuned for the site's dark surfaces;
   * laid over a frame that happens to be bright it is yellow text on the
   * picture itself, which is where the photo manager's "Draft" marker lives.
   * An opaque fill so the state is readable whatever the frame underneath is.
   * The other tones already fill solidly enough to survive it.
   */
  warningSolid: 'bg-warning/90 text-black border-warning',
}

export default function Badge({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: Tone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center border px-2 py-0.5 text-xs font-medium
                  ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  )
}
