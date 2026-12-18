# Recipe Box Delivery Roadmap

> **Reference Note:** For the complete catalog of all requirements, edge cases,
> UI behaviors, and design discussions, see [comprehensive reference](comprehensive-reference.md).

The current product baseline is **v1.32.4**. Unscheduled improvements and
verification follow-ups remain in the [deferred-work inventory](discussion/later.md);
they are not blockers to this release.

## Purpose

This roadmap breaks Recipe Box into small, demonstrable delivery slices. It is
not an implementation specification. Each slice is intentionally incomplete
until the work about to begin expands and verifies its relevant details.

## Current implementation status

Slices 0 through 21B, including 12.5, 13.5, and 18.5, are implemented locally.
Slice
13.5 is complete: recipe-form State, Enthusiasm, Verdict, and Food Type use the shared
portal picklist; Meal Type, Cuisine, and Equipment use the recipe-specific
`MultiPicklist`. `RecipeForm` coordinates exclusive visibility and preserves
single values and multi-value ID serialization. Slice 12's private media
pipeline accepts JPEG, PNG, WebP, and
HEIC/HEIF; its CC0 HEIC fixture passes both image normalization and browser
upload/finalization tests, and a failed-storage deletion is verified to retry
successfully. Media workflows and accessibility checks pass in Chromium and
Fold 6. Earlier slices provide owner-scoped recipe
Trash and restore (Slice 8), publications and assignment (Slice 9), the compact
Library Explorer (Slice 10A), publication deletion and restore (Slice 10B), and
title-level Magazine records and source relationships (Slice 11). Slice 11
preserves legacy Publication references as static text and supports recipe-only
in-app references. The roadmap below remains ordered delivery direction for
work not yet implemented; consult the slice briefs and comprehensive reference
for current requirements.

User-directed Effort 11, [Classification Tags](slices/updates/effort-11-typed-classification-tags.md),
is implemented and locally verified in app version 1.31.5, including phases
11A–11E, the active-local schema cutover and recovery rehearsal, and the
approved post-cutover polish and staged Any/All tag Result mode. The full
accessibility run remains incomplete, and production migration compatibility
remains unverified; no hosted or linked database has been changed.

Admin Updates Effort 13, [Trusted-density refresh](slices/updates/effort-13-trusted-density-refresh.md),
is implemented and locally verified in app version 1.32.3. Private recipe
detail and edit views derive a missing measurement from the current trusted
density, saves omit derived counterparts, and saved pairs remain manual
overrides. Derived gram values display at most one decimal place while their
exact conversions remain available internally. The reader shows the derived
value without a derivation indicator. Its account-wide legacy cleanup is
limited to paired measurements with a current trusted density; no hosted
database has been changed.

Slice 25's local invitation/bootstrap implementation and README runbook are
drafted and locally tested. The fresh-repository workflow and one-time
first-admin command are documented; hosted provider, deployment, email, import,
Firewall, and physical-device acceptance remain outstanding. Do not mark the
slice complete based on local tests alone.

The four unnumbered Difficulty-2 Feature entries in the
[Admin Updates effort](slices/updates/effort-4-difficulty-2-features.md) are
implemented locally in v1.26.0: the Will not try explorer filter, desktop Grid
Enthusiasm, Will not try photo treatment, and editable Verdict/Enthusiasm
colors. Focused acceptance checks pass; no DLC number or tracker change was
assigned.

DLC 12 is implemented and locally accepted. The focused closure pass verifies
496 unit tests, isolated database/API security, revision/history,
rollback, merge/delete, and export-snapshot behavior. The nutrition browser
suite passes all six Chromium/Fold 6 runs, with two desktop-only Fold 6 skips;
it covers stale-basis acknowledgement, recipe history and version-conflict
preservation, and nutrition in public, print, offline, and downloaded HTML
output. The nutrition bundle export/import round-trip and the legacy
database-import regression also pass in isolated Chromium/Fold 6 runs. The
complete isolated DLC 12 browser acceptance suite passed with 378 tests
passing, 8 skipped, and none failing. Desktop and mobile Settings screenshots
were reviewed. TypeScript, unit tests, and targeted Biome checks pass. The
active local database and synthetic fixture were not reset. The Pinch
migration is already proven; Dash remains unchanged and is outside this
slice's scope.

DLC 08 is implemented and locally accepted, with its behavior recorded in the
[comprehensive reference](comprehensive-reference.md) and
[visual design guide](visual-design.md). Unit, database, accessibility, and
serial full E2E checks pass. The final one-worker E2E run passed 323 tests with
5 skipped after the lengthy admin-role test received a 60-second timeout,
matching its sibling invitation flow. Earlier default two-worker runs had
intermittent failures; their cases passed in focused reruns. Print-to-PDF
confirmed the landscape default, and a manual browser-dialog switch to portrait
produced a two-page letter PDF measuring 612 x 792 points. The default
two-worker failures are a historical reliability note, not a reproducible DLC
08 failure.

