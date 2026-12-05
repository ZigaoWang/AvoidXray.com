'use client'

import { useState } from 'react'
import Image, { type ImageProps } from 'next/image'
import { sunkenSurface } from './surface'

/**
 * A small picture that turns into a plain sunken block when its file fails to
 * load, instead of the browser's broken image glyph. The block takes the
 * image's own class, so it keeps the same box.
 */
export default function ThumbImage({ className = '', ...props }: ImageProps) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span aria-hidden className={`block ${sunkenSurface} ${className}`} />
  // eslint-disable-next-line jsx-a11y/alt-text -- alt is passed through in props.
  return <Image {...props} className={className} onError={() => setFailed(true)} />
}
