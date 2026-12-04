import { Prisma } from '@prisma/client'
import { previewPhotosByGear, groupPreviews, VISIBLE_TO_ANYONE, notHidden } from '@/lib/previewPhotos'
import Header from '@/components/Header'
import AddCatalogButton from '@/components/AddCatalogButton'
import type { Metadata } from 'next'
import { canonicalCameraPath } from '@/lib/seo/resolve'
import { PUBLIC_PHOTO } from '@/lib/photoVisibility'
import { photoCountsByCamera, latestPhotoByGear } from '@/lib/counts'
import { sortCatalog, toCatalogSort } from '@/lib/catalogSort'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { hiddenUserIds, hiddenFilter } from '@/lib/blocks'
import { applyFacets } from '@/lib/facets'
import { CameraIcon } from '@/components/ui/EmptyState'
import { FORMATS } from '@/lib/constants'
import { toBodyType, BODY_TYPES, BODY_TYPE_LABELS } from '@/lib/cameraFields'
import { OG_DEFAULT_IMAGE } from '@/lib/seo/site'
import { cameraIndex, publicPhotoCounts } from '@/lib/publicCache'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import CatalogIndex, { knownValue } from '@/components/CatalogIndex'

const DESCRIPTION = 'Sample photos from SLRs, rangefinders, point-and-shoots, disposables and other film cameras, uploaded by the photographers who shot them.'

export const metadata: Metadata = {
  title: 'Cameras',
  description: DESCRIPTION,
  openGraph: {
    title: 'Cameras – AvoidXray',
    description: DESCRIPTION,
    url: 'https://avoidxray.com/cameras',
    images: [OG_DEFAULT_IMAGE],
  },
  alternates: {
    canonical: 'https://avoidxray.com/cameras',
  },
}

export const dynamic = 'force-dynamic'

export default async function CamerasPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; format?: string; brand?: string; sort?: string }>
}) {
  const params = await searchParams
  const sort = toCatalogSort(params.sort)

  // The block rule, as on the film index.
  const session = await getServerSession(authOptions)
  const hidden = await hiddenUserIds((session?.user as { id?: string } | undefined)?.id)

  // The whole catalog, once, shared between visits (see publicCache), for the
  // reason the film index gives.
  const { cameras: allCameras, brands } = await cameraIndex()
  const brandById = new Map(brands.map(b => [b.id, b]))

  const valueOf = {
    type: (c: (typeof allCameras)[number]) => c.bodyType,
    format: (c: (typeof allCameras)[number]) => c.format,
    // A Brand slug through the relation, the same source the film index uses.
    brand: (c: (typeof allCameras)[number]) => (c.brandId ? brandById.get(c.brandId)?.slug : null),
  }
  const active = {
    type: knownValue(toBodyType(params.type ?? null), allCameras, valueOf.type),
    format: knownValue(params.format, allCameras, valueOf.format),
    brand: knownValue(params.brand, allCameras, valueOf.brand),
  }
  const facets = applyFacets(allCameras, (Object.keys(valueOf) as Array<keyof typeof valueOf>).map(key => ({
    key,
    active: active[key],
    valueOf: valueOf[key],
  })))
  const cameras = facets.matches
  const ids = cameras.map(c => c.id)

  const [previews, photoCounts, latest] = await Promise.all([
    previewPhotosByGear({
      key: 'cameraId',
      parents: ids,
      where: Prisma.sql`${VISIBLE_TO_ANYONE} ${notHidden(hidden)}`,
      order: 'random',
    }),
    hidden.length === 0
      ? publicPhotoCounts('camera')
      : photoCountsByCamera(ids, { ...PUBLIC_PHOTO, ...hiddenFilter(hidden) }),
    sort === 'recent'
      ? latestPhotoByGear('cameraId', ids, { ...PUBLIC_PHOTO, ...hiddenFilter(hidden) })
      : undefined,
  ])
  const photosByCamera = groupPreviews(previews, 'cameraId')

  return (
    <PageShell header={<Header />}>
      <PageMain>
        <CatalogIndex
          kind="camera"
          title="Cameras"
          action={<AddCatalogButton type="camera" />}
          basePath="/cameras"
          noun={{ one: 'camera', other: 'cameras' }}
          icon={<CameraIcon />}
          active={active}
          sort={sort}
          sortParam={params.sort}
          total={allCameras.length}
          items={sortCatalog(cameras, sort, photoCounts, latest).map(camera => ({
            id: camera.id,
            href: canonicalCameraPath(camera),
            gear: camera,
            previews: photosByCamera.get(camera.id) ?? [],
            photoCount: photoCounts.get(camera.id) ?? 0,
          }))}
          groups={[
            {
              key: 'type',
              label: 'Type',
              values: BODY_TYPES.filter(v => facets.present.type.includes(v)),
              counts: facets.counts.type,
              labels: BODY_TYPE_LABELS,
            },
            {
              key: 'format',
              label: 'Format',
              values: FORMATS.filter(v => facets.present.format.includes(v)),
              counts: facets.counts.format,
            },
            {
              key: 'brand',
              label: 'Brand',
              values: facets.present.brand,
              counts: facets.counts.brand,
              labels: Object.fromEntries(brands.map(b => [b.slug, b.name])),
            },
          ]}
        />
      </PageMain>
    </PageShell>
  )
}
