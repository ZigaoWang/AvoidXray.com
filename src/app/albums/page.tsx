import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/db'
import { previewPhotosByAlbum, groupPreviews, ANY_PHOTO } from '@/lib/previewPhotos'
import Header from '@/components/Header'
import PageHeader from '@/components/ui/PageHeader'
import type { Metadata } from 'next'
import AlbumActions from '@/components/AlbumActions'
import AlbumCard from '@/components/AlbumCard'
import EmptyState, { AlbumIcon } from '@/components/ui/EmptyState'
import Badge from '@/components/ui/Badge'
import { ButtonLink } from '@/components/ui/Button'
import UnderlineTabs from '@/components/ui/UnderlineTabs'
import { loginHref } from '@/lib/loginHref'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'

export const metadata: Metadata = {
  title: 'Your albums',
  description: 'Organize your photos into albums.',
  // Auth-gated: redirects to /login for anyone else, so there is nothing here
  // worth indexing.
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function MyAlbumsPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    redirect(loginHref('/albums'))
  }

  const userId = (session.user as { id: string }).id

  const albums = await prisma.collection.findMany({
    where: { userId },
    include: {
      _count: { select: { photos: true } }
    },
    orderBy: { createdAt: 'desc' }
  })

  // No visibility filter: this is the owner looking at their own albums,
  // where their own private and unfinished photos belong.
  const photosByAlbum = groupPreviews(
    await previewPhotosByAlbum({ albumIds: albums.map((a) => a.id), where: ANY_PHOTO }),
    'collectionId'
  )

  return (
    <PageShell header={<Header />}>
      <PageMain>
        {/* The same header and tabs as /manage, so photos and albums read as
            two views of one area. With no albums the empty state offers the
            same button, so the header leaves it out: one way in per screen. */}
        <PageHeader
          title="Your albums"
          action={albums.length > 0 ? <ButtonLink href="/albums/create">New album</ButtonLink> : undefined}
        />

        <UnderlineTabs
          label="Your photos and albums"
          tabs={[
            { href: '/manage', label: 'Photos', current: false },
            { href: '/albums', label: 'Albums', current: true },
          ]}
        />

        {albums.length === 0 ? (
          <EmptyState
            icon={<AlbumIcon />}
            message="No albums yet"
            action={{ href: '/albums/create', label: 'New album' }}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {albums.map((album, cardIndex) => (
              <AlbumCard
                key={album.id}
                album={album}
                previews={photosByAlbum.get(album.id) ?? []}
                photoCount={album._count.photos}
                cardIndex={cardIndex}
                // Only the exception is marked. Public is what an album is
                // expected to be once it is shared.
                badge={album.public ? undefined : <Badge>Private</Badge>}
                actions={<AlbumActions albumId={album.id} albumName={album.name} isPublic={album.public} />}
              />
            ))}
          </div>
        )}
      </PageMain>
    </PageShell>
  )
}