DLC 13 is implemented and locally accepted as Advanced Rules expressions,
replacing the proposed nested-group builder. Numbered rules support AND, OR,
NOT, parentheses, and the requested aliases through a staged Add pane; the
main query apply runs the logic. UUID-bound references survive renumbering;
deletions retain their numbered slots until apply, and URL/remembered state
retains the expression. Mobile Find controls honor both hand settings. Parser,
database, browser, responsive, accessibility, type, lint, and production-build
checks cover the revised contract. The migration was applied locally without reset;
hosted deployment and physical mobile-keyboard acceptance remain unverified.
See the [DLC 13 brief](slices/updates/dlc/dlc-13-advanced-query-groups.md).

DLC 24's account content reset is implemented and accepted locally and in
production. The 29-assertion database test and four Chromium/Fold 6 browser
runs pass; focused unit tests, TypeScript, and targeted Biome checks also pass.
Production acceptance confirmed Google re-authentication, phone cache clearing,
and archive restoration after reset. At that acceptance, Settings displayed
the v1.0.0 package version; the current package version is v1.12.0. Help explains
backup, reset, public-link, offline-device, and delayed-cleanup behavior,
including that ZIP backups omit recipe and publication history. Managed-object
cleanup is intentionally queued for the
daily job; confirming a successful hosted cleanup invocation remains an
operational follow-up. See the
[DLC 24 brief](slices/updates/dlc/dlc-24-account-content-reset.md).

## Mandatory Slice Preparation

Before implementing any roadmap slice:

1. Create a focused slice brief under `docs/plans/slices/`.
2. Read `first-draft-spec.md` first, then the relevant sections of
   [comprehensive-reference.md](comprehensive-reference.md) (the master
  document), `data-model.md`, `design-philosophy.md`, `visual-design.md`, and
  `decision-log.md`.
3. Look up and verify current framework, Supabase, Vercel, library, and browser
   specifics that affect the slice. Do not assume this roadmap contains current
   APIs, configuration syntax, security defaults, or implementation details.
4. Resolve slice-specific product questions, error states, empty states,
   accessibility behavior, data migrations, and acceptance criteria.
5. Design the slice's interfaces, state, time-dependent behavior, and external
  boundaries so every acceptance criterion is deterministically testable
  locally.
6. Identify the smallest end-to-end demonstration and write its focused
  automated tests before writing production code. Begin with failing tests,
  then implement only enough to make them pass.

The slice brief is the authority for that slice's immediate implementation work.
It must link back to the relevant reference sections and record any new decision in
`decision-log.md`.

## Standing Rules For Every Slice

These apply to every slice, so slice briefs do not repeat them.

- **History:** Every new write path records its forensic history events. The
  mechanism (database triggers or application code) is chosen in slice 4.
- **Edit conflicts:** Every save checks the record's version, so an edit from
  another device is detected instead of silently overwritten.
- **Deletion:** Delete means trash, with permanent purge after 30 days.
- **Security:** Every new table has row-level security and tests proving one
  account cannot read another's data. No field becomes public unless it is on
  the public allow-list defined in slice 22.
- **Accessibility:** Keyboard operation, visible focus, contrast, and labels are
  checked by automated tests for each new screen.
- **Test first:** Every behavior, rule, error state, permission boundary, and
  user workflow has deterministic automated coverage written before its
  production code. Manual testing demonstrates the slice; it does not replace
  unit, integration, end-to-end, or accessibility coverage.
- **Local first:** Slices 0 through 24 are built and tested entirely on a local
  machine. Nothing requires a hosted account until slice 25.
- **Slice size:** If a slice brief needs more than one demonstration, split it.

A **proof slice** is a short, throwaway experiment that answers one technical
question. Its output is a decision-log entry, not shipped code.

## Slices

