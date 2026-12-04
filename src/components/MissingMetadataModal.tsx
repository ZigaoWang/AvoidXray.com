'use client'
import { useRef } from 'react'
import Button from '@/components/ui/Button'
import Modal, { ModalFooter } from '@/components/ui/Modal'

/**
 * The prompt between "photos uploaded" and "photos published" when the camera
 * or film is blank.
 *
 * The counts and two choices. It used to argue the case as well ("it's how
 * people find your photos"), which the page had already made twice by then.
 * Skipping still works, because a thrifted camera with half a roll already in
 * it is a real situation.
 *
 * It says how many photos it is talking about, because it can be talking
 * about three of twelve.
 */
type Props = {
  /**
   * How many of the photos about to publish have no camera and no film,
   * counted per photo rather than from the roll's details: someone who tagged
   * each photo by hand has picked a camera, and was being told they had not.
   */
  missing: { camera: number; film: number; total: number }
  onContinue: () => void
  onCancel: () => void
  /**
   * The button that goes back to add what is missing. Defaults to `onCancel`;
   * a caller that can take the reader to the empty field does that here.
   */
  onAdd?: () => void
}

/** "3 of 12 photos have no camera", and the two ends of that range. */
function shortfall(count: number, total: number, field: string): string {
  if (count === total) {
    return total === 1 ? `This photo has no ${field}` : `None of these ${total} photos have a ${field}`
  }
  return `${count} of ${total} ${total === 1 ? 'photo has' : 'photos have'} no ${field}`
}

export default function MissingMetadataModal({ missing, onContinue, onCancel, onAdd = onCancel }: Props) {
  const lines = [
    missing.camera > 0 ? shortfall(missing.camera, missing.total, 'camera') : null,
    missing.film > 0 ? shortfall(missing.film, missing.total, 'film') : null,
  ].filter(Boolean)
  const both = missing.camera > 0 && missing.film > 0
  const addRef = useRef<HTMLButtonElement>(null)

  // The parent mounts this only when it is needed, so it is open whenever it
  // renders. Escape and the backdrop go back to the form rather than
  // publishing: this appears in the middle of an upload, and a prompt dismissed
  // in a hurry should leave the photos unpublished rather than commit them with
  // the field still blank. Focus starts on the way back for the same reason,
  // and it is the action this dialog wants, so it takes the action's place.
  return (
    // md, and labels that do not break: at sm the two buttons shared 352px
    // and "Add camera and film" wrapped onto a second line.
    <Modal open onClose={onCancel} title="What did you shoot this on?" size="md" initialFocus={addRef}>
      <p className="p-4 text-sm leading-relaxed text-neutral-300">{lines.join('. ')}.</p>
      <ModalFooter stack>
        <Button variant="secondary" className="whitespace-nowrap" onClick={onContinue}>
          Publish without {both ? 'them' : 'it'}
        </Button>
        <Button ref={addRef} className="whitespace-nowrap" onClick={onAdd}>
          Add {both ? 'camera and film' : missing.camera > 0 ? 'camera' : 'film'}
        </Button>
      </ModalFooter>
    </Modal>
  )
}
