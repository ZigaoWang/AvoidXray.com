import { permanentRedirect } from 'next/navigation'

/** Merged into Traffic, as its Access log tab. Kept so old links still land. */
export default function PopularPage() {
  permanentRedirect('/admin/traffic?view=log')
}