| Slice | Demonstrable Outcome | Must Expand And Verify Before Building |
| ----- | ------------------- | -------------------------------------- |
| 0. Local engineering baseline | On a local machine, one command starts the app and a local Supabase stack, applies the current migrations, and runs the seed script; one command runs unit, end-to-end, and accessibility tests; the README documents local setup. No hosted account is required. Domain tables and sample records are added alongside the slices that define their schemas. | Docker and Supabase CLI availability on the development machine; current Next.js and local Supabase setup; migration and seed workflow; local email catcher for recovery and verification mail; email/password sign-in with verification off; test and accessibility tooling; accessible component foundation and grid approach; environment variable handling that keeps production secrets out of the repository. |
| 1. Sign-in and shell | A person with an account can sign in, sign out, recover a password, and see an empty private shell on desktop and mobile. A minimal Account record establishes the first owner-scoped RLS and private-storage boundary; recipe and other domain tables are not introduced. | Session handling in Next.js; minimal Account record and RLS policies; direct local Auth-user setup for deterministic test fixtures; private storage buckets and ownership paths; password-recovery flow; and accessible navigation. Invitations, admin behavior, production sign-up restrictions, and one-provider enforcement remain slice 2. |
| 2. Invites and admin | With sign-up open locally, anyone can create an email/password account without verification. An existing admin can send an email-bound invite; the invitee confirms it, chooses a password, and can sign in. Admins can grant admin status to existing accounts. | Environment-controlled sign-up mode; Supabase Auth invite API, confirmation route, email template and configured expiry; server-only admin client; account columns and privileges that prevent self-promotion or sign-in-method changes; admin authorization on every action and route; Mailpit tests; no custom invitation table. Production disables provider self-sign-up and configures the first admin invite in Slice 25. Google OAuth and same-email identity-link enforcement are verified before enabling Google in Slice 25. |
| 3. Instruction editor proof | A throwaway page shows the chosen editor accepting markdown, offering `#` autocomplete on desktop and mobile, storing a confirmed ingredient mention, and round-tripping to markdown and plain text. | Candidate editor libraries; markdown syntax for a structured mention; Escape behavior; mobile keyboard behavior; autocomplete accessibility; plain-text projection for search. Record the choice in `decision-log.md`. |
| 4. Recipe card basics | A person can create, edit, and view a Recipe Tin recipe with Name, State (default Want to try), optional integer Serves, compact metadata picklists, times, equipment, and Markdown notes. Opinion shows the active response in the list; mobile shows only Name and Opinion. Picklists wrap naturally, State-dependent fields clear stale values, explicit save commits changes, and history is recorded; no autosave. | Identifiers and schema (including `is_private` default false); per-account picklist seeds and Verdict order; history and edit-conflict versioning; content-sized anchored single-picklists, stable-width checkmark dropdowns, no-grid flex wrapping, compact headings and spinner-free time inputs, centered 36px Serves, view-specific detail order with a dedicated desktop classification row, 36px icon-only Edit controls (accessible name “Edit”, tooltip “Edit recipe”) in both layouts with a 48px mobile hit area, wider desktop list/detail content, and the `Σ` calculate action; desktop/mobile touch behavior. |
| 5. Ingredient rows — complete | A person can add canonical ingredients in a text-first table with one trailing blank row, edit Main/Specifics/Preparation, and reorder by a 12px drag handle or Ctrl+ArrowUp/Ctrl+ArrowDown. Mobile uses a one-column list with a compact row pane. | Delivered with Slice 6 as the unified ingredient-entry workflow; later slices add instructions, settings management, and alternate views. |
| 6. Measurements — complete | A person selects Unit, Count, Things, or Feel. Unit accepts a volume amount, a weight amount, or both; saved values display with the applicable recipe-formatting rules. | Delivered: fixed category picker, viewport-aware custom unit menus, US/metric catalog, parsing and validation, range storage, account picklists, history snapshots, desktop/mobile layouts, and deterministic tests. |
| 7. Instructions and mentions | A person can write ordered markdown steps, type `#` to link or create an ingredient, and see mentions render as styled readable text. | Step schema; mention storage and rename behavior; warning when deleting a mentioned ingredient row; mention default style; plain-text projection for search. |
| 7.5. Reorder interaction polish — complete | A person can smoothly drag ingredient and instruction rows while neighboring rows animate into place, with equivalent keyboard reorder behavior and reduced-motion support. | Reusable animated-sortable approach verified against the local examples; pointer, touch, scroll, cancellation, focus, live-announcement, and reduced-motion behavior; no changes to row data, save contracts, or ordering semantics. |
| 8. Trash, restore, and print — complete | A person can delete a recipe to Trash, restore it with its recipe graph intact, have it purged after 30 days, and print an unscaled recipe matching the current Standard view. | Delivered with owner-scoped, version-checked lifecycle RPCs; active-only read/save boundaries; lifecycle history; idempotent daily local `pg_cron` purge; responsive Trash and restore UI; and Standard-view print styling. Slice 16 adds alternate reader views; printing follows the active view. Verified by local API, Chromium/Fold 6, accessibility, unit, typecheck, lint, and production-build checks. |
| 9. Publications and the Recipe Tin — delivered | A person can create a book, Magazine title, or site; assign a recipe to a publication or the Recipe Tin; and open a publication page listing its recipes. | Delivered with owner-scoped publication records and assignment. Slice 11 consolidated Magazine issues into titles and moved issue details to recipe locations. |
| 10A. Library Explorer — complete | A person can browse publications in List or Grid, filter by type, and sort results using compact controls; List and Grid truncate long mobile titles, and Grid also truncates long authors. | Delivered with a direct icon toggle, server-side active recipe counts, Date Added and Date Changed sorting, a desktop metadata tooltip, centered Recipes header/counts, subtle alternating desktop List rows, keyboard support, and empty states. Slice 18 later added remembered explorer state. Publication `updated_at` is maintained by a forward migration. |
| 10B. Publication deletion and restore — complete | A person can delete a publication using one of the three recipe-disposition choices, then restore the trashed publication and its retained relationships before purge. | Delivered with owner-scoped, version-checked lifecycle RPCs; atomic recipe disposition; independent publication and recipe restore; shared Trash UI; lifecycle history; inclusive 30-day purge boundary; daily `pg_cron` job; and Chromium/Fold 6 accessibility coverage. |
| 11. Source links and relationships — complete | A person can keep one Magazine title as the primary source, record issue/volume/page details and an optional online recipe URL on each recipe, add recipe, external URL, or printed-citation References, and add plain-text or linked Pairs With entries with incoming links shown. | Delivered with title-level Magazine records, recipe-level locations and URLs, recipe-only in-app References, preserved static legacy Publication references, and verified Chromium/Fold 6 behavior. Selected Pairs With links show an edit-only `#slug` while retaining readable names in saved and view modes. See [Slice 11 brief](slices/build/11-source-links-and-relationships.md). |
| 12. Images — complete | A person can add covers and recipe photos from phone and desktop, see them through signed URLs, and see cover fallbacks. Recipe edit mode uses the primary photo as its contained thumbnail/pencil action (camera fallback); detail centers the primary photo at up to 280px on desktop, 240px on tablet, and 144px on narrow mobile. Optional reversible per-asset framing is delivered separately in DLC 06. | Verified private direct-to-Storage uploads, normalization, signed display, ordering/primary/removal, 20 MiB source limit, 1 GiB account quota, 12-photo limit, cleanup scheduling, and Chromium/Fold 6 workflows. A real CC0 HEIC fixture verifies normalization and upload finalization; a deterministic failed-Storage retry test verifies later cleanup success. See [Slice 12 brief](slices/build/12-images.md). |
| 12.5. Edit publications — implemented | A person can update an existing Book, Magazine title, or Site's name and type-specific details without deleting and recreating it; its recipes and cover remain associated. | Delivered with an authenticated owner-scoped, version-checked update function; immutable publication type; type-specific validation and URL normalization; append-only update history; and a responsive native editor. Detail shows a static cover, with Edit left and compact Add Recipe right; the editor places the cover manager beside a standard Name field, with Delete left and equal-width Save right. Closing with X or Escape discards the draft. Focused unit, API, and browser acceptance tests pass on Chromium and Fold 6. |
| 13. Scaling and unit conversion — complete | A person can scale by servings, multiply, or divide; set account defaults for volume and weight systems; and override each dimension on one ingredient. Print retains the active scale and units. | Delivered with pure validated conversion/scaling rules, high-precision canonical factors, owner-derived preference updates, accessible navigation controls, local reader state, reset of scale and all overrides, and PDF text assertions. The isolated migration harness verifies defaults for accounts created before and after the migration. Focused unit, API, Chromium/Fold 6, accessibility, typecheck, lint, and production-build checks pass. At Slice 13 acceptance, the full E2E run reported failures in storage, ingredient editing, measurement-editor locators, and recipe-form styling. |
| 13.5. Shared recipe picklists — complete | State, Enthusiasm, Verdict, and Food Type use the shared portal picklist; Meal Type, Cuisine, and Equipment use the recipe-specific multi-select module. Both preserve recipe-form exclusivity, submitted values, and responsive layout with 36px recipe-entry controls. | Delivered with controlled single-select visibility, `aria-pressed` multi-select options, repeated hidden ID serialization, keyboard focus/dismissal, and consistent 36px metadata sizing. Recipe create/edit, conditional fields, multi-select interaction, active-menu axe, and source-link sizing pass on Chromium and Fold 6. See [Slice 13.5 brief](slices/build/13.5-shared-single-picklists.md). |
| 14A. Settings and personal preferences — implemented | A person can change account Volume, Weight, and View defaults in a wide, unframed Personal preferences section in Settings; no Units shortcut remains in navigation. | Authenticated route; shared portal Picklists with 36px triggers and at least 48px mobile hit areas, backed by the owner-derived preference RPC; independent saves; a mobile-only Hand preference reverses the mobile navigation order; pinned desktop sidebar and accessible save/error state. Later Settings domains appear as working sections when their slices ship, not as empty placeholders. See [Slice 14A brief](slices/build/14a-settings-and-preferences.md). |
| 14B. Recipe picklist values — implemented | A person can add, rename, reorder, delete, and merge Food Type, Meal Type, Cuisine, Equipment, Verdict, Enthusiasm, Informal Unit, and Unmeasured Phrase values. | Delivered with owner-derived management, optimistic revisions, normalized uniqueness, stable occasion semantics, transactional reference rewrites, and append-only history. Merge is pairwise and requires an explicit keep choice after selecting the counterpart. Settings interactions and database behavior pass on Chromium and Fold 6, including order persistence, optional clearing, required measurement replacement, version/history updates, and owner isolation. See [Slice 14B brief](slices/build/14b-recipe-picklist-values.md). |
| 14C. Ingredient catalog management — implemented | A person can add, rename, search, merge, and delete canonical ingredients in Settings. Names are normalized and displayed alphabetically; a merge explicitly chooses which name survives. | Delivered with owner-derived revisions and catalog history, case-folded per-account uniqueness, case-insensitive live search with trailing-space whole-word matching, and responsive Settings controls. Merge preserves separate recipe rows, measurements, Main flags, details, preparation, and instruction mentions while updating affected recipe history. See [Slice 14C brief](slices/build/14c-ingredient-catalog-management.md). Slice 15's density registry depends on this catalog workflow. |
| 14D. Tags and assignment — complete | A person can create or reuse flat tags inline on recipes and publications, remove an assignment from one entity, and manage shared names and pastel colors in Settings. | Delivered with account-owned catalog revisions and history, a searchable inline picker, 16 shared translucent pastel colors, transactional pairwise merge/replacement and recoloring, version-checked entity assignment/history, owner isolation, and responsive accessible controls. Chromium and Fold 6 acceptance, API/history, and axe checks pass. See [Slice 14D brief](slices/build/14d-tags-and-assignment.md). |
| 15. Trusted densities — complete | A person can define an ingredient's density and see volume and weight auto-fill with a tinted amount field and calculator icon, override it, and have it re-fill when cleared. | Delivered with normalized density storage and history, a collapsed Trusted densities Settings section, bidirectional editor derivation, transient derived/manual state, and responsive accessible UI. Density browser/accessibility tests passed 6/6 on Chromium and Fold 6; density unit tests passed 8/8; the recipe E2E file passed 37 tests with 1 skipped. TypeScript and Biome passed; Biome reports 13 existing CSS specificity warnings. See [Slice 15 brief](slices/build/15-trusted-density.md). |
| DLC 12. Recipe nutrition — acceptance in progress | Owners enter ingredient nutrition and explicit Count/Things equivalents, see calculated or manually overridden per-serving estimates, and retain the same privacy and formatting rules across private, public, print, offline, and bundle workflows. | Implemented against the [DLC 12 brief](slices/updates/dlc/dlc-12-recipe-nutrition.md); finish its documented acceptance coverage and local-data preservation checks before marking complete. |
| 16. Cooking views — complete | A person can switch Standard and Ingredient-first, sort ingredients four ways, and use mobile cook mode with check-off and wake lock. | Delivered with the saved presentation preference, four transient sort modes, temporary check-off, best-effort wake lock, and active-view printing. Verified with 145 unit tests, 160 E2E passes and 2 skips, 61 accessibility passes and 1 skip on Chromium and Fold 6, TypeScript, Biome, and an isolated production build. Biome exits successfully with 22 non-blocking CSS specificity warnings. See [Slice 16 brief](slices/build/16-cooking-views.md). |
| 17. Find recipes — implemented | A person can search full text, filter, and sort recipes and publications. Recipes within a publication have the same recipe filters and List/Grid views, with default recipe photos shown in Grid when available. | Delivered with indexed search, typed filters, fixed recipe List fields, sorting and pagination, and a publication-scoped recipe explorer. Responsive List/Grid presentation, row striping, and image-backed card titles have browser regression coverage. Admin Updates Effort 7 later added staged filter and sort controls for every visible Details column in both Find and publication lists. See [Slice 17 brief](slices/build/17-find-recipes.md) and [Effort 7 brief](slices/updates/effort-7-sort-filter-by-tags.md). |
| 18. Explorer state — complete | A person returns to each explorer with their last-used filters, sort, direction, and List/Grid choice restored; a publication recipe explorer retains its publication scope. | Delivered with per-account `explorer_state` records, validated owner-derived writes, URL precedence, stale or missing scope recovery, blank free-text search restoration, and Chromium/Fold 6, unit, and RLS coverage. See [Slice 18 brief](slices/build/18-explorer-state.md). |
| 18.5. Recipe Tin Library entry — complete | Each account has one permanent Recipe Tin collection in the Library; matching results keep it first, filters still apply, and new recipes default to its publication ID. | Delivered with an isolated forward migration, legacy assignment backfill, lifecycle protection, `/recipes` compatibility redirect, and Chromium/Fold 6 coverage. See [Slice 18.5 brief](slices/build/18.5-recipe-tin-library-entry.md). |
| 19. Explorer columns and widths — complete | A person can show or hide List columns and resize visible columns in Find, Library, and publication recipe lists; preferences persist independently for each explorer context. | Delivered with account-owned version-2 display preferences, a labeled keyboard-operable chooser, required Name columns, bounded mouse/pen/touch resizing with cancellation recovery, and responsive mobile rows without resize handles or page overflow. Verified with 181 unit tests, 24 explorer-state browser passes and 2 expected mobile-only skips across Chromium and Fold 6, two owner-isolation RLS browser passes, seeded Grid-independence checks, typecheck, and an isolated production build. The Slice 19 acceptance record noted repository-wide Biome and Markdown lint failures from unrelated formatting issues. Nested query groups, named/pinned saved views, ratings, and a separate favorites feature remain deferred. See [Slice 19 brief](slices/build/19-advanced-queries-and-saved-views.md). |
| 19.5. Ingredient fractions and mention amounts — complete | A person sees customary cooking fractions as Unicode glyphs and can reveal the current scaled or converted ingredient amount from a structured instruction mention. | Delivered with customary fraction glyph formatting and parser round-tripping, keyboard/touch structured mentions, and current scale/conversion popup amounts with no-amount and Feel phrase fallbacks. Verified with 88 focused unit tests, 10 mention E2E passes across Chromium and Fold 6 (including the `for garnish` popup), TypeScript, Biome formatting, and all 60 Markdown files linting clean. No data migration. See [Slice 19.5 brief](slices/build/19.5-ingredient-fractions-and-mentions.md). |
| 20. Export — complete | A person can export a database, publication, or recipe as a versioned ZIP with checksums and ready full/thumbnail images; Settings shows the full-export date and 30-day reminder. | Delivered with fixed v1 record and path allow-lists, 64 MiB data and 1 GiB media limits, private streamed ZIP delivery through an expiring signed URL, and queued cleanup. Preserves `is_private` and excludes future Slice 22 public-link identity. Failure tests cover archive removal/queueing for upload, cleanup-enqueue, signed-URL, timestamp, and request-abort errors; cleanup-worker tests cover deletion, retry tracking, and foreign-path rejection. Verified with 206 unit tests, 10 export E2E passes across Chromium and Fold 6, including touch activation of all scopes and navigation-abort cleanup, typecheck, Biome (0 errors; 52 non-blocking warnings), and all 62 Markdown files linting clean. See [Slice 20 brief](slices/build/20-export.md) and [portable bundle format](import-export-format.md). |
| 21A. Database import — complete | A person can import a database ZIP into their account, resolving recipe and publication conflicts without silent loss. | The validated bundle, owner-scoped upload grant, Settings workflow, conflict planner, WebP media staging, cleanup, and service-role-only atomic database function are implemented. The complete gate passes: 244 unit tests, isolated database/API acceptance, and eight Chromium/Fold 6 browser runs covering valid/invalid archives, all conflict choices, ambiguity, cancellation, keyboard/focus, stale-preview recovery, accessibility, and responsive behavior. TypeScript, Biome (0 errors; 53 non-blocking CSS specificity warnings), Markdown lint, and `git diff --check` pass. The active local database was not reset. See [Slice 21 brief](slices/build/21-import.md). |
| 21B. Scoped imports — complete | A person can import a publication ZIP from the Library or a recipe ZIP from publication detail using the Slice 21A import engine. Recipe matching is account-wide by normalized name, independent of source publication. | Source publication resolution is automatic, Recipe Tin maps to the destination owner's collection, Replace preserves destination placement, and New/Duplicate recipes can select an active publication. Verified with 267 unit tests, 12 Chromium/Fold 6 browser tests (including public Recipe Tin replacement, storage staging/cleanup, accessibility, and stale-preview recovery), TypeScript, Biome (0 errors; 55 non-blocking warnings), Markdown lint (67 files), and `git diff --check`. Destructive acceptance used only `/tmp/recipe-box-import-acceptance`; the active local database was not reset. See [Slice 21B brief](slices/build/21b-scoped-import.md). |
| 22. Public links and privacy — complete | A person can make a recipe private or linkable; a guest sees the public cooking view (stripping personal fields: verdict, enthusiasm, occasion detail, reason, notes, gotchas) with scaling, unit switch, and print; private and trashed recipes return 404 and purged ones 410. | Delivered with backfilled immutable random public IDs, owner-only versioned privacy writes and history, an allow-listed guest payload, private-media signing after lifecycle checks, request-rendered no-store responses, generic 404/410 states, and transactional tombstones across individual, bulk, scheduled-expiration, and publication purge paths. External HTTP(S) references are links; in-app relationships remain text. Verified with 7 projector tests, 290 unit tests, isolated migration/database acceptance, and 10 Chromium/Fold 6 browser passes covering owner sharing/privacy, guest keyboard scaling/unit conversion/print, purge variants, and Axe; TypeScript, Biome, Markdown lint, and `git diff --check` pass. Per-IP rate limiting remains deferred to Slice 25. See [Slice 22 brief](slices/build/22-public-links-and-privacy.md). |
| 23. History viewer — complete | An owner can inspect newest-first, readable history for an active recipe or publication; public recipe pages expose none. | Delivered server-rendered owner pages with RLS-backed explicit-column queries, readable allow-listed before/after values, active-parent checks, empty state, historical picklist/publication labels, and record/time indexes. Verified with 2 focused formatter tests, 10 Chromium/Fold 6 browser passes (including axe, lifecycle ordering, foreign/trashed access, public exclusion, and multi-recipe snapshot isolation), TypeScript, production build, and Markdown lint. At Slice 23 acceptance, the full unit suite and repository Biome were blocked by unrelated explorer-preference failures and formatting diagnostics. See [Slice 23 brief](slices/build/23-history-viewer.md). |
| 24. Install and offline — complete | A person can install the app, open recently viewed recipes offline, and have sign-out clear cached private data. | Delivered with a root manifest/service worker, a bounded ten-recipe read-only snapshot cache, generic offline fallback, stale/private-cache invalidation, and purge-before-sign-out with retry on failure. Eight focused browser tests pass on Chromium and Fold 6; offline cache unit tests, TypeScript, targeted Biome, Markdown lint, and an isolated production build pass. At Slice 24 acceptance, the full unit suite and repository-wide Biome reported unrelated failures. Physical-device installation checks remain in Slice 25. See [Slice 24 brief](slices/build/24-install-and-offline.md). |
| 25. Go online | A person can publish the downloaded source as a fresh private GitHub repository, deploy the app with Vercel and Supabase, invite an initial owner-admin and later users, and import local data. The README runbook and local provider/bootstrap implementation are documented and tested, including the one-time bootstrap invitation. The isolated migration/bootstrap harness and 10 Chromium/Fold 6 public-link browser checks passed on 2026-10-19; hosted and physical-device acceptance remains open. | Complete and record the hosted checklist in [Slice 25](slices/build/25-go-online.md): production migrations and variables; invite-only Auth plus custom SMTP; owner invitation acceptance; optional Google invitation acceptance; same-email provider boundary; public-link rate limiting; ZIP import; and HTTPS install/offline, wake lock, camera, and touch checks on Android and iOS. Review current plan limits and pricing; hosted CI remains excluded. |

