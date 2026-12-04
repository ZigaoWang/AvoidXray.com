'use client'

import { useEffect, useRef } from 'react'
import { sectionHeadingClass } from '@/components/ui/PageHeader'

/**
 * What replaces an auth form once it has done its job: "Check your email",
 * "Password saved". One shape for every one of them, where each form drew its
 * own.
 *
 * The button that was pressed is gone when this appears, so focus would fall
 * to the page. It moves to the heading instead, which also has it read out.
 */
export default function AuthNotice({
  title,
  children,
  actions,
}: {
  title: string
  children: React.ReactNode
  /** Buttons and links under the message. */
  actions?: React.ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  return (
    <div role="status">
      <h2 ref={heading} tabIndex={-1} className={`mb-2 outline-none ${sectionHeadingClass}`}>{title}</h2>
      <div className="text-neutral-400">{children}</div>
      {actions && <div className="mt-6 space-y-4">{actions}</div>}
    </div>
  )
}
