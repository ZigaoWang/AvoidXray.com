import { plural } from '@/lib/plural'

/**
 * What the upload page says and where it goes, kept apart from the page so
 * it can be tested. No 'use client' and nothing that needs a browser.
 */

/** HEIC has no reliable MIME type from a file picker, so it is known by name as well. */
function looksLikeImage(file: { name: string; type: string }): boolean {
  if (file.type.startsWith('image/')) return true
  const name = file.name.toLowerCase()
  return name.endsWith('.heic') || name.endsWith('.heif')
}

/** The files that can be uploaded, and the ones that cannot, in the order given. */
export function splitImageFiles<T extends { name: string; type: string }>(files: T[]): { images: T[]; skipped: T[] } {
  const images: T[] = []
  const skipped: T[] = []
  for (const file of files) (looksLikeImage(file) ? images : skipped).push(file)
  return { images, skipped }
}

/** How many skipped files are named before the rest are counted. */
const NAMED = 3

/** One sentence for the files that were left out, or null when none were. */
export function skippedFilesMessage(names: string[]): string | null {
  if (names.length === 0) return null
  if (names.length === 1) return `${names[0]} was skipped. Only photos can be uploaded.`
  const named = names.slice(0, NAMED).join(', ')
  const rest = names.length - NAMED
  const list = rest > 0 ? `${named} and ${rest} more` : named
  return `${names.length} files were skipped: ${list}. Only photos can be uploaded.`
}

/**
 * Where the photos of a finished publish went: the one decision the landing
 * page and the confirmation are both read from, so they cannot disagree.
 *
 * - An album the person chose is what they asked for, so it comes first,
 *   whether or not the upload also became a roll.
 * - Otherwise the roll, when one was made.
 * - Otherwise the photographer's page.
 */
export type PublishPlace =
  | { kind: 'album'; id: string; name: string; rollMade: boolean }
  | { kind: 'roll'; id: string }
  | { kind: 'profile'; username: string }
  | { kind: 'nowhere' }

export function publishPlace({ rollId, album, username }: {
  rollId?: string | null
  /** The album the photos were added to, when that step was asked for and worked. */
  album?: { id: string; name: string } | null
  username?: string | null
}): PublishPlace {
  if (album) return { kind: 'album', id: album.id, name: album.name, rollMade: Boolean(rollId) }
  if (rollId) return { kind: 'roll', id: rollId }
  if (username) return { kind: 'profile', username }
  return { kind: 'nowhere' }
}

/**
 * The page that shows what was published. The photographer's page is asked
 * for newest first, because its default order is random and the new photos
 * could be anywhere in it.
 */
export function publishDestination(place: PublishPlace): string {
  if (place.kind === 'album') return `/albums/${place.id}`
  if (place.kind === 'roll') return `/rolls/${place.id}`
  if (place.kind === 'profile') return `/${place.username}?sort=recent`
  return '/'
}

/**
 * " to the album Lisbon", " as a new roll", " to your profile".
 *
 * With an album the roll is mentioned too: the page landed on is the album,
 * and nothing there says the same photos are now also a roll.
 */
function placePhrase(place: PublishPlace, own: boolean): string {
  if (place.kind === 'album') return ` to the album${place.name ? ` ${place.name}` : ''}${place.rollMade ? ' and as a new roll' : ''}`
  if (place.kind === 'roll') return ' as a new roll'
  if (place.kind === 'profile') return own ? ' to your profile' : ` to @${place.username}`
  return ''
}

/**
 * The confirmation shown on the page a publish lands on. It always names
 * where the photos went.
 *
 * `waiting` are the photos sent for review, which are published but not
 * public, so they are not counted as if they were. `privateCount` is how many
 * of the rest publish as private. `own` is false when an admin uploads for
 * another account, whose Your photos is not the admin's.
 */
export function publishedMessage({ total, waiting, privateCount, own, place }: {
  total: number
  waiting: number
  privateCount: number
  own: boolean
  place: PublishPlace
}): string {
  const live = total - waiting
  const to = placePhrase(place, own)
  if (live <= 0) {
    return `${plural(total, 'photo')} sent${to}, waiting for review. You will get a notification when an admin decides.`
  }
  const review = waiting > 0 ? `, ${waiting} waiting for review` : ''
  if (privateCount <= 0) return `${plural(live, 'photo')} published${to}${review}`
  if (privateCount >= live) {
    const where = own ? ` Only you can see ${live === 1 ? 'it' : 'them'}, in Your photos.` : ''
    return `${plural(live, 'private photo')} published${to}${review}.${where}`
  }
  const where = own ? ` The private ${privateCount === 1 ? 'one is' : 'ones are'} in Your photos.` : ''
  return `${plural(live, 'photo')} published${to}, ${privateCount} of them private${review}.${where}`
}

/** The details panel's title: one photo is not a roll. */
export function detailsTitle(count: number): string {
  return count === 1 ? 'Photo details' : 'Roll details'
}