### Phase 11: Ingredient measure conversion

- **DLC 35 (implemented in app version 1.9.0):** [Count and Things measure equivalents](slices/updates/dlc/dlc-35-count-things-measure-equivalents.md)
  provides transient private-recipe switching between Count/Things and
  configured volume/weight equivalents. A saved trusted density derives the
  missing measure dimension; without one, both measures may be explicit.
  The approved brief also aligns nutrition calculations with this precedence.
- **Admin Updates Effort 13 (implemented locally; app version 1.32.3):**
  [Trusted-density refresh](slices/updates/effort-13-trusted-density-refresh.md)
  persists only authored or manually overridden measurements and derives a
  missing counterpart from the current density in private recipe detail and
  edit views. Derived gram amounts display at most one decimal place without
  rounding their internal conversion. Existing eligible pairs are cleaned up
  once by migration; public and print output remain based on saved
  measurements, and portable database exports keep their existing allow-listed
  data without derived measurements.

### Phase 12: Recipe copying

- **DLC 36 (implemented in app version 1.10.0):**
  [Duplicate recipes](slices/updates/dlc/dlc-36-duplicate-recipes.md) adds an
  authenticated private-copy workflow with an editable name and destination.
  Protected source attribution remains distinct from the direct-public-save
  marker.

### Phase 13: Recipe editor entry

