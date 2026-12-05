# AvoidXray UI rules

One rulebook for every page. A page that breaks a rule is a bug. The shared
components live in `src/components/ui` and `src/components`; never write a
second version of one, extend the shared one.

## Who we design for

Someone who has never seen the site, on a phone, who will not read
instructions. If a screen needs a sentence to explain how to use it, fix the
screen and delete the sentence.

## Page frame

- Every page is `PageShell` around `PageMain` (widths `wide`, `prose`, `form`,
  `narrow`). Sections and skeletons that need the column outside `PageMain`
  use `pageColumnClass(width)` and `pagePaddingClass`. No hand-written
  `max-w-* mx-auto px-*` wrappers.
- The page title is `PageHeader`. Sections inside a page are `SectionHeader`.
  The small uppercase eyebrow is only for a label above a value, never a
  section title. One exception: the card titles in the photo page's sidebar
  ("Details", "Albums", "Comments") keep the eyebrow.
- Detail and form pages (a photo's edit page, an album, a roll, a collection,
  a film, a camera, a lab) show where you are with `Breadcrumb`. No
  hand-made "← Back" links. Every trail starts at Home. A breadcrumb is one
  line: long steps truncate rather than wrap, and on a phone the current page
  is left out because the title follows directly under it, so a trail that
  would be a lone "Home" there is not drawn on a phone. Top-level pages
  (Films, Guidelines, Terms and privacy) have no breadcrumb.
- One flow keeps one width from its first page to its last.

## Actions

- One primary (red) button per screen. Everything else is `outline`,
  `secondary` or `ghost`. The header's own button (Upload when signed in,
  Join when signed out) is the site's standing action and does not count.
- A page's main "new thing" button goes in `PageHeader`'s `action` slot.
- A form has one Save. It is disabled until something changed, shows a busy
  label while saving, toasts on success, and the page warns before leaving
  with unsaved changes. Busy state clears only on failure, so a second tap
  cannot resubmit while the next page loads.
- A submit button is never disabled without a visible reason. Validate on
  press and say what is missing next to the field.
- Where the submit goes: a narrow single-purpose form (sign in, create
  account, the password pages, finding a message by its reference) has a
  full-width submit (`fullWidth`). A form on a page (Settings, feedback, a
  photo's edit page) has its submit on the left, as wide as its label on
  desktop and full width on a phone (`fullWidth="phone"`). No hand-written
  `w-full sm:w-auto`.
- Anything that deletes or cannot be undone goes through `ConfirmDialog`,
  whose confirm button names the action ("Delete 3 photos"). No in-place
  relabeling, no `window.confirm`.
- Dialog buttons: Cancel on the left, the action on the right (`ModalFooter`).
- A menu with one item is a button.
- Red is for the primary action, the current tab and the current nav item.
  Hover is neutral everywhere else: a card or a linked row takes
  `cardHover` (lighter border, a step up in fill, title stays white).
- Follow is `primary` on a profile header and `quiet` (outline) in an
  owner row on an album, a roll or a photo.

## Photos in grids

- A tap on a photo opens it, in the same tab.
- Selecting is separate: a checkbox in the tile's top left corner, shown on
  hover with a mouse and always on touch screens. Once anything is selected,
  a tap anywhere on a tile toggles it, shift-click takes a run, and the
  `SelectionBar` appears with the actions and "Clear". Escape clears.
- Photos are shown whole (`object-contain` on a tile, masonry on public
  walls). Never cropped.
- Selectable grids use `SelectableTile` in `TILE_GRID`.
- Only the exception is marked on a tile. In an owner's grid that is
  "Private", "Not finished" or "Waiting for review". Public is never marked.

## Status and badges

- Sentence case. No uppercase status text on tiles, cards, tables or pages.
  Sentence case is for status, badges, labels and body copy. Button labels
  are uppercase: that is the brand, drawn once in `Button`.
- Color carries meaning only with words or an icon beside it.

## Filters and sorting

- Above a grid there is one toolbar, `GridToolbar`: search, the result
  count, the sort and Filters, always in that order. On desktop it is one
  row. On a phone it is at most two rows (the search, then the count, the
  sort and Filters), and the sort is a select. Every filter other than the
  sort sits behind its one "Filters" control, laid out with `FilterGroups`,
  on desktop and phone alike.
- An applied filter shows as a removable chip (the `BrowseFilters` chip),
  with "Clear filters" when there is more than one.
- Related gear links (the cameras a film was shot with, the films a camera
  used) are bordered boxes under their own heading, drawn by `GearLinks`.
- A filtered view with no results keeps its filter bar and says
  "Nothing matches" with "Clear filters". It never looks like an empty
  account.

## States

- Loading: a skeleton shaped like the content. No bare "Loading…" text on a
  page.
- A dialog loaded on first open (`next/dynamic`, `React.lazy`) sits in its
  own `<Suspense fallback={null}>`. Without one, loading its code suspends
  the page's boundary: the page vanishes behind its skeleton and focus is
  lost.
- Empty: `EmptyState` with one action that helps. The block (a solid
  hairline box, no fill) when the empty state is the whole section; `inline`
  (one gray sentence) inside a panel or dialog that already has a border.
  A dashed border means "drop files here" and nothing else.
- Failed load: `SectionError` with Retry. A failure never renders as an empty
  state or an empty picker.
- Every request checks the response and shows the server's message.
- Dates come from `src/lib/formatDate` and name the day in UTC, so a date
  drawn on the server and again in the browser is the same day. A plain day
  ("2026-09-03") is passed as it is; an exact time in a hover title is
  `formatDateTime`, which says UTC. No `toLocaleDateString` on a page.

## Errors and feedback

- A field's error goes under that field (`FieldError`, `aria-invalid`).
- A form-level error goes in an `Alert` above the submit button.
- A toast reports an outcome that has no form on screen. Error toasts stay
  until dismissed.
- Limits are enforced as you type (`maxLength`, a counter near the limit),
  not after Save.

## Forms

- Every field has a visible `FieldLabel`. Hints use `FieldHint`. Placeholders
  are examples, never the label.
- A required field is marked with `FieldLabel`'s `required` (a red
  asterisk); a field that may be left empty with its `optional`, which
  writes "(optional)". Never typed by hand.
