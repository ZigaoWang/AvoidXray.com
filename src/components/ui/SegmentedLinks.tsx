import Link from 'next/link'
import { focusRingInset } from './focus'
import { SEGMENT_FRAME } from './SegmentedButtons'

/**
 * A row of mutually exclusive choices that live in the URL, inside one border.
 *
 * The control the catalog indexes sort with and the gear pages order their
 * sample photos with, so a sort looks and behaves the same wherever it is.
 * Links, not buttons: the choice belongs in the address so it survives a
 * reload and can be shared.
 */
export default function SegmentedLinks({
  label,
  options,
  active,
  hrefFor,
  scroll = true,
  className = '',
}: {
  /** Names the group to assistive technology. */
  label: string
  options: readonly { value: string; label: string }[]
  active: string
  hrefFor: (value: string) => string
  /**
   * Off where the control sits partway down a page. Choosing an order for the
   * photos below a film's description should not throw the reader back to
   * the top of the page to find them again.
   */
  scroll?: boolean
  className?: string
}) {
  return (
    // The height on the group rather than on each link: a border outside the
    // link made the control two pixels taller than the Filters button and the chips
    // it shares a row with. The frame is an inset outline rather than a
    // border, which took two pixels from every link inside it (42px under a
    // finger); an outline takes no room.
    <div className={`inline-flex h-9 pointer-coarse:h-11 ${SEGMENT_FRAME} ${className}`.trim()} role="group" aria-label={label}>
      {options.map(option => {
        const isActive = option.value === active
        return (
          <Link
            key={option.value}
            href={hrefFor(option.value)}
            scroll={scroll}
            aria-current={isActive ? 'true' : undefined}
            // nowrap: in a narrow row "Most photographed" broke over two
            // lines and "A–Z" split in half.
            className={`inline-flex h-full items-center whitespace-nowrap px-3 text-[13px] transition-colors ${focusRingInset} ${
              isActive ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white active:bg-neutral-900 active:text-white'
            }`}
          >
            {option.label}
          </Link>
        )
      })}
    </div>
  )
}
