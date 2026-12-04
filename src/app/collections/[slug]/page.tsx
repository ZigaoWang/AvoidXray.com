import { cache } from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { prisma } from '@/lib/db'
import Header from '@/components/Header'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import MasonryGrid from '@/components/MasonryGrid'
import JsonLd from '@/components/JsonLd'
import DetailSpecs from '@/components/DetailSpecs'
import SamplePhotosHeader from '@/components/SamplePhotosHeader'
import { textLinkClass } from '@/components/ui/TextLink'
import { pageTitleClass } from '@/components/ui/PageHeader'
import Breadcrumb from '@/components/ui/Breadcrumb'
import { FEED_FIRST_PAGE } from '@/lib/photoFeed'
import { collectionPhotoCounts, collectionPhotoPage } from '@/lib/collections'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { OG_BASE, SITE_URL } from '@/lib/seo/site'

type Params = { params: Promise<{ slug: string }> }

const loadSource = cache((slug: string) => prisma.archiveSource.findUnique({ where: { slug } }))

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const source = await loadSource(slug)
  // The 404 status comes from src/proxy.ts, as on every page with a loading.tsx.
  if (!source) notFound()
  const count = (await collectionPhotoCounts()).get(source.id) ?? 0
  const description = `${count.toLocaleString('en-US')} public domain photographs from ${source.name}. ${source.creditLine.replace(/\.$/, '')}.`
  return {
    title: source.name,
    description,
    openGraph: { ...OG_BASE, title: `${source.name} – AvoidXray`, description, url: `${SITE_URL}/collections/${source.slug}` },
    alternates: { canonical: `${SITE_URL}/collections/${source.slug}` },
  }
}

/**
 * One archive's photographs, in the order they were imported, with its credit
 * and license as the archive asks for them. Each opens the archive photo's
 * own page, which carries the full record.
 */
export default async function CollectionPage({ params }: Params) {
  const { slug } = await params
  const source = await loadSource(slug)
  if (!source) notFound()

  const [photos, counts] = await Promise.all([
    collectionPhotoPage(source.id, { take: FEED_FIRST_PAGE + 1 }),
    collectionPhotoCounts(),
  ])
  const total = counts.get(source.id) ?? 0
  const hasMore = photos.length > FEED_FIRST_PAGE
  const path = `/collections/${source.slug}`

  return (
    <PageShell header={<Header />}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Collections', path: '/collections' },
          { name: source.name, path },
        ])}
      />

      <PageMain>
        <Breadcrumb trail={[{ href: '/', label: 'Home' }, { href: '/collections', label: 'Collections' }]} current={source.name} />

        {/* The catalog's title size, as on a film, camera or lab. */}
        <div className="mb-8 max-w-3xl">
          <h1 className={`${pageTitleClass} break-words leading-tight`}>{source.name}</h1>
          <DetailSpecs
            specs={[
              { label: 'Credit', value: source.creditLine },
              { label: 'License', value: source.license },
              {
                label: 'Archive',
                value: (
                  <a href={source.homepageUrl} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
                    {source.homepageUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ),
              },
            ]}
          />
        </div>

        <SamplePhotosHeader title="Photos" count={total} />

        <MasonryGrid
          initialPhotos={hasMore ? photos.slice(0, FEED_FIRST_PAGE) : photos}
          initialOffset={hasMore ? FEED_FIRST_PAGE : null}
          tab="recent"
          scopeQuery={`&collection=${encodeURIComponent(source.slug)}`}
          likes={false}
          emptyMessage="No photos in this collection yet"
        />
      </PageMain>
    </PageShell>
  )
}
