import { permanentRedirect } from 'next/navigation'

/** Merged into Traffic, as its Visitors tab. Kept so old links still land. */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days } = await searchParams
  permanentRedirect(days ? `/admin/traffic?days=${encodeURIComponent(days)}` : '/admin/traffic')
}
