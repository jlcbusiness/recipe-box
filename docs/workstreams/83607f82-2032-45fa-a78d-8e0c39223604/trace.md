# Purpose: Implement trusted-density refresh and derived amounts

## Session 83607f82-2032-45fa-a78d-8e0c39223604 — 2026-12-17

- Read Admin Updates setup instructions and checked configured HTTPS host credential injection without displaying the URL or key.
- Sent one read-only GET request to the configured Admin Updates endpoint; matched Feature `c864291c-34c8-47b6-be26-6b8686110d30`.
- Checked `git status --short --branch`; repository was clean on `main` before documentation changes.
- Read the roadmap's Mandatory Slice Preparation, Standing Rules, and Completion Rule; read the First-Draft Specification, Slice 15 brief, density-profile and Count/Things briefs, and relevant product, data, design, visual, and decision references.
- Inspected current density rules, recipe editor and reader, recipe data loading and serialization, the density migration, and existing unit/E2E acceptance tests.
- Read the current shared recipe-edit page and captured its desktop state; no interaction or data changes were made in the browser.
- Wrote the Effort 13 review brief and this continuity checkpoint. No production code, database, or Admin Updates tracker entry was changed.

## Session 83607f82-2032-45fa-a78d-8e0c39223604 — 2026-12-17 follow-up

- User requested Volume precedence and replacing Weight for recipe rows that have both dimensions and a trusted density; private print remains unchanged.
- User confirmed that, in their recipes, paired Weight values with a trusted density were derived and should be removed. The brief records this direction and asks whether the rule applies across all accounts because the migration would affect account-owned recipe data globally.
- No production code, database, or Admin Updates tracker entry was changed.
- User approved the one-time cleanup across all accounts and specified that new databases should have no legacy pairs to clean up. The brief now states that normal fresh setup may run the ordered migration as a no-op, and the cleanup is never repeated as a runtime operation.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17: Implementation and verification

- Implemented save filtering, private reader/edit-load derivation, accessible
  reader cue, standalone-output stripping, and the isolated one-time migration.
- `npm run typecheck` passed. Focused Vitest coverage passed: 73 tests across
  density, ingredient, public projection, export, and portable-data suites.
- `npm run test:migration:trusted-density-refresh` passed its owner-boundary,
  no-density, Weight-only, recipe-version/history, and repeat-run checks.
  No hosted or linked database was changed.
- Targeted `npx biome check` passed for changed code and tests.
- Focused Playwright saved-recipe refresh passed on Chromium and Fold 6. The
  separate editor journey reproduced its existing precision mismatch before
  later assertions: `1.88` vs `1.9` on Chromium, `17.14` vs `17.1` on Fold 6.
- The last full `npm run lint:md` run reported 40 violations, including
  unrelated repository guidance and older workstream records. Targeted
  Markdown lint passed for product references, current-work, and checklist;
  older trace entries retain their pre-existing line-length violations.
- `npm version minor --no-git-tag-version --ignore-scripts` advanced the
  package from 1.31.6 to 1.32.0. Product references now document the verified
  behavior and migration boundary.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17: Synthetic density fixture

- Counted ingredient occurrences in the checked-in synthetic fixture. Eight
  ingredients exceed the 10th-place frequency; six tie at 15 occurrences, so
  all 14 were selected.
- Added representative density data for the primary fixture owner in the
  repeatable seed script and documented the fixture-only values.
- `npm run seed:synthetic -- --local --dry-run` validated the local loopback
  target and primary catalog without writing.
- The first `npm run seed:synthetic -- --local` applied 14 densities. It
  reported one fixture recipe updated; no accounts or photos were created.
- A second local seed reported 51 recipes unchanged and all 14 densities
  unchanged, confirming idempotence. No hosted or linked database was used.
- Targeted Biome, Markdown lint for the synthetic-data guide, and
  `git diff --check` passed.

## 2026-12-17 — Reader and Settings UI follow-up

Session: `83607f82-2032-45fa-a78d-8e0c39223604`

- Pre-change targeted E2E confirmed the existing reader cue and non-editable
  desktop equation; the updated assertions failed as expected.
- `npm version patch --no-git-tag-version --ignore-scripts`: updated to
  1.32.1 without running scripts or creating a tag.
- Final focused Playwright command for Settings and saved-recipe reader
  journeys: 4 passed across Chromium and Fold 6.
- `npm run typecheck`: passed.
- `npx biome check` on the changed UI and E2E files: passed.
- `git diff --check`: passed.
- `npm run lint:md`: 32 existing diagnostics in guidance and workstream
  records; no changed product-reference files were reported.
- Browser checks at 1280px and 390px confirmed the equation opens editing,
  has no title, uses a generic accessible label, and highlights the name.
  At mobile width, long names truncate without overlapping the density value.

## 2026-12-17 — Equation hover correction

Session: `83607f82-2032-45fa-a78d-8e0c39223604`

