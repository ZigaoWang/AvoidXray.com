import Link from 'next/link'
import Image from 'next/image'
import { focusRing } from '@/components/ui/focus'
import { touchLink } from '@/components/ui/touch'
import { LabsFooterLink } from './SiteFacts'

// 28px under a mouse. Under a finger each link is a 44px row, and the columns
// drop their gap to pay for it.
const footerLinkClass = `text-neutral-500 hover:text-white text-sm transition-colors py-1 pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center ${focusRing}`

export default function Footer() {
  return (
    <footer className="bg-page border-t border-neutral-800/50">
      <div className="max-w-7xl mx-auto px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Brand */}
          <div>
            {/* py-1 for the same reason as the nav links below: the logo is
                24px tall, so the link around it was a 22px target. Under a
                finger the shared touch class makes it 44; padding alone came
                to 42 once the image sat on its line. */}
            <Link href="/" className={`inline-block mb-3 py-1 ${touchLink} ${focusRing}`}>
              <Image src="/logo.svg" alt="AvoidXray" width={120} height={24} />
            </Link>
            <p className="text-neutral-500 text-xs">
              &copy; {new Date().getFullYear()} AvoidXray. All images &copy; their respective owners.
            </p>

            {/* The byline, under the copyright rather than filed between
                Guidelines and Source Code in the About column — where it was
                the one line in a column of links that was not a link, so it
                broke the rhythm of that column and read as a menu item that
                did nothing. It is a credit, so it sits with the brand and is
                allowed to be seen: the name in white, underlined in the brand
                red the rest of the site uses to mark what can be followed. */}
            <p className="mt-4 text-sm text-neutral-500">
              Made by{' '}
              <a
                href="https://zigao.wang"
                target="_blank"
                rel="noopener noreferrer"
                // A credit standing on its own line rather than a link inside
                // running text, so it gets the 44px a finger needs.
                className={`font-medium text-white underline decoration-brand decoration-2 underline-offset-4
                           hover:text-brand-light transition-colors ${touchLink} ${focusRing}`}
              >
                Zigao Wang
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>

          {/* Navigation */}
          <div>
            {/* h2, not h4. The footer is on every page, so its headings sit
                directly under that page's h1 with nothing in between: the
                homepage read h1 then h4, skipping two levels. Somebody moving
                through a page by heading lands on gaps. The size is a class,
                not the tag. */}
            {/* "Browse", as the phone menu heads the same list, and not the
                name of the first link under it. */}
            <h2 className="text-white text-xs font-bold uppercase tracking-wider mb-4">Browse</h2>
            {/* py-1 on the links, and the gap tightened to pay for it.
                Measured on a phone these were 20px tall, under the 24px WCAG
                2.5.8 asks of a target that is not a word inside a sentence.
                The padding takes them to 28 and the smaller gap keeps the
                column the height it already was. */}
            <nav aria-label="Browse" className="flex flex-col gap-1 pointer-coarse:gap-0">
              <Link href="/explore" className={footerLinkClass}>
                Explore
              </Link>
              {/* Films, as the header nav says it. "Film stocks" is the page's own
                  title, but in the header it wrapped onto two lines at md. */}
              <Link href="/films" className={footerLinkClass}>
                Films
              </Link>
              <Link href="/cameras" className={footerLinkClass}>
                Cameras
              </Link>
              {/* Labs and Collections live here rather than in the header,
                  which has no room for two more; rolls and photo pages link
                  to them too. Labs only once the catalog has one. */}
              <LabsFooterLink className={footerLinkClass} />
              {/* /discover/albums, not /albums. The latter is your own albums
                  and redirects to the sign-in page, so a visitor following
                  "Albums" out of a footer section headed Explore was sent to a
                  login form instead of to the albums. This is the same
                  destination the header nav uses. */}
              <Link href="/discover/albums" className={footerLinkClass}>
                Albums
              </Link>
              <Link href="/collections" className={footerLinkClass}>
                Collections
              </Link>
            </nav>
          </div>

          {/* About & Contact */}
          <div>
            <h2 className="text-white text-xs font-bold uppercase tracking-wider mb-4">About</h2>
            <nav aria-label="About" className="flex flex-col gap-1 pointer-coarse:gap-0">
              <Link href="/guidelines" className={footerLinkClass}>
                Guidelines
              </Link>
              <a href="https://github.com/ZigaoWang/avoidxray.com" target="_blank" rel="noopener noreferrer" className={`${footerLinkClass} flex items-center gap-2`}>
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path fillRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.463-1.11-1.463-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" clipRule="evenodd" />
                </svg>
                Source code
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <Link href="/legal" className={footerLinkClass}>
                Terms and privacy
              </Link>
              {/* Was a link to the GitHub issue tracker, which asked a film
                  photographer to make a developer account and write in public
                  in order to say a button did not work. */}
              <Link href="/feedback" className={footerLinkClass}>
                Feedback
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </footer>
  )
}