- **DLC 37 (implemented in app version 1.11.0):**
  [Recipe metadata typeahead and ingredient Size](slices/updates/dlc/dlc-37-recipe-metadata-picklist-typeahead.md)
  adds searchable explicit-add metadata suggestions, Size for Cubed, Diced,
  and Sliced preparations, and populated-dimension selection for divided rows.

### Phase 14: Separate Divide from Preparation

- **DLC 38 (implemented in app version 1.12.0):**
  [Separate Divide from Preparation](slices/updates/dlc/dlc-38-separate-divide-from-preparation.md)
  makes division independent from Preparation, adds a conditional desktop
  Divide column, and gives mobile a compact labeled second line without adding
  another column.

### Phase 15: Division and preparation refinements

- **DLC 39 (implemented in app version 1.13.1):**
  [Division and Fractional Size](slices/updates/dlc/dlc-39-division-and-fractional-size.md)
  applies six common ratio shorthands to metric measures in both reader
  presentations, adds a whole-ingredient mention option for divided rows, and
  accepts fractional inch sizes for Cubed, Diced, and Sliced ingredients.

### Phase 16: Admin Updates classification

- **DLC 40 (implemented in app version 1.14.0):**
  [Admin Update Change Classification](slices/updates/dlc/dlc-40-admin-update-change-type.md)
  adds Change as a third required classification alongside Fix and Feature.

