/**
 * The name "Download original" saves a photo's original under.
 *
 * The file is stored under a random key, and that key is what the browser
 * saved it as: `1f7ac1d3-….jpg`, one of hundreds alike in a downloads folder.
 * Now it is the name the owner's file had, when the upload recorded it, and
 * for photos uploaded before that was recorded, one built from what is known:
 * the owner, the day it was taken (or uploaded, when that is not set) and the
 * end of the photo's id, so two from the same day do not collide.
 */
export function originalDownloadName(photo: {
  id: string
  username: string
  originalFilename: string | null
  originalKey: string | null
  takenDate: Date | null
  createdAt: Date
}): string {
  const recorded = photo.originalFilename?.trim()
  if (recorded) return recorded

  // A calendar day in UTC, as formatCaptureDate reads a capture date.
  const day = (photo.takenDate ?? photo.createdAt).toISOString().slice(0, 10)
  const extension = photo.originalKey?.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? ''
  return `${photo.username}-${day}-${photo.id.slice(-6)}${extension}`
}
