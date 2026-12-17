# Purpose: Design classification values as typed tags

## Save Point

Repository: `recipe-box`; branch: `main`.
Status: phases 11A–11E, approved post-cutover polish, and the staged Any/All tag
Result mode are implemented and locally verified in app version 1.31.5. The
local database suite passed 27 files/401 tests; the latest full unit suite
passed 825/825, typecheck passed, and Biome checked 411 files with no
diagnostics. The focused desktop scenario and mobile clear-reset case passed
after the latest test additions; the desktop passed in isolation and the mobile
case passed in 6.2 seconds. One combined desktop attempt hit the 60-second
timeout. Axe found no violations in the filter popover or transition dialog.
Desktop and mobile screenshots were reviewed with a populated tag facet. The
isolated production build passed. No hosted or linked database has been
changed. Repository-wide Markdown lint reports 19 diagnostics in unrelated
files; none of those diagnostics are in the 10 related documents.
Brief:
[Effort 11](../../plans/slices/updates/effort-11-typed-classification-tags.md).
Visible tag groups remain Cuisine, Food Type, Meal Type, then ordinary tags;
their border patterns remain Cuisine solid, Food Type dashed, and Meal Type
dotted. The full `npm run test:a11y` attempt remains incomplete after unrelated
failures and timeouts. Production migration compatibility also remains
unverified; hosted cutover still requires recovery, the full gate, a verified
maintenance/drain procedure, and separate authorization.
The approved Any/All mode is complete: Any retains OR behavior, All requires
every selected tag, and Blank is exclusive in All. Find and publication
filters stage both selectors and tag choices until Apply; the transition
dialog resolves mixed Blank/tag selections, and URL and remembered state
persist the mode. Focus return and equal-width mobile controls are covered.
[Checklist](checklist.md) and [partial trace](trace.md); latest entry:
“Result-mode implementation and final checks” (2026-12-17, session
`68b238a2-8891-41d2-a8e8-9c3d6a9ac402`).

## Progress History

- 2026-12-14: User proposed editable classification tag sets and ghost add
  controls. Research found separate single/multi picklists, account-owned tags,
  separate search fields, and legacy JSON and ZIP formats.
- 2026-12-14: User chose multi-value tags for all three sets, removal of
  separate classification filters, columns, and JSON fields, migration of
  existing values and legacy imports, per-set colors/borders, and ordered
  editable sets whose values cannot move between sets. Filtering details
  remain under discussion.
- 2026-12-14: Created the draft brief. Its relative file links and focused
  Markdown lint pass; repository-wide Markdown lint reports unrelated errors.
- 2026-12-14: User chose both a query rule for matching recipes by tag type
  and a type selector that narrows tag choices.
- 2026-12-14: User chose one tag for the same name across sets, avoiding
  duplicate pills, and clarified that set buttons present known options.
  Shared-membership semantics and publication selection remain unresolved.
- 2026-12-14: User rejected multi-set membership. Food Type wins over Meal
  Type for migration and imports. Publication forms should offer both set
  add buttons and the existing tag picker, which can also find set tags.
  Cuisine and ordinary-tag collision handling remain unresolved.
- 2026-12-14: User chose Food Type, Meal Type, Cuisine precedence and reuse of
  same-name ordinary tags, promoting them into the matching set. Their existing
  recipe and publication assignments remain.
- 2026-12-14: User chose separate removal and deletion actions: removing a
  value from a set keeps it as an ordinary tag; deleting the tag follows
  existing replacement rules across assigned recipes and publications.
- 2026-12-14: User chose to block merges between different sets and make each
  set's shared color editable with a default.
- 2026-12-14: User clarified that a tag cannot be applied twice to one record
  and the faded add buttons should match their sets' colors. The current tag
  picker excludes selected IDs and database assignment keys prevent duplicates.
- 2026-12-14: User requested hiding assigned tags from that record's set
  options until removed; the shared catalog and other records are unaffected.
- 2026-12-14: Reviewed the design for unnecessary complexity. Corrected the
  lossless-migration wording and drafted explicit collision, import-preview,
  concurrency, and old-filter handling. Filter migration approach is open.
- 2026-12-14: User said older records are already migrated and that product
  choices can be made for the sole user. Chose to reset affected old filters
  instead of maintaining compatibility; clarify which data conversion the
  user intends to omit before changing the current classification plan.
- 2026-12-14: User confirmed current Food Type, Meal Type, and Cuisine values
  must be converted to tags; unrelated completed historic migrations are not
  part of this effort.
- 2026-12-14: Chose standard multi-value type filters, a non-destructive scope
  for tag choices, and versioned Recipe JSON with v1 import compatibility.
