# Purpose: Prepare, review, implement, and verify recipe links as ingredients

## Progress History

- 2026-12-06: Resumed in session `0921d1bb-9f14-4c8a-a078-4520b815b11e`.
  Verified the focused unit tests (93 passing, 7 failing on the expected missing
  serialization, export, and import behavior) and the tagged E2E tests (4
  failures across desktop and mobile, blocked by save-RPC validation and the
  missing `##` picker). No production files have changed.
- 2026-12-06: Confirmed the live Admin Updates Feature entry and researched
  existing recipe ingredient identity, recipe-link lifecycle, privacy, and
  recovery patterns. Drafted one review brief because the change is a single
  end-to-end flow despite affecting several layers; no production code is
  approved yet.
- 2026-12-06: Replaced the review brief's jargon about a “vertical feature”
  with the concrete select, save, reopen, and follow-link user journey after
  the user requested clarification. Approval is still pending.
- 2026-12-06: The user approved the brief and specified `##` for recipe
  selection, Count 1 as the initial amount, no Preparation, and separate Pairs
  With semantics. Updated the brief and began implementation preparation.
- 2026-12-06: Refetched the live Admin Updates list and reconfirmed the target
  feature is active. The user confirmed `##` as the recipe-picker trigger,
  keeping Pairs With separate, and using the existing Alternative / note field
  for recipe adjustments. The brief already matches these decisions; no
  production code has changed.
- 2026-12-06: The user added a private **Used in** subsection for recipes that
  contain the current recipe as an ingredient. Updated the brief to match the
  accepted behavior: alphabetized sources, active sources linked, trashed
  sources shown as text, omitted when empty, and never exposed publicly. The
  existing “Paired with this recipe” subsection is the implementation
  precedent, but remains separate.
- 2026-12-06: Implemented the recipe-link flow and local migration, including
  `##` selection, Count 1/no Preparation defaults, private Used in, public
  text-only projection, search/history, and transfer behavior. Chromium and
  Fold 6 acceptance tests, focused unit tests, database tests, typecheck, and
  isolated production build pass. Screenshot review led to matching the
  existing green, underlined link treatment. Updated the reference docs and
  app version to 1.30.0; the migration remains local only.
- 2026-12-06: Reordered private recipe detail to Notes/Nutrition, Used in,
  Pairs With, then References, and updated the focused E2E assertion and layout
  contracts. The order assertion passed on Chromium and Fold 6; Chromium's
  complete test passed, while Fold 6 later failed at a separate ingredient-row
  `listitem` lookup after the target was trashed.
- 2026-12-06: Grouped Notes, Used in, Pairs With, and References in the private
  supporting column beside Nutrition on desktop, with full-width fallback when
  Nutrition is absent and initial supporting-content-first mobile stacking
  (later refined so References follows Nutrition). Updated
  the design guide, comprehensive reference, effort brief, and responsive E2E
  coverage. Chromium passes; Fold 6 reaches and passes the new layout checks,
  then intermittently fails later at the existing ingredient-row locator after
  target trash. One isolated Fold 6 run passed fully. At 761px, the page still
  has horizontal overflow from its recipe-title/action header above the changed
  sections; the new columns fit within the viewport.
- 2026-12-06: The user requested References last on mobile and chose aligned
  visual and screen-reader reading order. The new E2E assertion failed against
  the old order; after the responsive rendering adjustment, both tagged
  Chromium tests pass, including the 1024px, 761px, 760px, and 390px checks.
  TypeScript passes, and targeted Biome passes with three existing
  specificity warnings. The two inspected integrated-browser recipes had no
  References section, so no updated screenshot was captured; the E2E geometry
  and visible heading assertions verify the changed order.
- 2026-12-06: Reconciled stale detail-versus-edit ordering in the decision log
  and Slice 11, and corrected the ingredient reorder test's exact-suggestion
  expectation. One combined run timed out while the source-links save was still
  pending; the isolated test and a subsequent combined run passed, with all 11
  affected Chromium tests green. Typecheck passed; targeted Biome retained
  three CSS specificity warnings. Product Markdown files lint clean; existing
  findings remain in the workstream checklist and trace.

## Save Point

- **Goal/status:** Feature, clarified private-detail layout, and related docs
  and tests are implemented locally in app version 1.30.0. The migration has
  not been applied to a hosted database.
- **Repository/branch:** `jlcbusiness/recipe-box`, `main`.
- **Current step:** Completed the responsive References order, documentation
  reconciliation, and affected test updates.
- **Last verified result:** The combined Chromium run passed all 11 tests in
  `ingredient-rows.spec.ts` and `source-links.spec.ts`; `npm run typecheck`
  passed. Targeted Biome exited successfully with three existing CSS
  specificity warnings. Product Markdown files lint clean; the workstream
  checklist and trace retain existing lint findings. Focused unit tests passed
  111 tests earlier in this effort.
- **Next action:** No implementation remains. Fold 6 was not rerun for the
  latest mobile ordering; the existing 761px title/action header overflow is
  outside scope. The inspected recipes lacked References, so a References-
  present screenshot was not captured. The migration remains local only.
- **Checklist:** [checklist.md](./checklist.md)
- **Trace:** [trace.md](./trace.md), latest entry: final E2E, type, lint, and
  documentation validation in session `0921d1bb-9f14-4c8a-a078-4520b815b11e`.
