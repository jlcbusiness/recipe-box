# Purpose: Implement Admin Update sort and filter by tags

## 2026-12-02 — Initial research (session 690031ad-e717-4f01-a901-6423c4b876ea)

This checkpoint records discovery through the review-brief draft; later
implementation and verification actions are not covered yet.

- Retrieved the current non-completed Admin Updates entries through the
  configured read-only endpoint; matched fix
  `bb21ca30-f9f1-4d6f-991b-3d6cee33129c`.
- Read repository guidance and inspected Git status. The pre-existing
  modification to `.github/prompts/update.prompt.md` was left untouched.
- Read the planning references, Slice 14D and Slice 17 briefs, and the
  `effort-6` brief to establish requirements and the existing brief format.
- Inspected recipe search/filter/sort code, the existing database sort and
  filter paths, and current E2E coverage.
- Inspected the running Find page at 1280×900. Search mode had no Tags filter,
  and the default Sort menu did not offer Tags.
- Drafted
  [effort-7-sort-filter-by-tags.md](../../plans/slices/updates/effort-7-sort-filter-by-tags.md)
  for review. No production code or Admin Updates tracker entries were changed.

## 2026-12-02 — Brief revision and approval (session 690031ad-e717-4f01-a901-6423c4b876ea)

- Opened a fresh local Find page after the earlier browser page ID was
  unavailable. The synthetic account's Find route loaded with 55 recipes.
- Used browser checks to inspect visible-column settings and the Visibility
  sort route. It returned no surfaced error, but the available result values
  did not establish the sort order.
- Inspected Find and publication recipe-explorer sort/filter wiring, the
  shared column-filter popover, generic facet migration, and Find Recipes
  visual contract. Desktop filter maps are limited; mobile Details uses the
  visible-column list and generic facets; full sort/filter coverage remains to
  be verified per column.
- Revised the Effort 7 brief for every visible Details column in Find and
  publication-scoped recipe lists, with filters staged until Apply. No
  production code, tests, or tracker entries were changed.
- Inspected the generic facet client and SQL RPC, plus picklist and tag
  mutation paths. Confirmed generic values are batched at Details page render
  and computed from current query/filter/publication-scoped active recipes;
  persistent inventory would require broader invalidation than catalog edits.
- Updated the Effort 7 brief to recommend reusing the request-time facets
  unless profiling justifies a persistent inventory. Awaiting the user's
  decision; no production code or tests were changed.
- Recorded the user's decision to keep the request-time facet query and not
  add a persistent inventory/cache in this effort. The revised brief still
  awaits approval before production changes.
- Added a dedicated risks-and-mitigations section to the brief at the user's
  request, making column capability drift, query latency, field semantics, and
  the visual-contract mismatch explicit.
- Recorded user approval of the revised brief. Implementation is authorized
  within its stated scope; no production code has been changed yet.

## 2026-12-02 — Implementation and close-out (session 690031ad-e717-4f01-a901-6423c4b876ea)

Trace coverage is partial: implementation tests and browser checks from before
this continuation are recorded from the saved session summary, not reconstructed
from their full command arguments.

- Implemented visible-column filter maps and Details sort links in Find and
  publication recipe lists; added compact publication header filters, marker
  visibility styling, tests, and the Made/Last Made preference migration.
- Applied the preference migration to the local database only. No remote
  migration was run.
- Focused browser tests passed for visible-column controls in both contexts,
  publication Tags sorting/filtering and staged application, Find sorting,
  and mobile filter behavior. Desktop inspection confirmed compact filters;
  390px mobile inspection confirmed visible filters, visible-columns-only
  selection, and no horizontal overflow.
- `npm run typecheck` passed. Targeted TypeScript Biome checks reported no
  errors and four `innerText` warnings. `npx biome lint
  src/app/styles/recipe-query.css` passed with 15 specificity warnings;
  `biome check` also reported an unrelated formatter suggestion near the
  stylesheet start.
- `npm version minor --no-git-tag-version --ignore-scripts` returned
  `v1.27.0`; `npm pkg get version` confirmed it.
- Updated the Effort 7 brief, Admin Updates assessment, delivery roadmap,
  visual guide, and this workstream's checklist/current-work record.
