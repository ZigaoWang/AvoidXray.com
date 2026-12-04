import type { Metadata } from 'next'
import Header from '@/components/Header'
import JsonLd from '@/components/JsonLd'
import { legalHtml } from '@/lib/legal'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import Breadcrumb from '@/components/ui/Breadcrumb'
import PageHeader from '@/components/ui/PageHeader'
import { OG_BASE, OG_DEFAULT_IMAGE, SITE_URL } from '@/lib/seo/site'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

const DESCRIPTION =
  'The agreement between you and AvoidXray, and what we do with your data. What we expect from people posting here is in the guidelines.'

export const metadata: Metadata = {
  title: 'Terms and privacy',
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/legal` },
  // Set explicitly: without these the root layout's homepage copy and URL win,
  // so sharing this page previewed as "Browse and share film photography"
  // pointing at the front page.
  openGraph: {
    ...OG_BASE,
    title: 'Terms and privacy – AvoidXray',
    description: DESCRIPTION,
    url: `${SITE_URL}/legal`,
    type: 'article',
      images: [OG_DEFAULT_IMAGE],
    },
  twitter: {
    card: 'summary',
    title: 'Terms and privacy – AvoidXray',
    description: DESCRIPTION,
  },
}

/**
 * The document's headings one level down, under the page's own title.
 *
 * legal.md opens on a "#" title and its two parts are "#" too, so the page
 * rendered three h1s at title size. The file stays as written; the page drops
 * its title line, since PageHeader says it, and moves every heading down one.
 */
function underPageTitle(html: string): string {
  return html
    .replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/, '')
    .replace(/<(\/?)h([1-5])\b/g, (_, slash: string, level: string) => `<${slash}h${Number(level) + 1}`)
}

/**
 * The whole document on one page.
 *
 * One page rather than three: the parts cross-reference each other constantly,
 * and the anchors in the source only work if they share a document. It also
 * means there is one URL to point at from sign-up, which is the page someone
 * has to be able to read before agreeing to it.
 */
export default async function LegalPage() {
  const html = underPageTitle(await legalHtml())

  return (
    <PageShell header={<Header />}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Terms and privacy', path: '/legal' },
        ])}
      />

      <PageMain width="prose">
        <Breadcrumb trail={[{ href: '/', label: 'Home' }]} current="Terms and privacy" />
        {/* The index under the opening lines links the two parts. */}
        <PageHeader title="Terms and privacy" />
        {/*
          Typography is set here rather than in the markdown, so the document
          stays a plain readable file. `scroll-mt` on the headings keeps the
          in-page anchors clear of the sticky header.
        */}
        <article
          className="
            text-neutral-300 leading-relaxed
            [&_h2]:text-2xl [&_h2]:md:text-3xl [&_h2]:font-black [&_h2]:text-white
            [&_h2]:tracking-tight [&_h2]:mt-14 [&_h2]:mb-5 [&_h2]:scroll-mt-24
            [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-white [&_h3]:mt-10 [&_h3]:mb-3 [&_h3]:scroll-mt-24
            [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-white [&_h4]:mt-8 [&_h4]:mb-2 [&_h4]:scroll-mt-24
            [&_p]:my-4
            [&_strong]:text-white [&_strong]:font-semibold
            [&_em]:text-neutral-400
            [&_a]:text-white [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-brand
            [&_ul]:my-4 [&_ul]:space-y-2 [&_ul]:list-disc [&_ul]:pl-6
            [&_ol]:my-4 [&_ol]:space-y-2 [&_ol]:list-decimal [&_ol]:pl-6
            [&_li]:pl-1
            [&_hr]:my-12 [&_hr]:border-neutral-800
            [&_table]:w-full [&_table]:my-6 [&_table]:text-sm [&_table]:border [&_table]:border-neutral-800
            [&_th]:text-left [&_th]:text-white [&_th]:font-semibold [&_th]:p-3
            [&_th]:border-b [&_th]:border-neutral-800 [&_th]:bg-neutral-900
            [&_td]:p-3 [&_td]:align-top [&_td]:border-b [&_td]:border-neutral-900
          "
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </PageMain>

    </PageShell>
  )
}