- 2026-12-15: Audited brief against codebase and resolved remaining gaps:
  sets live collapsed at the top of Settings Tags with rounded pills; block
  inline set creation when an ordinary tag has the same name; dotted,
  small-dash, and medium-dash borders per set; Tag Type includes Ordinary and
  None and applies to both recipe Query and Library search; Blank hidden for
  set scopes; update seeding/reset, whitespace normalization, and
  `expectedTagRevision` import checks; split into 5 delivery slices (11A–11E).
- 2026-12-15: User approved the Effort 11 brief and 5-slice delivery plan
  (Slices 11A–11E) and chose to pause before starting Slice 11A.
- 2026-12-15: User requested borders around expanded sets. Review found the
  approved slice order cannot safely drop old fields before later consumers
  change; import assignment concurrency, None semantics, and returning an
  ordinary tag to a set also need specification before implementation.
- 2026-12-15: Specified all four gaps. The five areas are development phases
  for one coordinated release; their changes are not independently deployable.
- Resumed on 2026-12-15 in session `ahp-session:/ac03e5f2-543e-43d9-aaab-b214e0a49221`.
- 2026-12-15: User authorized starting implementation. Began phase 11A with a
  test-first review of schema, save, migration, seed/reset, and history paths.
- 2026-12-15: Added the typed-tag database foundation, collision/assignment
  backfill, per-set color preferences, history snapshots, seed/reset behavior,
  and isolated migration tests. Kept legacy fields/categories while consumers
  are still being converted; their removal remains part of the coordinated
  cutover. Migration acceptance and typecheck passed; lint passes with existing
  warnings, and targeted Markdown lint passes. No hosted database was changed.
- 2026-12-15: Extended isolated acceptance to exercise typed tags through the
  application recipe save RPC and publication create/update RPCs, including
  typed before/after history snapshots. Added history-format coverage proving
  old classification snapshots and new typed-tag snapshots remain readable.
  Migration acceptance, focused history tests, typecheck, and Biome checks pass.
  Confirmed legacy-schema removal belongs to final phase 11E, not phase 11A.
- 2026-12-16: Completed and verified Phase 11B Settings set management,
  including ordering, shared colors, promotion/removal with assignment
  preservation, set borders, merge restrictions, and keyboard-scrollable
  values. Updated the Effort 11 brief, visual guide, and roadmap. Phase 11C is
  next; no hosted or linked database was changed.
- 2026-12-16: Ran the full tag E2E suite and focused history unit test before
  Phase 11C. Updated legacy assertions for account-seeded typed tags and
  full-catalog typed history snapshots; all 22 Chromium/Fold 6 E2E runs and
  four unit tests pass.
- 2026-12-16: Completed Phase 11C editor and private rendering work. The
  viewport-bounded typed-set picker, staged assignment, keyboard behavior,
  publication editor, private List chips, and public/print exclusion were
  verified. Focused Playwright passed 15 of 16 tests; the remaining 761px
  private-detail overflow is unchanged when the typed-tag row is removed and
  remains an unresolved existing layout issue. Updated the visual guide,
  Effort 11 status, roadmap, and checklist; Phase 11D is next.
- 2026-12-16: Reproduced and resolved the 761px responsive test failure as a
  timing race: the test sampled the old toolbar position before the
  resize-measured stacked state applied. Updated it to wait for that state
  before retaining the no-overflow assertion; both the test and companion
  heading-layout test pass in Chromium and Fold 6.
- 2026-12-16: Researched Phase 11D's current search RPC/filter path, typed tag
  data, explorer URL and saved-state validation, Query builder, tag-column
  menu, and publication-scoped recipe explorer. Revised the brief with Tag
  Type semantics, retired-state recovery, UI and test acceptance. The
  publication recipe explorer has no general Query builder, so the proposed
  smallest addition is a dedicated staged Tag Type control; awaiting approval.
  No production code or tests changed.
- 2026-12-16: User chose one dedicated staged Tag Type filter on
  publication-scoped recipe results, explicitly not a general Query builder.
  Updated the review brief; Phase 11D tests-first implementation is approved.
- 2026-12-16: Completed and locally verified Phase 11D search, Query Tag Type,
  publication filtering, Tags-column scopes, and retired-state recovery.
  Focused E2E, unit, typecheck, Biome, and local pgTAP checks passed; updated
  the visual guide, roadmap, brief, and checklist. Phase 11E remains; no hosted
  or linked database was changed.
