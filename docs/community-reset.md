# Community reset: handoff

Decided 2026-12-04. AvoidXray goes back to being a film photography
community. The private library (a place to store all your scans) is dropped:
its screens were confusing, and keeping a whole archive of scans is a job for
a local app, not a website. This file is the brief for the work that follows.

## The goal

One consistent, professional, conventional site that works as well on a
phone as on a desktop. The old community pages (upload, Your photos, profile,
photo page, explore, films, cameras, albums) are the base. No new concepts the
user has to learn.

## What stays

- **Private originals.** Originals are stored private, public pages only serve
  derivatives (thumb, medium, large), keys are random, the bucket is private
  by default. The leak check and privacy tests must keep passing. See
  `docs/security.md` and `docs/images.md`.
- **Public or private per photo.** The old upload page already has a
  Public / Private switch per photo and per batch, and Your photos lists both.
  Nothing new is needed for private photos.
- **Rolls, kept simple.** One upload batch becomes one roll automatically,
  with an optional title. Public roll pages (`/rolls/[id]`), the profile Rolls
  tab and the photo page's link to its roll stay. No roll management screens:
  no moving photos between rolls, no merging, no splitting. The rolls already
  made from old uploads stay.
- **Albums, Collections (the archive), films, cameras.** Unchanged.
- **Zero-downtime deploys, admin tools, the shared design system** (PageMain,
  color tokens, PageHeader, SelectionBar, SelectableTile, SegmentedButtons and
  the rest in `docs/architecture.md`).
- **The database.** Every library change only added tables and columns. Leave
  them in place during this work; dropping them is a separate, later step.

## What goes, in order

1. **Switch the library off for everyone.** `hasFeature(viewer, 'library')`
   (`src/lib/features.ts`) is `isAdmin || libraryBeta` today. Make it false
   for all, so every account, admins included, gets the old `/upload` and
   `/manage`. Small deploy, usual checks.
2. **Before deleting anything, check the data the library made:**
   - photos uploaded through the library must show in Your photos
     (`/manage`), private ones included;
   - photos in the Trash (`deletedAt` set): restore them or let the 30-day
     purge finish. The purge runs from `/api/upload/cleanup`, which also
     expires abandoned uploads, so that route stays;
   - the production test account `library-beta-test` is deleted;
   - export zips under `exports/` expire through the bucket lifecycle rule.
3. **Delete the library screens and their code:** `src/app/library`,
   `src/app/api/library`, the library-only parts of `src/lib/library`
   (keep what public roll pages and the photo page use, such as
   `rollHeader.ts`), the import session, the export worker
   (`scripts/export-worker.ts`, pm2 `avoidxray-exports`, and its entry in
   COMPANIONS in the server's deploy script), the storage limit screens, the
   Library beta toggle and its admin log page, the Library link in the header
   and phone tab bar, and the `/` to `/library` redirect. Every `/library/...`
   address redirects to `/manage`. `docs/library.md` is retired.
4. **Rolls on the old upload page:** a published batch creates a roll with
   the batch's film, camera and dates. Show screenshots before it ships.
5. **The professional pass.** The rules every page must follow are in
   [ui-rules.md](ui-rules.md). Go through every page at desktop and 390px
   width and make it conventional and consistent: click opens, checkboxes only
   when selecting, one primary action per screen, no status shouted in
   capitals on every tile, no duplicate grids, no walls of controls above the
   content. Report with before and after screenshots and wait for approval
   before deploying anything public.

## Rules that still apply

- Do not touch the archive import or its commits. It runs from
  `/root/avx-archive-run`; if an archive process runs from the site directory,
  stop and tell the user.
- Do not email or message users.
- No public URL breaks without a redirect.
- Anything that changes what visitors see needs the user's approval first.
- Deploy: push, check origin matches local, then `deploy avx <sha12>` on the
  server. After a deploy: health, leak check, the privacy tests on a fresh
  production copy (`/root/postdeploy-vps.sh`), public captures before and
  after, and a 15-minute error watch.
- Commits: conventional commits with no scope, small commits that each
  typecheck, US English. Copy: no em dashes, no filler.
