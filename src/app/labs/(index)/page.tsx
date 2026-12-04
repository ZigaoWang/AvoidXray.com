import { Prisma } from '@prisma/client'
import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Header from '@/components/Header'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import { LabIcon } from '@/components/ui/EmptyState'
import CatalogIndex, { knownValue } from '@/components/CatalogIndex'
import { previewPhotosByGear, groupPreviews, VISIBLE_TO_ANYONE, notHidden } from '@/lib/previewPhotos'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { photoCountsByLab, latestPhotoByGear } from '@/lib/counts'
import { sortCatalog, toCatalogSort } from '@/lib/catalogSort'
import { hiddenUserIds, hiddenFilter } from '@/lib/blocks'
import { applyFacets } from '@/lib/facets'
import { OG_DEFAULT_IMAGE } from '@/lib/seo/site'
import { labPlace } from '@/lib/labFields'
import { labIndex, publicPhotoCounts } from '@/lib/publicCache'

const DESCRIPTION = 'Film labs, with the photos each one developed and scanned.'

export const metadata: Metadata = {
  title: 'Labs',
  description: DESCRIPTION,
  openGraph: {
    title: 'Labs – AvoidXray',
    description: DESCRIPTION,
    url: 'https://avoidxray.com/labs',
    images: [OG_DEFAULT_IMAGE],
  },
  alternates: { canonical: 'https://avoidxray.com/labs' },
}

export const dynamic = 'force-dynamic'

/**
 * Every lab in the catalog, as /cameras lists every camera.
 *
 * No add button in the header: a lab is added where it is needed, from the
 * lab picker on a roll or a photo, so the catalog only holds labs somebody
 * has used.
 */
export default async function LabsPage({
  searchParams,
}: {
  searchParams: Promise<{ country?: string; sort?: string }>
}) {
  const params = await searchParams
  const sort = toCatalogSort(params.sort)

  const session = await getServerSession(authOptions)
  const hidden = await hiddenUserIds((session?.user as { id?: string } | undefined)?.id)

  const { labs: allLabs } = await labIndex()
  const countryOf = (l: (typeof allLabs)[number]) => l.country
  const active = { country: knownValue(params.country, allLabs, countryOf) }
  const facets = applyFacets(allLabs, [{ key: 'country', active: active.country, valueOf: countryOf }])
  const labs = facets.matches
  const ids = labs.map(l => l.id)
  const scope = { ...PUBLIC_PHOTO, ...hiddenFilter(hidden) }

  const [previews, photoCounts, latest] = await Promise.all([
    previewPhotosByGear({
      key: 'labId',
      parents: ids,
      where: Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hidden)}`,
      order: 'random',
    }),
    // Shared between visits for a viewer who has blocked nobody, as on the
    // film and camera indexes.
    hidden.length === 0 ? publicPhotoCounts('lab') : photoCountsByLab(ids, scope),
    sort === 'recent' ? latestPhotoByGear('labId', ids, scope) : undefined,
  ])
  const photosByLab = groupPreviews(previews, 'labId')

  return (
    <PageShell header={<Header />}>
      <PageMain>
        <CatalogIndex
          kind="lab"
          title="Labs"
          // A lab joins the catalog when a photo names it, from Edit details
          // in Your photos, so that is where an empty list sends someone
          // signed in. A visitor has no photos to send them to.
          emptyHint="A lab is listed here once a photo names it."
          emptyAction={session?.user ? { href: '/manage', label: 'Your photos' } : undefined}
          basePath="/labs"
          noun={{ one: 'lab', other: 'labs' }}
          icon={<LabIcon />}
          active={active}
          sort={sort}
          sortParam={params.sort}
          total={allLabs.length}
          items={sortCatalog(labs, sort, photoCounts, latest).map(lab => ({
            id: lab.id,
            href: `/labs/${lab.slug}`,
            gear: lab,
            previews: photosByLab.get(lab.id) ?? [],
            photoCount: photoCounts.get(lab.id) ?? 0,
            extraFact: labPlace(lab) || undefined,
          }))}
          groups={[
            { key: 'country', label: 'Country', values: facets.present.country, counts: facets.counts.country },
          ]}
        />
      </PageMain>
    </PageShell>
  )
}