- A new Chromium assertion failed before the fix: hovering changed the equation
  from its base ink color and no underline to leaf green and an underline.
- Removed hover decoration from both equation buttons while keeping the row
  selector that highlights the ingredient name and the keyboard focus ring.
- Focused Settings E2E passed on Chromium; TypeScript and targeted Biome passed.
- Browser computed styles confirmed the equation remains unchanged on hover,
  the ingredient name is underlined, and the equation has no title tooltip.

## 2026-12-17 — Inline editor alignment correction

Session: `687317e3-43f7-4676-9db5-02b915c9ccfb`

- Scoped the existing-row editor layout so separators and the density preview
  center with the amount controls, the preview follows the final dash, and
  Save/Cancel remain at the row's far edge.
- Added geometry assertions and updated the comprehensive Settings, visual
  design, and Slice 15 contracts.
- Focused Settings E2E passed on Chromium and Fold 6, including the geometry
  assertions.
- `npm run typecheck`, targeted `npx biome check`, and `git diff --check`
  passed. Biome's initial selector-order warnings were resolved by placing
  scoped overrides after their base selectors.
- `npm run lint:md` reported 32 pre-existing diagnostics in guidance, prompt,
  and older workstream lines; no newly added lines were reported.
- Canceled the unsaved Red Pepper Flakes browser edit; its saved density
  remained unchanged.

## 2026-12-17 — Exact density editor precision

Session: `687317e3-43f7-4676-9db5-02b915c9ccfb`

- Updated density-derived editor values to use the exact input formatter rather
  than reader display rounding. Added scalar/range and weight-source
  serialization coverage.
- Updated browser assertions for exact editor values, preferred-unit reader
  display, and opening an existing mobile ingredient row before editing it.
- The full trusted-density Playwright file passed: 12 tests on Chromium and
  Fold 6. The focused density/measurement/ingredient unit suites passed:
  82 tests.
- `npm run typecheck`, targeted `npx biome check`, and `git diff --check`
  passed. The app patch version advanced to 1.32.2.
- Full Markdown lint remained at 32 existing diagnostics; no new lines in the
  updated docs or continuity notes were reported.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17

- Read the shared recipe editor in read-only mode. The snapshot exposed
  floating-point artifacts in derived gram text and showed footer version
  1.32.2; no remote recipe edits were made.
- Added unit cases for one-decimal scalar/range display, exact internal
  conversions, and screenshot-representative floating-point artifacts. The
  cases failed before the implementation change, then passed.
- Updated the density derivation formatter, E2E expectations, Comprehensive
  Reference, Slice 15, Effort 13 brief, and delivery roadmap.
- `npx vitest run tests/unit/density-rules.test.tsx`: 13 passed.
- `npx playwright test tests/e2e/ingredient-density-ui.spec.ts --project=chromium --project="Fold 6"`: 12 passed.
- `npm run typecheck`, targeted `npx biome check`, and `git diff --check` passed.
- `npm run lint:md` checked 287 Markdown files and reported 32 existing
  diagnostics; none were in the changed product documents.
- `npm version patch --no-git-tag-version --ignore-scripts` returned v1.32.3.
  A metadata check confirmed package.json, package-lock.json, and the lockfile
  root all report 1.32.3.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17: Divide ratio wrapping

- The focused Divide E2E check first failed at 1094px. A spacing-only change
  still wrapped the remainder; measured cell content was 111.7px.
- At 761-1199px, ordinary ingredient tables now allocate more width to Divide
  by modestly reducing Preparation and Alternative / note. The compact gap
  returned to 1mm.
- Chromium and Fold 6 pass at 1094px, 1210px, and 1410px. Captured screenshots
  show the common remainders on one line, inside Divide.
- Updated the visual guide, comprehensive reference, and DLC 38 brief.
  `npm version patch --no-git-tag-version --ignore-scripts` returned v1.32.4.
- `npm run typecheck`, targeted Biome, and `git diff --check` passed.
  Full Markdown lint reports 32 existing diagnostics; changed product docs
  were not flagged.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17: Preview version check

- Opened the shared Vercel route read-only. Its sign-in page footer reported
  v1.32.3; local package metadata is v1.32.4.
- No deployment or hosted recipe write was attempted. If the screenshot is
  from this preview, a server restart will not update it.

## Session `83607f82-2032-45fa-a78d-8e0c39223604` — 2026-12-17: Decimal remainder regression

- Added the screenshot's `0.03 cup` remainder to the focused Divide E2E test.
  It first wrapped at 1094px and 1210px.
- Desktop Divide controls now use 0.5mm gaps; at 1200-1299px, Divide receives
  one additional percentage point from Alternative / note.
- Chromium and Fold 6 pass at 1094px, 1210px, and 1410px. Screenshots show
  `¾ tsp`, `1 TBSP`, and `0.03 cup` on one line inside Divide.
- Updated visual-design, comprehensive-reference, and DLC 38 contracts.
  Markdown lint remains at 32 existing diagnostics; `git diff --check` passes.
