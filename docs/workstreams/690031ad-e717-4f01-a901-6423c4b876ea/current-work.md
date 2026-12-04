# Purpose: Implement Admin Update sort and filter by tags

## Progress History

- 2026-12-02 — Matched the fresh Admin Updates entry and found that Query
  already supports Tag filtering and the database already supports Tag sorting.
  Search-mode availability depends on the optional Tags column, so the proposed
  change focuses on direct Search-mode controls. No production code or tracker
  entry has been changed.
- 2026-12-02 — The user clarified that this is not Tags-only: every visible
  recipe column must be filterable and sortable in Find and publication-scoped
  recipe lists, with filters staged until Apply. The first brief was revised.
  Source review confirms mobile Details already uses visible-column facets,
  while desktop filter controls use limited field maps; the visual guide's
  desktop contract needs reconciliation after approval. No production code has
  been changed.
- 2026-12-02 — The user raised pre-inventorying facet values as a possible
  performance improvement. The current generic facet RPC already batches
  visible-column values at Details page load and computes them against the
  current query, filters, and publication. A persistent inventory would also
  need to track recipe edits and assignments, not just code, picklist, and tag
  changes; the brief now presents reuse of request-time facets as the
  recommended baseline and awaits the user's decision.
- 2026-12-02 — The user chose the existing request-time facet query and no
  persistent inventory/cache for this effort. The remaining review concerns
  are column-by-column backend support, performance with all columns visible,
  and reconciling the desktop visual contract. The brief records those checks
  and awaits approval before implementation.
- 2026-12-02 — The user asked whether those concerns belong in the brief. Added
  an explicit risks-and-mitigations section covering capability drift, query
  latency, field-specific semantics, and the documentation conflict. Awaiting
  approval; production code remains untouched.
- 2026-12-02 — The user approved the revised scope and request-time facet
  strategy for implementation. Proceed with a complete visible-column audit,
  focused tests, implementation, and verification within the approved
  boundaries.
- 2026-12-02 — Implemented filter and sort controls for every visible Details
  column in Find and publication lists, with staged filters and batched
  request-time facets. Added and locally applied the Made/Last Made preference
  migration; no remote migration was run. Focused browser tests and typecheck
  passed, the app version is 1.27.0, and the brief, visual guide, assessment,
  and roadmap now record the implementation. Dedicated performance and
  comprehensive accessibility checks remain unverified.
- 2026-12-02 — The user clarified that Tags are multi-select values, not
  comma-joined sets. Added an E2E case that failed before the fix because the
  Blueberry option was absent for an A+B recipe. The new local migration now
  returns individual tags and filters by membership; focused coverage passes
  in Find and publication lists, including OR selection and Blank behavior.
  Updated the product reference and brief, and set the app version to 1.27.1.
- 2026-12-02 — The user reported overlapping filter controls and excessive
  spacing in dense Details headers. Tightened table gutters to 0.75mm, header
  insets to 3px, and label/filter spacing to 1px; sort labels now wrap in a
  separate flex item. Geometry and page-overflow checks passed for all visible
  columns in both Find and publication lists.
- 2026-12-02 — The user requested removing the Details-header filter icon in
  favor of right-click/long-tap filtering, compacting the right inset, and
  preventing mid-word wrapping; they also reported a broken List-columns
  chooser. The fresh Admin Updates list still contains the original Tags fix.
  Investigation found `overflow-wrap: anywhere` on sort labels and a mobile
  chooser rule that overrides its 8px inset; at a 300px viewport, the chooser
  measured 296px wide and touched the edge. The live DOM still contains the
  option rows, so the screenshot's blank appearance needs visual verification.
  Updated the effort brief with the proposed scope and tests. Keyboard access
  is unresolved; no production code has changed for this follow-up.
- 2026-12-02 — The user approved the revised brief and selected the Context
  Menu key/Shift+F10 on the focused sort link for keyboard access. Production
  changes can now proceed; the immediate next step is focused failing E2E
  coverage for the new trigger, chooser geometry, and word wrapping.
