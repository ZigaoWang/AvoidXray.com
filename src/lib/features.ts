/**
 * Features that are on for some accounts while they are being built.
 *
 * The library is off for every account: the site went back to its community
 * pages (see docs/community-reset.md), and the library's own code is removed
 * in the steps that follow. The gate stays until then so nothing reaches it.
 *
 * Decided on the server from the account, never from anything the browser
 * sends, and checked by every route and page that belongs to the feature: a
 * hidden link is not a gate.
 */
export type Feature = 'library'

/** The account fields a decision reads. */
export interface FeatureViewer {
  isAdmin: boolean
  libraryBeta: boolean
}

/** What to select on an account to decide its features. */
export const FEATURE_FIELDS = { isAdmin: true, libraryBeta: true } as const

export function hasFeature(viewer: FeatureViewer | null | undefined, feature: Feature): boolean {
  switch (feature) {
    case 'library': return false
  }
}