### Phase 17: Programmatic access to Admin Updates

- **DLC 41 (implemented; production API verified):**
  [Programmatic Access to Admin Updates](slices/updates/dlc/dlc-41-admin-updates-api.md)
  provides a read-only, API-key-authenticated REST endpoint for people,
  scripts, and Copilot, without making the tracker public.

### Phase 18: Admin Updates and recipe experience follow-ups

- **DLC 42 (implemented; app version 1.15.1):**
  [Admin Update Text Reflow](slices/updates/dlc/dlc-42-admin-update-text-reflow.md)
  keeps update text readable in narrow containers.
- **DLC 43 (implemented; app version 1.16.0):**
  [Rating Labels and Detail Control](slices/updates/dlc/dlc-43-rating-scale-guidance.md)
  adds labeled Rating choices and an immediate private detail control without
  changing numeric score storage.
- **DLC 44 (implemented; app version 1.17.0):**
  [Recipe Detail Metadata and Rating](slices/updates/dlc/dlc-44-recipe-detail-metadata-and-rating.md)
  reduces private detail metadata while preserving private-output preferences
  and DLC 43's Rating behavior.
- **DLC 45 (implemented; app version 1.17.1):**
  [Prevent Saving an Own Public Recipe](slices/updates/dlc/dlc-45-prevent-own-public-recipe-copy.md)
  prevents redundant private copies of one's own public recipe.
