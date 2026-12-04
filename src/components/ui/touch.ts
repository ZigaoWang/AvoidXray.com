/**
 * The touch target rule, in one place: every control is at least 44px tall
 * under a finger, and exactly as it was under a mouse.
 *
 * `pointer-coarse:` is Tailwind's variant for `@media (pointer: coarse)`, a
 * device whose main pointer is a finger. It is keyed on the pointer and not on
 * the width, because a narrow desktop window still has a mouse and a tablet in
 * landscape still has a thumb.
 *
 * The shared controls (Button, the fields, the pills, the segmented rows, the
 * menus, the tile corners) already carry these. They are exported for the few
 * hand-made controls a page still needs, so those say the same thing rather
 * than typing a height.
 */

/** A control with a fixed height: add beside its own `h-8` or `h-10`. */
export const touchHeight = 'pointer-coarse:h-11'

/** A control that may grow, such as a menu row whose label can wrap. */
export const touchMinHeight = 'pointer-coarse:min-h-11'

/** A square icon control: add beside its own `h-9 w-9`. */
export const touchSquare = 'pointer-coarse:h-11 pointer-coarse:w-11'

/**
 * A text link that stands alone (a breadcrumb step, a footer link, "Clear"):
 * the words stay where they are and the link grows to 44px around them. Not
 * for a link inside a sentence, which stays inline.
 */
export const touchLink =
  'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
