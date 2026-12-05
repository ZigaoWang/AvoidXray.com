import { FieldCaption } from './FieldLabel'
import { FieldHint } from './Field'
import SegmentedButtons from './SegmentedButtons'

/**
 * Who can see a photo. The same control on the upload page, the edit page and
 * the photo itself, so the setting looks and behaves the same wherever it is
 * changed.
 *
 * Drawn by SegmentedButtons, so it has the border, height and type of every
 * other exclusive choice on the site. Which option is on is the neutral fill
 * and the lock beside the word. Private used to fill brand red, which is kept
 * for the action a screen wants.
 *
 * Controlled on purpose: the upload form holds it in local state until publish,
 * while the photo page saves it immediately. Persistence is the caller's job.
 */

export type Visibility = 'PUBLIC' | 'PRIVATE'
/** '' means "the same as the roll", or whatever `inheritLabel` names; see `allowInherit`. */
export type VisibilityValue = Visibility | ''

const COPY: Record<Visibility, string> = {
  PUBLIC: 'Anyone can find this on AvoidXray.',
  PRIVATE: 'Only you can see this.',
}

function LockIcon({ open, className }: { open: boolean; className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={
          open
            ? 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 118 0'
            : 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z'
        }
      />
    </svg>
  )
}

export default function VisibilityToggle({
  value,
  onChange,
  label = 'Who can see this',
  /** Adds a "Same as roll" option, for a photo that follows its roll on the upload page. */
  allowInherit = false,
  /** What that option resolves to, so the description can say what it means. */
  inheritedValue = 'PUBLIC',
  /** What the extra option is called. A bulk edit calls it "No change". */
  inheritLabel = 'Same as roll',
  disabled = false,
  hint,
  /**
   * `md` is the field height, for the forms this sits in beside 40px inputs.
   * `sm` is the toolbar height, for a caller that sits among small buttons.
   */
  size = 'md',
}: {
  value: VisibilityValue
  onChange: (next: VisibilityValue) => void
  label?: string | null
  allowInherit?: boolean
  inheritedValue?: Visibility
  inheritLabel?: string
  disabled?: boolean
  hint?: string
  size?: 'sm' | 'md'
}) {
  const options: { value: VisibilityValue; text: string }[] = [
    ...(allowInherit ? [{ value: '' as VisibilityValue, text: inheritLabel }] : []),
    { value: 'PUBLIC', text: 'Public' },
    { value: 'PRIVATE', text: 'Private' },
  ]

  const effective: Visibility = value === '' ? inheritedValue : value

  return (
    <div>
      {/* Names the group below, which carries its own aria-label, so this is
          text rather than a label pointing at no single control. */}
      {label && <FieldCaption>{label}</FieldCaption>}

      <SegmentedButtons
        label={label ?? 'Who can see this'}
        fullWidth
        size={size}
        disabled={disabled}
        active={value}
        onChange={onChange}
        options={options.map(option => ({
          value: option.value,
          label: (
            <>
              {option.value !== '' && <LockIcon open={option.value === 'PUBLIC'} className="h-3.5 w-3.5" />}
              {option.text}
            </>
          ),
        }))}
      />
      {/* The shared hint slot, so this sits at the same distance below its
          control as every other field's note on the forms that render it. */}
      <FieldHint>
        {hint ?? (value === '' ? `Same as the roll: ${effective === 'PRIVATE' ? 'private' : 'public'}.` : COPY[effective])}
      </FieldHint>
    </div>
  )
}