- 2026-12-16: Rechecked current Admin Updates after the caller environment
  became available; the fetch returned nine non-completed entries and none
  matched Effort 11. Full Find/explorer-state E2E initially exposed three
  mobile toolbar alignment failures and a generic column-filter toggle
  regression. Reordered Tag Type after the marker filters and limited
  scope-aware selection semantics to Tags; the full suites then passed 82
  tests with 10 viewport-specific skips. Typecheck, isolated production build,
  focused Biome, and diff checks passed. Phase 11E remains next.
- 2026-12-16: Researched Phase 11E's current Recipe JSON and ZIP schemas,
  import preview/commit paths, conflict planning, typed-tag migration, and
  relevant tests. Confirmed the exporter is at v19 (v18 opinion colors; v19
  effective authors) while the portable-format reference stops at v17, and
  that v19 still exports legacy classification fields without `tag_type`.
  Prepared an implementation review with three internal checkpoints that
  remain one coordinated release, plus preview, concurrency, cutover, and
  recovery acceptance checks. Awaiting user confirmation before writing
  failing tests or production code.
- 2026-12-16: User confirmed the Phase 11E approach and assumptions. Added
  failing tests for JSON v2 schema/template and legacy mapping, ZIP v20
  normalization/export, and account-wide tag-reclassification counts. The
  focused v19 normalization test confirms the importer still returns v19;
  concurrency/stale-preview tests and production changes remain.
- 2026-12-16: Implemented JSON v2 and ZIP v20 compatibility, account-wide
  tag-change review, and catalog/assignment revision checks for preview and
  commit. Fixed the pending ZIP destination-selection preview state. The
  focused import suites pass 156/156; the isolated migration test passes,
  including a successful typed-tag import and full-backup restoration of all
  three set colors. Typecheck and isolated production build pass. Full lint
  still reports one import-order error in the Phase 11D explorer-state test;
  focused Phase 11E lint has warnings only. Browser visual checks were blocked
  by an authentication error from the available local app. No linked or hosted
  database changes were made.
- 2026-12-16: Cleared all repository-wide Biome diagnostics; lint checked 411
  files with no warnings or errors, and typecheck passed. The focused browser
  regression suite passed 35 tests with one Fold 6 skip. It exposed unordered
  ingredient-set records in portable exports; sorting by recipe and saved
  position fixed the failure, and the affected export test passed in both
  browser projects. The parallel suite logged Next stream-write errors, but a
  serial rerun of the affected query tests had none. Authenticated import-flow
  screenshot checks and the coordinated local cutover/recovery rehearsal
  remain.
- 2026-12-16: Rechecked the local browser endpoint. The earlier 401 came from
  port 44847, whose listener is VS Code; there was no app listener on ports
  3000 or 3001 at that time. After the user started the app on port 3000,
  `/settings` returned the normal sign-in page at `/` with HTTP 200. No
  credentials were entered. Authenticated visual and import-flow checks
  remain.
- 2026-12-16: After the user signed in, inspected the staged Recipe JSON v2
  tag-reclassification preview at 1024×720 and 390×844 CSS pixels. The dialog
  fit within both viewports with no document overflow; it showed an ordinary
  tag becoming Food Type, and cancellation reported “Import cancelled.” The
  publication still contained only its original recipe. The targeted
  authenticated database ZIP-import and JSONC-import E2E tests passed on
  Chromium and Fold 6, with axe checks on Chromium and mobile overflow
  assertions on Fold 6. The test backend was confirmed local and the tests
  used disposable accounts. No hosted or linked database was changed.
- 2026-12-16: Before the final cutover, a read-only scan found active legacy
  classification consumers in Settings picklist management, recipe data and
  search, database/JSON import routines, recipe save/copy RPCs, and history
  snapshots. These must be retired or rewritten before dropping the column and
  categories. No schema migration was applied to the active local database.
- 2026-12-16: Updated recipe and history E2E fixtures to save Food Type, Meal
  Type, and Cuisine as typed tags. Replaced the obsolete classification
  picklist merge history case with an ordinary-tag merge case so multi-recipe
  history snapshots remain covered. The first focused Chromium run exposed a
  stale history-text expectation; after correcting it, both targeted history
  tests passed. At that checkpoint, the cutover migration and isolated
  rehearsal remained unfinished; no migration was applied to the active local
  database.