- `npm run lint:md` reported 495 repository-wide Markdown errors, including
  two scope-heading errors in the new brief; changed those headings and
  targeted Markdown lint passed for the four planning documents.
- `git diff --check` reported trailing whitespace in the unrelated
  `.github/prompts/update.prompt.md`; preserved that file unchanged.
- The test server logged one ingredient-nutrition-settings exception on an
  initial Find request; subsequent Find/publication requests returned
  successfully. Its relationship to the column-control changes was not
  investigated.
- Stopped the local port-3001 Next dev process and verified its process tree
  had exited. The full test suite, production build, dedicated all-columns
  performance profile, and comprehensive accessibility checks were not run.

## 2026-12-02 — Tag membership correction (session 690031ad-e717-4f01-a901-6423c4b876ea)

- The user clarified that Tags are multi-select values: expose individual tag
  names, and selecting a tag matches recipes that carry it alongside any
  additional tags.
- Added an E2E regression case for A, A+B, C, and untagged recipes. Before the
  migration, it failed because the Blueberry checkbox was missing and the
  combined Aardvark/Blueberry option appeared.
- `supabase status` confirmed a local stack; the status output included local
  development credentials, which were not recorded. `supabase migration up`
  applied `20270115000000_recipe_tag_column_membership_filters.sql` to the
  local database only.
- The focused Playwright test passed in Chromium. It verifies individual
  options and counts, A matching A and A+B, any-selected matching for A+C,
  Blank for untagged recipes, and the behavior in both Find and publication
  lists. The existing all-column control tests and publication Tag sort/filter
  test also passed (3 Chromium tests total).
- `npm run typecheck` passed. `npx biome check tests/e2e/recipe-search.spec.ts`
  exited successfully with four existing `innerText` warnings.
- Updated the Effort 7 brief, visual guide, comprehensive search reference,
  assessment, roadmap, and workstream records.
- `npm version patch --no-git-tag-version --ignore-scripts` briefly advanced
  the metadata to 1.27.2 after a second invocation; explicitly set the
  intended one-step version to 1.27.1 with the no-tag/no-script flags.
- No remote migration, full test suite, production build, dedicated performance
  profile, or comprehensive accessibility run was performed.

## 2026-12-02 — Details header spacing follow-up (session 690031ad-e717-4f01-a901-6423c4b876ea)

- Inspected the shared Find/publication Details header styles and visual
  contract, then checked the existing publication page in the browser. The
  page shared at port 3001 was offline; reused the existing Recipe Box
  development server at port 3000.
- Added E2E geometry assertions for header gutters, insets, label/filter
  separation, label overflow, and page overflow in both explorer contexts. The
  baseline publication test detected the existing 4px label/filter gap against
  the new 2px maximum.
- Reduced the table gutter from 3mm to 0.75mm, header insets to 3px, and the
  header label/control gap to 1px. Wrapped sort labels in a shrinkable flex
  item so they wrap without encroaching on the 28px filter target. Applied the
  compact inset to centered Rating and marker headers as well.
- The focused Chromium tests passed for Find and publication Details, covering
  all visible columns in groups and confirming the document does not overflow.
  `npm run typecheck`, targeted Markdown lint, and `git diff --check` passed.
- Biome passed on the focused source/test set with existing warnings. Including
  `recipe-query.css` reports its pre-existing formatter suggestion near the
  top of the file; no formatter changes were applied.
- Browser inspection at a 1000x800 outer viewport measured a 788px CSS width,
  3px header insets, 1px label/filter gaps, and 2.83px column gutters with no
  page overflow. At the mobile viewport, Details headers were hidden, the
  mobile filter navigation remained visible, and the document had no
  horizontal overflow.
- The Playwright test server on port 3001 exited after the run. The existing
  development server on port 3000 was left running.

## 2026-12-03 checkpoint — Details header interaction completion

Session: `690031ad-e717-4f01-a901-6423c4b876ea`.

- Re-ran the marker-centering test; it measured a 3px vertical offset. After
  setting the marker heading to a 20px square flex box, the marker-column
  centering and resizing test passed.
- Inspected the running Find page at desktop and mobile widths. The browser
  tool's requested 300px viewport was clamped to a 228px layout viewport; the
  chooser was initially clipped by 4px because `100vw` included the scrollbar.