- Visibility is always `VisibilityToggle`, labeled "Who can see this".
- New film, camera or lab from a picker is always `useAddCatalogItem`.
- Inputs set the right `type`, `inputMode`, `autoComplete` and
  `autoCapitalize`.

## Phone

- Every control is at least 44px tall on touch screens. This is set once in
  the shared components (`Button`, `Field`, `FilterPill`, `SegmentedButtons`,
  `SegmentedLinks`, `Pager`, `OverflowMenu`, `Combobox` rows, tile corner
  controls), not per page. A text link that stands alone ("Forgot your password?",
  "See all") takes `touchLink`; a link inside a sentence stays inline.
  One exception: the related gear boxes (`GearLinks`) stay 32px, with a hit
  area that reaches into the gaps, so a long list does not fill the screen.
- An underlined link is `TextLink` (or `textLinkClass` on a button or a
  Next Link), with `quiet` for a secondary link among gray text. No
  hand-written underline styles.
- Nothing depends on hover. Nothing overflows sideways at 390px except a
  container that visibly scrolls.
- Two-column pages stack with the thing you act on first. A panel that edits
  what you tapped opens where you can see it, not below the fold.
- Fixed bars leave room for the content under them and for the safe area.
- Overlays (search, menus, the notification panel, dialogs) trap focus, close
  on Escape, return focus, and lock the page behind them.

## Words

One name per thing, sentence case (button labels are uppercase, see Status
and badges), no jokes, no taglines, no "simply", "just" or "easily". No em
dashes.

| Thing | Say | Not |
|---|---|---|
| A picture | photo | frame, scan, shot, image |
| Film | "Films" for the section, "Film" on a field | film stock, stock |
| Camera and film together | camera and film | gear |
| Who can see it | Public, Private; label "Who can see this" | Published, Visibility, Hidden |
| An upload that did not finish | Not finished | Draft, Unpublished |
| Held by the nudity check | Waiting for review | Checking, Held for review, In review, Being checked, Flagged |
| Refused by review | Hidden after review | Removed from public view |
| The rules page | Guidelines | The rules |
| The owner's photo list | Your photos | Your work, library, grid |
| Albums by everyone | Albums | |
| The owner's albums | Your albums | My albums |
| Archive photo sets | Collections | Archive |
| Making an album | New album | Create album, + New album, Create new album |
| One upload's photos | roll | batch |
| Sort orders | Newest, Most liked, Random | Recent, Popular, Featured |
| Joining | Create account; the header's signed-out button says Join, since "Create account" does not fit beside the nav | Sign up, Join anywhere else |
| Signing in | Sign in | Log in |
| Email check | Confirm your email; "Send the link again" | verify, verification |
| Setting a password | "Save new password" | Reset password, Choose a new password |
| Untouched file | Download original | Original, Full size |
| Styled download | Frame & watermark | |
| Dropping a selection | Clear | Deselect, ← All photos |
| Dropping filters | Clear filters | Clear all |
| Upload prompts | Upload photos | Upload your first roll, Upload a roll |