- 2026-12-03 — Implemented the approved Details-header interaction, compact
  widths, and no-midword wrapping. The marker-centering regression exposed a
  2.5px inline-baseline offset; making the marker wrapper a square flex box
  brought it within the 1px assertion. A new Find chooser test reproduced
  scrollbar-gutter overflow at 300px (x = -7px); viewport-edge positioning
  fixed it. Seven focused Chromium tests and the Fold 6 mobile chooser test
  pass, and the desktop/mobile screenshots were reviewed. Typecheck passed,
  documentation was reconciled, and the patch version is 1.27.2. Full suite,
  dedicated performance profile, and comprehensive accessibility audit remain
  unverified and are recorded as non-blocking.
- 2026-12-03 — Investigated the reported CSS missing-brace build error. The
  current stylesheet parses with PostCSS and a fresh `npm run build` succeeds;
  the reported error is not reproducible in the current worktree. No speculative
  CSS change was made.
- 2026-12-03 — The shared Playwright page then reproduced the CSS error on the
  existing dev server; reload returned HTTP 500. The current file and imported
  Tailwind PostCSS transform still pass. With approval, restarted the existing
  server using `npm run dev`; the refreshed page rendered Find Recipes and its
  result table without the error overlay. This resolves the active failure, but
  the reason the old dev process failed remains unconfirmed. No CSS source
  change was made.
- 2026-12-03 — Auditing the brief's acceptance checks found that the E2E tests
  enumerate sort links for every visible column but only opened filters for
  Name and Tags. The Tag membership test also needed an explicit pre-Apply
  assertion. Adding focused coverage and aligning the canonical reference,
  decision log, and workstream records.
- 2026-12-03 — Closed the coverage gap: Find and publication E2E tests now open
  and dismiss every visible column's filter, and the Tag membership test
  confirms draft edits leave results and URL unchanged before Apply. A flaky
  publication run was traced to Playwright's delayed horizontal auto-scroll
  triggering the filter's close-on-scroll behavior; settling each header's
  scroll before right-click made the publication test pass five consecutive
  runs. The final focused run passed 3 E2E tests, 29 unit tests, typecheck, and
  the focused E2E-file Biome check (four existing `innerText` warnings).
  Full-suite, performance, and comprehensive accessibility checks remain
  unverified.
- 2026-12-03 — Updated the effort brief, roadmap, and workstream records.
  Focused Markdown lint passed for all five changed Markdown files, and both
  new relative test links resolve. Repository-wide Markdown lint still reports
  existing issues in unmodified files; no unrelated cleanup was made.

## Save Point

- **Goal/status:** The original implementation, Tag membership behavior,
  approved Details-header/chooser follow-up, and focused coverage follow-up are
  implemented in app version 1.27.2. Focused acceptance checks pass; the
  compact-width migration was applied locally only. The production build
  passes, and the shared dev page renders after restarting its long-running
  server. Full-suite, dedicated performance, and comprehensive accessibility
  checks remain unverified.
- **Repository/branch:** `/home/joshlamont/Code/recipe-box`, `main`.
- **Current step:** Focused coverage and documentation close-out is complete.
- **Last verified result:** The Find/publication all-column and Tag-membership
  E2E tests passed (3/3); the publication all-column test passed five
  consecutive runs. Focused unit tests passed (29/29), `npm run typecheck`
  passed, and Biome exited successfully with four existing `innerText`
  warnings. Earlier seven focused Chromium tests and one Fold 6 mobile chooser
  test passed; the latter covers 390px, 352px, and 300px layouts. The
  production build passed, and the shared page renders after restarting the
  old dev server. Focused Markdown lint passed for all five changed files,
  and the new relative test links resolve.
- **Next action:** None for this close-out. The full suite, dedicated
  performance profiling, and comprehensive accessibility audit remain
  deferred; no remote migration was run.
- **Checklist:** [checklist.md](./checklist.md)
- **Trace:** [trace.md](./trace.md), session
  `690031ad-e717-4f01-a901-6423c4b876ea`, through the implementation,
  verification, documentation, version update, and dev-server restart
  investigation and focused coverage follow-up through 2026-12-03. Earlier
  trace coverage is partial because command arguments and raw results were
  summarized.
