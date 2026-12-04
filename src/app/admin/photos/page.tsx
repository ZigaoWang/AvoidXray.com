import ResourceTable from '../ResourceTable'

/**
 * Unfinished uploads and private photos are invisible everywhere else on the
 * site, so the one place an admin can see them offers them as presets rather
 * than making someone guess a query. The overview links to each.
 */
const FILTERS = [
  { value: 'unpublished', label: 'Not finished' },
  { value: 'private', label: 'Private' },
] as const

export default function Page() {
  return <ResourceTable resource="photos" filters={FILTERS} />
}
