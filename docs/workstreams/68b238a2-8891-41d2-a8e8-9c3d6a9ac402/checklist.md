# Purpose: Design classification values as typed tags

- [x] Research current metadata, tags, search, and import contracts.
- [x] Record the proposed direction and open decisions in a draft brief.
- [x] Resolve filtering, tag identity, JSON representation, and other material decisions.
- [x] Revise and obtain approval of an implementation brief and delivery slices.
- [x] Specify the reviewed cutover, import concurrency, filter, and set re-entry gaps.
- [x] Implement and verify phase 11A (typed-tag schema, migration,
  seeding/reset, save/history support). Final legacy-field removal is deferred
  to the coordinated phase 11E cutover after all consumers are migrated.
- [x] Implement and verify phase 11B (Settings tag-set management, rounded pills, set colors, borders).
- [x] Implement and verify phase 11C (unified editor UI, ghost add buttons,
  detail/List chips). Responsive detail coverage waits for the stacked layout
  before asserting the page fits; the strict no-overflow assertion passes.
- [x] Research Phase 11D search, Query, explorer-state, and filter-menu
  patterns; revise the brief with proposed behavior and acceptance checks.
- [x] Resolve the Phase 11D review: add one dedicated, staged Tag Type filter
  to publication-scoped recipe results, without a general Query builder.
- [x] Write focused failing tests for Tag Type search, filter scopes, and
  retired saved-state/link recovery.
- [x] Implement and verify phase 11D (search, Query Tag Type, column scope filter, retired-filter reset).
- [x] Research current Recipe JSON and ZIP formats, import planning, previews,
  conflict handling, and Phase 11E cutover dependencies.
- [x] Prepare the Phase 11E implementation review with internal checkpoints,
  compatibility rules, preview/concurrency safeguards, and acceptance checks.
- [x] Obtain user confirmation of the Phase 11E approach before writing
  failing tests or production code.
- [x] Add failing tests for Recipe JSON v2 schema/template and legacy mapping,
  ZIP v20 normalization/export, and tag reclassification impact counts.
- [x] Add failing tests for stale catalog/assignment revision rejection and
  atomicity before implementing preview and commit changes.
- [x] Clear repository-wide Biome diagnostics and confirm typecheck passes.
- [x] Implement and verify phase 11E compatibility and import-review
  safeguards (Recipe JSON v2, ZIP v20, preview and revision checks).
- [x] Run authenticated ZIP database-import and JSONC import E2E, plus
  accessibility/overflow checks on Chromium and Fold 6.
- [x] Inspect the staged JSON v2 tag-reclassification review at desktop and
  mobile sizes; cancel without committing.
- [x] Remove active legacy-field and classification-picklist consumers from
  app code and SQL functions before the final schema migration; retain only
  explicit legacy-import compatibility.
- [x] Implement and verify the final schema cutover in an isolated migration
  rehearsal; confirm canonical tags, assignments, history, and seeding survive.
- [x] Apply the final cutover to the active local database after explicit
  authorization, restore synthetic fixtures, and pass the full database suite.
- [x] Complete focused post-cutover browser coverage: tag/history passed 36/36,
  and database ZIP, JSONC, and import-commit checks passed 6/6. Hosted cutover
  requires separate authorization.
- [x] Update related product contracts and roadmap after verification.
- [x] Add failing search coverage for stopword-only tag names and Details-table
  chip rendering and styles.
- [x] Implement the tag-name search fallback and render tag chips in Find and
  publication Details tables; patch the active public search RPC in a
  follow-up migration.
- [x] Update the canonical search and visual contracts; verify desktop/mobile
  rendering, focused tests, typecheck, and lint.
- [x] Make all typed-set chip borders 2px for consistent visibility; verify
  each set in Chromium and Fold 6.
- [x] Give each typed set a visibly unique border style: dotted, dashed, and
  solid; verify chip and Settings rendering.
- [x] Order visible tag groups Cuisine, Food Type, Meal Type, then ordinary
  tags; verify editor and detail ordering across Chromium and Fold 6.
- [x] Swap Food Type and Meal Type border patterns; verify editor chips,
  Simple Lists, and Settings set values.
- [x] Approve the Result mode, accessible Any-to-All choice prompt, and
  equal-width side-by-side selectors.
- [x] Add failing parser, saved-state, database, and UI tests for Any/All
  semantics, Blank exclusivity, and the transition prompt.
- [x] Implement and verify the approved staged tag-match filter in Find and
  publication recipe explorers.
- [x] Reconcile the current Any/All contracts and verify clear-mode resets in
  desktop and mobile Find and publication explorers.
