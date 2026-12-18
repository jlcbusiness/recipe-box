# Purpose: Implement trusted-density refresh and derived amounts

## Progress History

- 2026-12-17: Fetched the latest Admin Updates entries and matched the requested
  unarchived Feature. Existing editor derivation was transient, and private
  recipe loading already fetched the current density.
- 2026-12-17: Prepared the [Effort 13 review brief](../../plans/slices/updates/effort-13-trusted-density-refresh.md)
  before production changes. Initially recommended treating all existing
  pairs as manual because saved data had no derivation provenance.
- 2026-12-17: The user revised the intended behavior and confirmed existing
  paired Weight values with a trusted density were derived. After the
  account-wide boundary was clarified, the user approved removing Weight from
  those legacy pairs; pairs without density remain manual.
- 2026-12-17: Implemented save filtering, private reader/editor re-derivation,
  display-only output stripping, and the one-time migration. Focused unit,
  typecheck, migration, and Biome checks pass.
- 2026-12-17: The saved-recipe refresh browser journey passes on Chromium and
  Fold 6. The separate editor journey still hits the known precision mismatch
  (`1.88` vs `1.9`; `17.14` vs `17.1`) before its later assertions.
- 2026-12-17: Reconciled the product references and roadmap, and bumped the
  feature version from 1.31.6 to 1.32.0. Targeted Markdown lint passed for the
  product references, current-work record, and checklist. The full lint run
  also reports pre-existing violations in unrelated files and older trace
  entries.
- 2026-12-17: Final targeted Markdown checks passed for the product references
  and continuity records. The appended trace section passed structural lint
  with legacy line-length violations excluded; `git diff --check` passed.
- 2026-12-17: Seeded representative densities for the primary synthetic
  fixture owner, including all ingredients tied at the 10th rank (14 total).
  The first seed run refreshed one recipe; the repeat run changed no recipes
  and confirmed all 14 density rows were unchanged.
- 2026-12-17: The user requested no derivation cues in recipe view and direct
  equation-to-edit behavior in Trusted Densities. The reader keeps its
  output-filtering marker without a visible or screen-reader cue; the equation
  is an accessible edit button without a tooltip. Mobile name/value overlap was
  also prevented. Focused Chromium and Fold 6 E2E checks, TypeScript, and
  Biome pass; app version is 1.32.1.
- 2026-12-17: A user screenshot showed the equation itself turning green and
  underlined on hover. Removed that equation styling while preserving the
  ingredient-name highlight and keyboard focus ring. The new regression
  assertion failed before the correction and passes afterward.
- 2026-12-17: The user reported misaligned separators and a far-right density
  preview in the existing-row editor. Scoped the layout correction to that
  editor, added geometry assertions, and updated the Settings contracts.
  Chromium and Fold 6 E2E, TypeScript, Biome, and whitespace checks pass. Full
  Markdown lint remains at 32 pre-existing diagnostics. The shared browser's
  unsaved Red Pepper Flakes edit was canceled without changing saved data.
- 2026-12-17: The full Effort 13 test audit found density-derived editor
  amounts were rounded with the reader formatter, contrary to the exact-input
  contract. Switched them to input formatting, added scalar/range and reverse
  serialization tests, corrected reader display and mobile-row assertions,
  and bumped the app to 1.32.2. All 12 density E2E tests, 82 focused unit
  tests, TypeScript, and targeted Biome pass.
- 2026-12-17: A read-only shared-page snapshot showed floating-point artifacts
  and excess decimals in derived gram inputs (footer version 1.32.2); the
  hosted recipe was not edited. Derived gram text now displays at most one
  decimal while `derivedQuantity` keeps exact conversions. Added scalar/range
  regression checks and updated desktop/mobile expectations; 13 focused unit
  tests and 12 density E2E tests pass, as do TypeScript, targeted Biome, and
  whitespace checks. The patch version is 1.32.3. Full Markdown lint still
  reports 32 existing diagnostics; deployment of 1.32.3 remains unverified.
- 2026-12-17: The new Divide regression still wrapped at 1094px after a
  spacing-only adjustment; measured cell content was 111.7px. Narrow desktop
  tables now give Divide more space by modestly reducing Preparation and
  Alternative / note. Chromium and Fold 6 pass at 1094px, 1210px, and 1410px;
  screenshots confirm the common remainders stay on one line inside Divide.
  Updated the contracts and bumped the local patch version to 1.32.4.
- 2026-12-17: The shared Vercel route's footer reported v1.32.3, while local
  package metadata is v1.32.4. If the screenshot is from that preview, it is
  showing a build from before the local layout change. No deployment or recipe
  write was made.
- 2026-12-17: Added the screenshot's exact `0.03 cup` remainder to the E2E
  regression. It wrapped at 1094px and 1210px; 0.5mm desktop gaps and an
  additional Divide-width allocation through 1299px now keep it on one line.
  Chromium and Fold 6 pass at 1094px, 1210px, and 1410px, with screenshots
  reviewed. Updated the visual contracts; the local version remains 1.32.4.

## Save Point

- **Goal/status:** Complete locally in version 1.32.4: trusted-density refresh,
  requested reader/Settings refinements, derived-gram precision, and
  responsive Divide layout are implemented and verified.
- **Repository/branch:** `jlcbusiness/recipe-box`, `main`.
- **Current step:** Complete; no further implementation action remains.
- **Last verified result:** The focused Divide E2E test passes on Chromium and
  Fold 6 at 1094px, 1210px, and 1410px, including the screenshot's `0.03 cup`
  remainder. Screenshots confirm one-line layout within Divide. TypeScript,
  targeted Biome, and `git diff --check` pass. Package and lockfile metadata
  verify as 1.32.4. Full Markdown lint still reports 32 existing diagnostics;
  no changed product document is flagged. The shared Vercel route reports
  v1.32.3.
- **Next action:** Check the layout on a build containing v1.32.4. No
  deployment or hosted recipe change was made.
- **Checklist:** [checklist](./checklist.md)
- **Execution trace:** [trace](./trace.md), session
  `83607f82-2032-45fa-a78d-8e0c39223604`, last action: responsive Divide
  layout correction and preview-version check.
