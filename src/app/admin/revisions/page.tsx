import RevisionQueue from './RevisionQueue'
import PageHeader from '@/components/ui/PageHeader'

export default function Page() {
  return (
    <div>
      <PageHeader title="Proposed changes" description="Edits to cameras, films and labs from contributors and automated passes. Your own edits apply at once." />
      <RevisionQueue />
    </div>
  )
}