- 2026-12-16: Implemented the Phase 11E3 schema cutover and iterated on its
  isolated rehearsal. Corrected dynamic function-rewrite anchors, new-account
  picklist revision seeding, deferred-trigger ordering, and the account-reset
  SQL fixture. The isolated migration and its schema/data, history,
  concurrency, seeding, and reset checks pass. Removed stale publication URL
  type entries and updated unit fixtures for retired fields/categories.
  Focused unit tests passed 27/27; typecheck passed; repository-wide Biome
  checked 411 files with no diagnostics; the isolated production build and
  `git diff --check` passed. Markdown lint reported 19 diagnostics in
  unrelated files and none in the changed docs. No active local, hosted, or
  linked database was changed. The active-local app cutover and recovery
  rehearsal still need explicit authorization.
- 2026-12-16: Applied the corrected cutover migration to the authorized local
  database and restored synthetic fixtures (51 recipes, 7 publications).
  The full database suite passed 26 files/388 tests; typecheck and
  repository-wide Biome passed. A post-cutover run of tag/history browser
  tests passed 15/36 and failed 21, mostly on missing UI content, non-reacting
  controls, or loading pages. The existing port 3000 listener is in this
  workspace, but its Next HMR WebSocket handshake fails; browser validation is
  paused pending permission to restart the server. No hosted or linked
  database was changed.
- 2026-12-16: The user authorized restarting the existing local app server.
  Logs identified the origin mismatch: Next was configured for `localhost`,
  while the browser run used `127.0.0.1` and HMR was blocked. Rerunning against
  `localhost` passed 34/36 tag/history tests; the two remaining cases shared
  an outdated list-row count assertion. Updated it to count selected tag
  chips and verify the tag input separately. The complete tag/history suite
  then passed 36/36; database ZIP, JSONC, and import-commit checks passed 6/6.
  Typecheck, Biome lint (411 files), and `git diff --check` passed.
  Repository-wide Markdown lint still reports 19 unrelated diagnostics. No
  hosted or linked database was changed.
- 2026-12-16: Read-only production migration checks showed history through
  `20270119000000`; the seven typed-tag migrations are pending. The remote
  dry-run listed exactly `20270120000000` through `20270126000000` and stated
  that migrations would not be pushed. This confirms migration ordering only;
  it does not execute SQL or verify production data/schema compatibility. No
  hosted or linked database was changed.
- 2026-12-16: The current Admin Updates fetch returned nine non-completed
  entries and none matched the user-directed post-cutover refinement. The user
  approved the approach: add tag chips to Find/publication Details tables,
  make chips pill-shaped and ordinary chips borderless, and add tag-only
  fallback search for English stopword queries. Inspection of the signed-in
  local app confirmed `bread` returns seven recipes and `at` returns none,
  while the Tags Query filter finds the **At** recipe. The staged Query color
  behavior matches its documented contract and remains unchanged.
- 2026-12-16: Completed the approved post-cutover polish. A read-only local
  function check showed the fallback migration had updated the pre-advanced
  search function and facets but not the separately copied public RPC; an
  initial hypothesis about a distinct 3-argument overload was disproved
  because the schema has no such function. Added and applied a follow-up
  migration for the active public RPC. The `at` search now returns one recipe.
  Find/publication Details chip E2E and tag styling E2E passed, along with
  typecheck and targeted Biome; desktop/mobile inspection confirmed wrapping
  without page-level horizontal overflow. Bumped package metadata to 1.31.0
  for Effort 11. Repository Markdown lint reports 19 unrelated existing
  diagnostics after the new trace entry's formatting was corrected.
  Production migration/data compatibility remains unverified; no hosted or
  linked database was changed.
- 2026-12-17: The user noted that Food Type and Meal Type chip borders were
  much less visible than Cuisine. Browser-computed styles confirmed they were
  1px versus 2px. Updated both to 2px while preserving their dot/dash patterns
  and colors; focused E2E passed in Chromium and Fold 6, and the live Find page
  shows all three set borders at 2px without horizontal overflow. Bumped the
  small visual refinement to app version 1.31.1. Production migration
  compatibility remains unverified.
- 2026-12-17: The user spotted that Meal Type and Cuisine still looked alike.
  Confirmed that native CSS `dashed` borders have no separate small/medium
  dash-length control at equal widths. Changed Cuisine to a solid border,
  kept Food Type dotted and Meal Type dashed, and renamed the pattern metadata
  accordingly. The focused editor and Settings tests passed 4/4 across
  Chromium and Fold 6; the live Find page showed all three distinct styles.
  Bumped app metadata to 1.31.2. Production migration compatibility remains
  unverified.
