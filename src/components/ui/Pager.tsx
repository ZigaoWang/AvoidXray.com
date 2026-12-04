import Button, { ButtonLink } from './Button'

/**
 * Previous and Next under a paged list, with where you are between them.
 *
 * Links rather than buttons, so every page is a URL that can be shared,
 * reloaded and crawled.
 */
export default function Pager({
  page,
  lastPage,
  hasNext,
  hrefFor,
  onPage,
  busy = false,
  className = 'mt-8',
}: {
  page: number
  className?: string
} & (
  | { lastPage: number; hasNext?: never }
  /**
   * A list paged by cursor, which knows only whether there is a next page:
   * it reads "Page 3" with no total.
   */
  | { hasNext: boolean; lastPage?: never }
) & (
  /** Pages that live in the URL: links, so a page can be shared and reloaded. */
  | { hrefFor: (page: number) => string; onPage?: never; busy?: never }
  /** Pages kept in a client table's state, such as the admin tables. */
  | { onPage: (page: number) => void; hrefFor?: never; busy?: boolean }
)) {
  const more = lastPage === undefined ? Boolean(hasNext) : page < lastPage
  if (page <= 1 && !more) return null
  const step = (to: number, label: string) => hrefFor
    ? <ButtonLink href={hrefFor(to)} variant="outline" size="sm">{label}</ButtonLink>
    : <Button variant="outline" size="sm" disabled={busy} onClick={() => onPage!(to)}>{label}</Button>
  return (
    <nav className={`${className} flex items-center justify-between`} aria-label="Pagination">
      <p className="text-xs tabular-nums text-neutral-500">Page {page}{lastPage === undefined ? '' : ` of ${lastPage}`}</p>
      <div className="flex gap-2">
        {page > 1 && step(page - 1, 'Previous')}
        {more && step(page + 1, 'Next')}
      </div>
    </nav>
  )
}