- **DLC 46 (implemented; app version 1.18.0):**
  [Nested Library Breadcrumbs](slices/updates/dlc/dlc-46-nested-library-breadcrumbs.md)
  shows private parent paths when the parent is not directly reachable from
  navigation, without adding breadcrumbs to public pages.
- **DLC 47 (implemented; app version 1.19.0):**
  [Publication Type Themes](slices/updates/dlc/dlc-47-publication-type-themes.md)
  applies restrained role-matched tints to Book, Magazine, and Site
  publication workflows and associated private recipe pages, while preserving
  the Recipe Tin and unrelated-route palettes, mixed-type Library cues, and
  normal publication covers.
- **DLC 48 (implemented; app version 1.20.0):**
  [Pre-Recipe Preparation Instructions](slices/updates/dlc/dlc-48-pre-recipe-prep-instructions.md)
  adds a separate Markdown field for advance work, with safe private/public
  rendering and first-page-only paginated output.
- **DLC 49 (implemented; app version 1.21.0):**
  [Made Counter and Last-Made Stamp](slices/updates/dlc/dlc-49-made-counter.md)
  records the Made action and State invariants, owner backups, Find Search and
  Query filters, hidden-by-default columns in Find and publication recipe
  lists, output/privacy boundaries, and toolbar behavior. It shifts the
  private-detail composition established by DLC 44.