- 2026-12-17: The user specified that visible typed tags must appear Cuisine,
  Food Type, Meal Type, then ordinary tags, omitting unset groups. Added
  failing editor-order tests, implemented stable display ordering in the
  shared editor and chip renderer, and updated the visual guide, comprehensive
  reference, decision log, and Effort 11 brief. Focused E2E passed 4/4 across
  Chromium and Fold 6; typecheck, Biome, changed-file Markdown lint, and
  `git diff --check` passed. Bumped app metadata to 1.31.3. No hosted or linked
  database changed; production migration compatibility remains unverified.
- 2026-12-17: The user requested swapping Food Type and Meal Type border
  patterns. Updated the shared set metadata and expected Simple List ordering;
  focused editor, List, and Settings E2E passed 6/6 across Chromium and Fold 6.
  The signed-in Find screenshot showed dashed Food Type and dotted Meal Type
  chips, with Cuisine solid. Updated the visual guide, comprehensive reference,
  Effort 11 brief, and version to 1.31.4. Typecheck, Biome, Markdown lint for
  seven changed documents, and `git diff --check` passed. No hosted or linked
  database changed.
- 2026-12-17: The user requested changing the Tags filter scope label and
  adding All/Any matching. Confirmed the shared filter's current OR behavior,
  existing Blank handling, URL-backed search, and saved-state validation.
  Added a proposed review section to the Effort 11 brief; no production code or
  canonical product contract changed. Waiting for confirmation of Blank
  semantics and remembered-state persistence.
- 2026-12-17: The user clarified that tag-type scope is separate from the
  Result selector, specified Blank exclusivity in All mode, and confirmed
  persistence. Revised the brief; the remaining decision is how to resolve an
  already-mixed Any-mode draft when switching to All. No production code or
  canonical product contract changed.
- 2026-12-17: The user chose to preserve both selections during an Any-to-All
  switch but requested an active rejection with information rather than
  silently blocking the switch. Revised the brief to allow the mode change,
  announce the conflict, and reject Apply without changing applied state.
  Waiting for approval before implementation.
- 2026-12-17: The user suggested resolving the Any-to-All conflict with an
  explicit two-choice prompt plus Cancel. Revised the brief: Keep selected
  tags removes Blank, Keep Blank removes actual tags, and Cancel stays in Any;
  changes remain staged until Apply. Waiting for approval.
- 2026-12-17: The user specified that the scope and Result selectors must share
  one row and each use half the current filter pane width. Added this layout
  and desktop/mobile fit checks to the review brief; waiting for approval.
- 2026-12-17: The user approved the complete filter behavior, choice prompt,
  equal-width layout, persistence, and scope. Began tests-first implementation;
  no production code has yet changed.
- 2026-12-17: Implemented the approved Any/All tag Result mode and corrected an
  Escape event-ordering bug so Escape closes the choice dialog without closing
  its parent filter. The additive local database acceptance test passed 13/13;
  the full database suite passed 27 files/401 tests. The full unit suite passed
  825/825, typecheck passed, and Biome checked 411 files with no diagnostics.
  Desktop and mobile browser cases passed individually; one combined desktop
  run hit the 30-second timeout, then passed alone in 17.8 seconds with a
  60-second ceiling. The mobile case now uses a populated tag facet. Bumped
  app metadata to 1.31.5. The broad accessibility run remains incomplete and
  production migration compatibility remains unverified; no hosted or linked
  database was changed.
- 2026-12-17: Set the long desktop filter scenario's timeout to 60 seconds after
  one combined run exceeded 30 seconds. The final desktop/mobile Chromium run
  passed 2/2; axe reported no violations in the filter popover or transition
  dialog. The isolated production build passed, generated `.next-validation`
  TypeScript includes were removed from `tsconfig.json`, five changed Markdown
  files linted cleanly, and `git diff --check` passed. The broader accessibility
  run remains incomplete.
- 2026-12-17: Inspected the populated mobile filter screenshot: the sample tag,
  both selectors, and Apply controls fit within the filter pane without
  viewport overflow. Removed the temporary screenshot and test instrumentation.
- 2026-12-17: Rechecked repository-wide Markdown lint: it still reports 19
  diagnostics, all in unrelated files; all five changed Markdown documents
  pass targeted lint.
- 2026-12-17: Audited the remaining Effort 11 contracts and found stale Any-
  only wording in the brief and decision log, plus ambiguous wording about
  other column facets. Updated those documents and the comprehensive reference
  to distinguish the Tags-only Result selector from facet calculations. Added
  E2E checks that Find and publication clear actions return from All to Any,
  including the mobile clear controls. The focused unit tests passed 37/37;
  desktop passed isolated and mobile passed, while one combined desktop run
  timed out at 60 seconds. Typecheck passed; the configured Markdown check
  scanned 276 files and reported 19 diagnostics, all outside the 10 related
  documents.
