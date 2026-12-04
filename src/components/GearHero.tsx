import type { ReactNode } from 'react'
import Image from 'next/image'
import type { NamedEntity } from '@/lib/seo/alt'
import type { CatalogRecord } from '@/lib/catalogForm'
import GearIdentity from '@/components/GearIdentity'
import SpecChip from '@/components/SpecChip'
import CollapsibleProse from '@/components/CollapsibleProse'
import DetailSpecs from '@/components/DetailSpecs'
import SuggestEditButton from '@/components/SuggestEditButton'

/**
 * The panel at the top of a film, camera or lab page: the product shot, the
 * name, the chips, the writing, the facts table and Suggest edit.
 *
 * The three pages wrote this out by hand and had drifted: Suggest edit was a
 * full-width button on two and capped on the third, two printed "No
 * description yet." over a generated sentence while the lab printed nothing,
 * and each counted its photos here as well as over the photos themselves.
 */
export default function GearHero({
  image,
  gear,
  chips,
  summary,
  paragraphs,
  specs,
  suggestEdit,
}: {
  /**
   * The product shot column. Left out for a lab, which has no product to
   * photograph, so its panel is the text column alone.
   */
  image?: { src: string | null; alt: string; placeholder: ReactNode }
  gear: NamedEntity
  /** `label` only where the value does not say what it is ("Balance Daylight"). */
  chips: Array<{ label?: string; value: string }>
  /**
   * The first sentence of the description, or, where there is none, a
   * sentence built from the record's own fields. Never stand-in copy.
   */
  summary: string | null
  /** The rest of the description. */
  paragraphs: string[]
  specs: Array<{ label: string; value: ReactNode }>
  suggestEdit: {
    type: 'camera' | 'filmstock' | 'lab'
    record: CatalogRecord
    currentImage: string | null
  }
}) {
  return (
    <div className="mb-8 overflow-hidden border border-neutral-800 bg-gradient-to-br from-neutral-900 to-neutral-950">
      <div className="flex flex-col md:flex-row">
        {image && (
          <div className="flex min-h-[200px] w-full items-center justify-center bg-neutral-900/50 p-6 md:w-2/5 md:p-0 lg:w-1/3">
            {image.src ? (
              <div className="relative h-full min-h-[200px] w-full">
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  className="object-contain"
                  priority
                  sizes="(max-width: 768px) 100vw, (max-width: 1024px) 40vw, (max-width: 1280px) 33vw, 410px"
                />
              </div>
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center text-neutral-700">
                {image.placeholder}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-1 flex-col justify-between p-6 md:p-8">
          <div>
            <GearIdentity as="h1" variant="hero" gear={gear} />

            {chips.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {chips.map(chip => (
                  <SpecChip key={chip.value} label={chip.label}>{chip.value}</SpecChip>
                ))}
              </div>
            )}

            {/* The summary answers "what is this" for someone who has never
                heard of it, which is also why the metadata and link previews
                use it. The rest of the description follows. */}
            {summary && <p className="mb-3 text-base leading-relaxed text-neutral-200">{summary}</p>}
            {paragraphs.length > 0 && <CollapsibleProse paragraphs={paragraphs} />}

            <DetailSpecs specs={specs} />
          </div>

          <div className="mt-6">
            <SuggestEditButton {...suggestEdit} />
          </div>
        </div>
      </div>
    </div>
  )
}