### Phase 19: Text-only recipe import

- **DLC 50 (implemented locally):** [Text-only Recipe JSON Import](slices/updates/dlc/dlc-50-recipe-json-import.md)
  imports one or more name-only or fully authored recipes into the publication
  currently open. It adds downloadable JSON template and schema files to the
  publication transfer menu and uses add-only conflict choices.

### Phase 20: Admin Update UI polish

- **DLC 51 (implemented; app version 1.22.3):**
  [Admin Update UI Polish](slices/updates/dlc/dlc-51-admin-update-ui-polish.md)
  renders Amount Type labels in lowercase, reduces reader Specifics
  to 0.90em, and orders the existing publication Transfer, Edit, and Add Recipe
  actions.

### Phase 21: Recipe-explorer column controls

- **Admin Updates Effort 7 (implemented; app version 1.27.4):**
  [Sort and filter visible recipe columns](slices/updates/effort-7-sort-filter-by-tags.md)
  extends Find and publication Details filters and sorting to every visible
  recipe column. Filters remain staged until Apply. Tag facets list individual
  assigned tags and match recipes by tag membership; generic facets continue
  to use the batched request-time query. Compact Details headers keep sorting
  on ordinary click and open filters through right-click, long-press, or the
  selected keyboard command; labels wrap only between words. Focused E2E
  coverage opens the filter for every visible column in both contexts and
  verifies Tag draft changes leave results and the URL unchanged before Apply
  ([tests](../../tests/e2e/recipe-search.spec.ts)). Desktop Details headers stay
  at the viewport top during vertical scrolling; horizontal scrolling remains
  synchronized. Divider double-click fits visible rows only, with the Name
  left divider fitting all visible columns. The Name divider remains reachable
  after fit-all; non-Name text columns share a 320px maximum while Name keeps
  720px and numeric/date columns retain narrower caps. Publication Details
  keeps Name at least 120px to reserve space for its title and Edit target;
  Find retains its 40px Name minimum. Publication Details exposes a
  column-only **Clear columns** recovery action without changing Find's global
  clear behavior. The sticky visual copy is not in the keyboard tab order, and
  mobile rows remain unchanged. When viewport clamping makes the open
  List-columns chooser overlap fixed navigation, it stacks above the navigation.

### Phase 22: Admin Updates Later type

- **Admin Updates Effort 8 (implemented; app version 1.28.0):**
  [Later entry type](slices/updates/effort-8-admin-updates-later-type.md)
  adds Later as the fourth required, mutually exclusive classification beside
  Fix, Change, and Feature. It reuses the existing audit and read-only API
  paths without adding a field or changing completion and ordering behavior.
  App version 1.28.1 refines the Later pill to a warm amber color treatment.
- **Admin Updates Effort 9 (implemented locally; app version 1.29.0):**
  [Load only a screen's worth in tile mode](slices/updates/effort-9-screen-worth-in-tile-mode.md)
  measures Find Grid before loading and appends batches of at least 10 as the
  user scrolls near the end, without unloading cards, resize-triggered
  requests, or prefetching the remaining collection while idle.
- **Admin Updates Effort 10 (implemented locally; app version 1.30.0):**
  [Link recipes as ingredients](slices/updates/effort-10-link-recipes-as-ingredients.md)
  uses `##` for explicit recipe selection, saves recipe links as ingredient
  rows with Count 1 and no Preparation, and provides a private **Used in**
  list. Pairs With remains separate; public recipe data exposes only the
  readable name. Focused Chromium/Fold 6, unit, typecheck, and local database
  checks pass. The migration is local only.

## Completion Rule

A slice is complete only when its stated demonstration works, the automated
tests written before its production code pass, its acceptance criteria are
checked, and any changed decision or deferred issue is recorded. Do not start
the next slice merely because code exists.