- Added a Find regression using `scrollbar-gutter: stable`. It failed before
  the CSS correction at x = -7px and passed after fixed positioning used 8px
  left/right insets and an auto width capped at 300px. The live browser then
  measured x = 8px and an 8px right inset; the mobile screenshot showed
  readable, scrollable options.
- Seven focused Chromium E2E tests passed for marker alignment/resizing,
  header interaction, wrapping, Tag membership/sorting, and mobile Details.
  The Fold 6 publication mobile-filter test passed its 390px, 352px, and 300px
  geometry and scrollability checks.
- The first Fold 6 run emitted a React missing-key warning while rendering the
  publication explorer; it did not recur on the final rerun. No related
  assertion failed, and the warning was not investigated further.
- `npm run typecheck` passed. `npx biome lint` on the stylesheet passed with
  existing selector-specificity warnings; the focused E2E file passes Biome
  check with four existing `innerText` warnings. The stylesheet's full Biome
  check still reports a pre-existing formatter difference near its top.
- `npm run lint:md` scanned 259 files and reported repository-wide existing
  findings, including the local Admin Updates config; the new/updated brief
  sections had no reported findings. A targeted `git diff --check` passed;
  the repository-wide check still reports trailing whitespace in the modified
  update prompt.
- Bumped package metadata to 1.27.2 with
  `npm version patch --no-git-tag-version --ignore-scripts`; package and
  lockfile versions match. Updated the visual guide, effort assessment,
  roadmap, decision log, brief, checklist, and save point.
- No remote migration, full suite, production build, dedicated performance
  profile, or comprehensive accessibility audit was run.

## 2026-12-03 checkpoint — CSS build error not reproduced

Session: `690031ad-e717-4f01-a901-6423c4b876ea`.

- Inspected the reported desktop `@media (min-width: 721px)` area in
  `src/app/styles/recipe-query.css`; its local block and nested rules have
  matching braces.
- Parsed the current stylesheet with PostCSS; parsing succeeded.
- Ran `npm run build`; Next.js 16.4.6 compiled successfully, completed
  TypeScript, and generated all static pages. The supplied missing-brace error
  did not reproduce, so no CSS change was made for this report.

## 2026-12-03 checkpoint — Restarting the dev server clears the error

Session: `690031ad-e717-4f01-a901-6423c4b876ea`.

- Read the shared Playwright page. It showed the same Turbopack CSS error twice;
  a reload returned HTTP 500 with the same error.
- Confirmed the configured `@tailwindcss/postcss` transform processed
  `globals.css` and its `recipe-query.css` import successfully. The process
  serving port 3000 had been running since Dec 2.
- With the user's approval, sent SIGINT to the identified `run-local.mjs`
  parent, confirmed the process and Next child exited, and restarted with
  `npm run dev`. The normal script runs `supabase start` and
  `supabase migration up --include-all`; it does not reset the local database.
- Reloaded the shared Playwright page. It rendered the Find Recipes page and a
  recipe row with no build-error overlay. The restart cleared the active issue;
  the underlying reason the old dev process failed remains unknown. No CSS
  source change was made.

## 2026-12-03 checkpoint — Closing the column-filter coverage gap

Session: `690031ad-e717-4f01-a901-6423c4b876ea`.

- Fetched the current non-completed Admin Updates list; the requested Tags
  entry remains pending. No tracker entry was changed.
- Added E2E checks for each visible Details column's sort link and filter
  popover in Find and publication lists, plus a pre-Apply assertion that Tag
  draft edits do not change result rows or the URL.
- Reproduced intermittent publication failures on different columns.
  Instrumentation showed the filter opened, then a delayed scroll event from
  the horizontally scrolling recipe list closed it. Updated the test to scroll
  each header into view and wait two animation frames before right-clicking;
  the publication all-column test then passed five consecutive runs.
- Ran the final focused Chromium E2E selection: 3 passed. Focused Vitest
  selection: 29 passed. `npm run typecheck` passed. The focused Biome check on
  the E2E file passed with four existing `innerText` warnings.
- VS Code test discovery did not expose this Playwright file, so validation
  used the repository's configured Playwright CLI command.
- Focused Markdown lint passed for all five changed Markdown files, and the
  two new relative test links resolve. Repository-wide `npm run lint:md`
  reports existing lint errors in unmodified files; no unrelated cleanup was
  made.
