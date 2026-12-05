import Link from 'next/link'
import { focusRing } from './focus'
import { touchLink } from './touch'

/**
 * The underlined link, in one place.
 *
 * There were five underlined styles on the site (a red 2px line in the footer,
 * white on the sign-in page, gray on "Show all", and two more on the profile),
 * so a link looked different depending on which file drew it. This is the one
 * definition: light gray text, a dim underline that brightens with the text on
 * hover, and the shared focus ring. Underlined because color alone is not a
 * link to someone who cannot separate the grays.
 *
 * `textLinkQuietClass` is the one variant, for a secondary link beside other
 * gray text (a count, "Show all"). Both are exported for the places that must
 * style a button or a Next Link themselves.
 *
 * Touch sizing is not built in: a link inside a sentence stays inline. A link
 * that stands alone adds `touchLink` (./touch), or passes `standalone` here.
 *
 * Navigation lists (the header, the footer's columns) are not this: they are
 * lists of destinations and stay quiet until hovered.
 */
const textLinkBase =
  `underline decoration-neutral-600 underline-offset-4 transition-colors hover:text-white hover:decoration-white ${focusRing}`

export const textLinkClass = `text-neutral-200 ${textLinkBase}`

export const textLinkQuietClass = `text-neutral-400 ${textLinkBase}`

export default function TextLink({
  href,
  children,
  className = '',
  quiet = false,
  standalone = false,
  ...props
}: {
  href: string
  /** The gray variant, for a secondary link among other gray text. */
  quiet?: boolean
  /** A link on its own line rather than inside a sentence: 44px under a finger. */
  standalone?: boolean
} & Omit<React.ComponentProps<typeof Link>, 'href'>) {
  const classes = [quiet ? textLinkQuietClass : textLinkClass, standalone ? touchLink : '', className]
  return (
    <Link href={href} className={classes.filter(Boolean).join(' ')} {...props}>
      {children}
    </Link>
  )
}
