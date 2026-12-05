import Link from 'next/link'
import Image from 'next/image'
import type { ReactNode } from 'react'
import type { PreviewPhoto } from '@/lib/previewPhotos'
import { blurPlaceholder, BLUR_SIZE, CARD_PREVIEW_BLUR_COUNT } from '@/lib/blurhash'
import { PhotoIcon } from '@/components/ui/EmptyState'
import Avatar from '@/components/ui/Avatar'
import { plural } from '@/lib/plural'

/** How many frames the strip across the top of a card shows. */
const PREVIEW_TILES = 4

/**
 * An album in a grid of them, and a roll on a profile's Rolls tab, which is
 * the same card pointed elsewhere.
 *
 * There were two copies of this — /discover/albums and /albums — that had
 * already drifted: one gave its preview tiles descriptive alt text and the
 * other an empty string, one budgeted its blur placeholders and the other
 * decoded four per card however long the page was. Search needed a third.
 *
 * The parts that genuinely differ between surfaces are the parts passed in:
 * the visibility badge belongs only where you are looking at your own albums,
 * the byline only where the album is somebody else's, and the three-dot menu
 * only where you can act on it.
 */
export default function AlbumCard({
  album,
  previews,
  photoCount,
  cardIndex,
  as: Heading = 'h2',
  badge,
  byline,
  actions,
  href,
  tileAlt,
  countLabel,
}: {
  album: { id: string; name: string; description?: string | null }
  previews: PreviewPhoto[]
  photoCount: number
  /** Position in its grid, which is what the blur budget is spent by. */
  cardIndex: number
  /** The heading level this sits at on the page using it. */
  as?: 'h2' | 'h3'
  /** Public / Private, on the surfaces where the reader set it. */
  badge?: ReactNode
  /** Who made it, on the surfaces showing other people's albums. */
  byline?: ReactNode
  /** The menu, on the surfaces where the reader owns it. */
  actions?: ReactNode
  /** Where it links, when it is not an album. */
  href?: string
  /** The preview tiles' alt text, when it is not an album. */
  tileAlt?: string
  /** The count's wording, when it is not "N photos". */
  countLabel?: string
}) {
  const tiles = previews.slice(0, PREVIEW_TILES)
  const count = countLabel ?? plural(photoCount, 'photo')

  return (
    <div className="group relative overflow-hidden border border-neutral-800 bg-neutral-900 transition-colors hover:border-brand">
      {/* Named directly, since the tiles' alt text is kept for image search
          and would otherwise be read as the link's name four times. */}
      <Link
        href={href ?? `/albums/${album.id}`}
        aria-label={`${album.name}, ${count}`}
      >
        <div className="grid grid-cols-4 gap-px bg-neutral-800">
          {tiles.map((photo, previewIndex) => (
            <div key={photo.id} className="relative aspect-square bg-neutral-900">
              <Image unoptimized
                src={photo.thumbnailPath}
                alt={tileAlt ?? `Film photograph from the album ${album.name}`}
                fill
                className="object-cover"
                sizes="100px"
                {...blurPlaceholder(
                  photo.blurHash,
                  cardIndex * PREVIEW_TILES + previewIndex,
                  CARD_PREVIEW_BLUR_COUNT,
                  BLUR_SIZE.tile
                )}
              />
            </div>
          ))}
          {/* Blank tiles for the rest of the row, so an album with one photo
              is the same height in the grid as one with forty. */}
          {Array.from({ length: Math.max(0, PREVIEW_TILES - tiles.length) }).map((_, i) => (
            <div
              key={i}
              className="flex aspect-square items-center justify-center bg-neutral-900 text-neutral-700"
            >
              <PhotoIcon size={6} />
            </div>
          ))}
        </div>

        <div className={`p-4 ${byline ? 'pb-2' : ''}`}>
          <div className="flex items-center gap-2">
            {/* Two lines, as a film or camera card's name gets: a roll's
                "Kodak Vision3 250D · Canon AE-1 Program" lost the camera,
                half of what the card says, when cut to one. */}
            <Heading className="line-clamp-2 min-w-0 break-words text-lg font-bold transition-colors group-hover:text-brand">
              {album.name}
            </Heading>
            {badge}
          </div>
          {album.description && (
            <p className="mt-1 truncate text-sm text-neutral-500">{album.description}</p>
          )}
          <p className="mt-1 text-sm text-neutral-500">{count}</p>
        </div>
      </Link>

      {byline}
      {actions}
    </div>
  )
}

/**
 * The photographer's name under a card, linked to their profile.
 *
 * Its own export rather than markup repeated at each call site, for the same
 * reason as the card: the two that existed had already drifted to different
 * avatar sizes.
 */
export function AlbumByline({
  user,
}: {
  user: { username: string; name: string | null; avatar: string | null }
}) {
  return (
    <Link
      href={`/${user.username}`}
      className="flex items-center gap-2 px-4 pb-4 transition-opacity hover:opacity-80"
    >
      {/* The same size as the byline on the album's own page. */}
      <Avatar src={user.avatar} name={user.name || user.username} size={24} />
      <span className="text-sm text-neutral-400 transition-colors hover:text-white">
        @{user.username}
      </span>
    </Link>
  )
}
