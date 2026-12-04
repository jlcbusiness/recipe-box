# Admin Updates Effort 7: Sort and filter visible recipe columns

**Status:** The original all-column and Tag-membership behavior was implemented
in app version 1.27.1. The approved Details-header interaction and chooser
follow-up are implemented in app version 1.27.2. Focused Chromium and Fold 6
checks pass. The coverage follow-up now verifies filter opening for every
visible column and that Tag drafts do not affect results before Apply. The
compact-width migration was applied locally only; no remote migration was run.
The production build passes. The full test suite, dedicated performance
profile, and comprehensive accessibility audit remain unverified.

## Selected Admin Update

- **ID:** `bb21ca30-f9f1-4d6f-991b-3d6cee33129c`
- **Kind:** Fix
- **Archived:** No
- **Current entry:** “can't sort/filter by tags?”

This is the matching non-completed entry in the fresh Admin Updates response.
The tracker entry will not be changed as part of implementation.

## Requested outcome

Every recipe column that is visible in a recipe explorer's Details table must
be both filterable and sortable. This applies to Find and publication-scoped
recipe lists. The request is broader than a Tags-only change: Tags is one
example of the missing coverage.

Filters remain staged until **Apply**, as selected by the user. This brief
treats “column” as a Details-table column; Grid and List do not expose columns.

## Current behavior and evidence

- Find and publication recipe lists use the shared recipe-column catalog in
  [explorer-state.ts](../../../../src/lib/explorer-state.ts). Each explorer
  derives its sort choices from visible columns.
- In Find, desktop Details renders a sort link for each column, but its
  desktop filter controls are guarded by a fixed `columnFilterOptions` map.
  That map covers only some columns; Tags and many other columns have no
  desktop filter control.
- Publication-scoped Details has a similar fixed filter-option map. Its
  mobile Details field picker is broader: it filters the visible column list
  and uses generic column facets for additional fields.
- Find's mobile Details picker likewise uses visible columns and generic
  facets. The shared `RecipeColumnFilter` stages selections and comparison
  values in a popover and submits them only with **Apply**.
- For generic columns, Find and publication Details already request facet
  values in a batched RPC during page rendering. The RPC derives values and
  counts from active recipes using the current query, filters, and publication
  scope; it is request-time computation, not a persistent inventory.
- The recipe search types and database search path already support many
  column sort keys and generic `column_*` filters, but the complete set of
  visible columns has not been verified end to end across both explorer
  contexts.
- The Find Recipes visual contract already says every visible column is
  filterable on mobile, while also saying desktop header filters remain
  unchanged. The requested behavior extends that guarantee to desktop and
  requires the product/visual contract to be reconciled after approval.
- Slice 17 covers field-specific filters and sorting in global and
  publication-scoped recipe explorers. Slice 14D establishes Tags as private,
  account-owned metadata. Existing E2E tests do not establish a
  column-by-column filter/sort contract.

## Risks and mitigations

- **Column capability drift:** The explorer catalog, filter UI, typed sort
  keys, facet RPC allowlist/value extractor, and SQL sort expressions can
  support different column sets. Audit every visible column in both contexts
  and add data-driven coverage; add a migration only if the existing database
  path lacks a required field.
- **Facet-query latency:** Facets are batched but computed from active recipes
  under the current query, filters, and publication scope. Measure the
  all-visible-columns case and avoid introducing one RPC per column. Do not
  add a persistent inventory unless measurements show the existing approach is
  insufficient.
- **Field-specific semantics:** Facets may represent composite text,
  numeric/date values, or markers differently. Tags are a multi-select field:
  show each distinct assigned tag as an option, count recipes containing that
  tag, and match a selected tag even when the recipe has additional tags.
  Preserve the filter's existing any-selected behavior for multiple checked
  tags and the Blank option for recipes with no tags.
- **Documentation conflict:** The current visual guide promises all visible
  filters on mobile but leaves desktop header filters unchanged. Treat the
  clarified user request as the target and reconcile the guide after the
  behavior is approved and verified.

## Proposed implementation boundary

Deliver one integrated change across the two recipe-explorer contexts:

1. Make each currently visible Details column filterable in Find and
   publication-scoped recipe lists, using the existing shared filter control,
   value-facet mechanisms, and field-appropriate comparison controls.
2. Ensure each visible Details column is sortable through the existing
   sort controls and Details headers. Verify all UI sort keys reach a supported
   server-side sort implementation; fix gaps without offering hidden columns.
3. Keep the mobile Details field picker limited to visible columns and
   synchronized with column visibility. Preserve the established **Apply**
   flow and existing per-field filter semantics. Treat Tags as a multi-select
   picklist: offer individual tag names rather than combinations of names;
   selecting a tag matches any recipe assigned that tag, regardless of its
   other tags. Multiple selected tags retain the existing any-match behavior.
4. Preserve applied filters when changing sort, direction, view, or page.
   Keep Find's Search and Query modes and publication-scoped results on their
   existing state paths.

This is a single shared behavior contract, so no sub-slice briefs are proposed.
If the field audit reveals independently deliverable work, split it before
implementation rather than expanding this brief implicitly.

## Scope, dependencies, and exclusions

### In scope

- Every column in the recipe explorer catalog, when visible in Find or a
  publication-scoped recipe Details table.
- Desktop header filtering, mobile Details filtering, sort controls, state
  preservation, and regression coverage for both contexts.
- Field-specific behavior for facets, numeric values, dates, markers, and
  other structured columns, following their existing search/data semantics.

### Out of scope

- Library publication columns and publication search/sorting; these are a
  separate explorer, not recipe columns.
- Adding controls to Grid/List views, which do not display columns. Applied
  criteria must still be preserved when changing views.
- Tag creation, assignment, naming, colors, public output, or changes to the
  tag data model.
- Replacing Find Query's existing operators or changing unrelated search
  behavior.

No database migration is assumed. The implementation audit must confirm
whether existing search RPC validation, field-value lookup, or sort expressions
need a migration for any visible column. Keep all tag and other private recipe
data within the signed-in account boundary; publication results must remain
scoped to the current publication.

## Facet inventory and performance

The current generic facet RPC already batches the visible generic columns for
the Details page request. Its values are contextual: it computes them from
active recipes after applying the current query and other filters, and for
publication results it applies the current publication scope.

**Recommended baseline:** reuse this request-time path for desktop as well as
mobile. Do not add a persistent per-account inventory as part of this fix
unless profiling shows the existing query is too slow. A persistent inventory
would need to stay consistent not only with code and picklist/tag catalog
changes, but also with recipe edits, tag and picklist assignments, imports,
nutrition changes, and recipe trash/restore. It would also need a plan for
context-sensitive values and counts. A new tag or picklist value alone does
not capture all changes that affect the values shown by the current facet RPC.

If persistent precomputation is desired, treat it as a separate approved
design decision: define its stored data, freshness guarantees, complete
invalidation/rebuild paths, and how it preserves current query/filter-scoped
facets before implementation.

## Interaction, state, and recovery contract

- A filter popover edits a draft. Only **Apply** commits that draft to the
  URL-backed result criteria; dismissing it does not change current results.
  Preserve the shared component's established selection behavior.
- Field-specific filters use the existing comparison or facet semantics.
  Separate applied criteria continue to combine as they do today. Do not
  invent a Tags-only Has Any/Has All choice for this broader change.
- A column's filter and sort controls are offered only while that column is
  visible. Changing column visibility updates the available controls.
- Applying or clearing filters resets pagination. Changing sort or direction
  also resets pagination and preserves the other applied criteria. Sort order
  must be deterministic across pages, including equal and empty values.
- The existing result-toolbar **Clear all** keeps its current immediate
  behavior and removes applied filters while preserving search text, mode,
  sort, and view.
- Find Query's existing staged filter builder and publication scoping remain
  unchanged. Errors loading or applying facets/search results use the existing
  visible error path; criteria remain available for retry rather than silently
  falling back to success-shaped results.
- Reuse current labels, keyboard behavior, visible focus, touch targets, and
  responsive layouts. The desktop table must not gain horizontal page
  overflow; the mobile Details picker continues to show visible columns only.

## Acceptance checks

- Data-driven UI tests assert that every visible column in Find and
  publication-scoped Details has a filter control and a sort control, and
  that hidden columns are not offered. Exercise changing visibility and
  confirm the controls update.
- Filter tests cover representative facet, multi-value, numeric, date, marker,
  and empty-value columns. Verify draft changes do not affect results before
  **Apply**, and verify applied filters survive reload, sorting, direction,
  and view changes. Confirm publication results never include recipes outside
  the current publication.
- Tag facet tests use recipes tagged A, A+B, and C. The options must be A, B,
  and C—not A, A+B, and C—and selecting A must return the A and A+B recipes.
  Verify individual-tag options and membership matching in both Find and
  publication-scoped lists, with per-tag counts based on distinct recipes.
- Sort tests cover every visible column in ascending and descending order,
  verify the expected field values and deterministic tie handling across
  pages, and confirm filter criteria are preserved. Include Tags and fields
  whose values are null, numeric, or date-based.
- Regression tests preserve Find Query's existing Tag operators, current
  marker behavior, and the mobile Details visible-column picker.
- Browser checks cover desktop and mobile layouts, keyboard operation, visible
  focus, accessible names, and reflow/overflow around the actual toolbar
  boundary in both explorer contexts.
- Write focused failing tests before production code. Then run the focused
  browser tests and relevant type/lint/build checks.
- After verified behavior changes, reconcile the visual/product contract and
  roadmap completion record. Assess versioning at completion; do not change
  the version before implementation is approved.

## Implementation result

Implemented as one integrated effort; no sub-slices were needed.

- Find and publication Details now offer staged filters and sorting for every
  visible recipe column. Generic facets reuse the batched request-time query;
  no persistent facet inventory was added.
- Tags facets expose each distinct assigned tag instead of comma-joined tag
  sets. Selecting A matches recipes tagged A and A+B; selecting multiple tags
  retains the existing any-selected behavior, and untagged recipes retain the
  Blank option.
- The preference-validation migration
  [20270114000000_allow_made_recipe_display_preferences.sql](../../../../supabase/migrations/20270114000000_allow_made_recipe_display_preferences.sql)
  adds Made and Last Made to the allowed visible-column list. It was applied
  to the local database only; no remote migration was run.
- The Tag membership migration
  [20270115000000_recipe_tag_column_membership_filters.sql](../../../../supabase/migrations/20270115000000_recipe_tag_column_membership_filters.sql)
  updates Tag facets and matching while preserving aggregate Tag sorting. It
  was applied to the local database only; no remote migration was run.
- [recipe-search.spec.ts](../../../../tests/e2e/recipe-search.spec.ts) now
  checks every visible Details header's sort link and opens/dismisses its
  filter in Find and publication lists. The Tag membership test verifies a
  draft leaves both result rows and the URL unchanged before Apply. Its
  regression coverage also verifies individual Tag options, per-tag recipe
  counts, membership matching in both contexts, multi-tag selection, and Blank
  behavior. The publication test scrolls each header into view and waits for
  the horizontal scroll to settle before right-clicking, avoiding a delayed
  Playwright scroll event triggering the filter's close-on-scroll behavior.
- The final focused Chromium run passed 3 E2E tests; the publication
  all-column test also passed 5 consecutive runs. The focused unit tests passed
  29 tests, and `npm run typecheck` passed. The focused Biome check on the E2E
  file passed with four existing `innerText` warnings. The existing sort-RPC
  tests cover recipe columns in both directions. All five changed Markdown
  files pass focused lint; repository-wide Markdown lint still reports
  existing issues in unmodified files.
- Desktop browser inspection confirmed compact publication header filters.
  At 390px, publication mobile filters were visible, only visible columns
  appeared in the picker, and the page had no horizontal overflow.
- A follow-up tightened Details table gutters to 0.75mm, header insets to 3px,
  and label/filter spacing to 1px. Sort labels now wrap in their own flex item
  and cannot overlap the 28px filter target; geometry tests cover visible
  columns and page overflow in both contexts.
- Biome reported no TypeScript errors; four `innerText` warnings remain.
  CSS lint passed with 15 specificity warnings. The combined CSS check reports
  an unrelated formatter suggestion near the start of the existing stylesheet.
- The full test suite and a dedicated all-columns performance profile were
  not run. Comprehensive keyboard, focus, and accessibility checks across
  both contexts also remain unverified.

## Decisions and assumptions for review

- **Surface scope:** Find and publication-scoped recipe lists only, as
  clarified by the user; Library publication search remains excluded.
- **Coverage:** Any visible recipe Details column, not Tags alone.
- **Filter submission:** Staged until **Apply**, as selected by the user.
- **Presentation:** Details tables only; Grid/List retain existing behavior
  while preserving applied criteria.
- **Structure:** One integrated effort brief; no sub-slices unless the
  implementation audit reveals independent work.
- **Facet inventory:** The user selected the existing batched, request-time
  facet query. Do not add a persistent inventory/cache in this effort; profile
  the all-visible-columns case and revisit only if measured performance
  requires it.

The implementation follows the approved scope and decisions above. The
remaining unverified checks are listed in the implementation result.

## Follow-up: Details header controls (approved)

The user reports that the List-columns chooser is visually broken, the compact
filter icon crowds the column name, and long header words break mid-word. They
asked to remove the header filter icon, open that column's filter menu on
right-click or long-tap of its name, bring the cell's right edge close to the
sort indicator, and allow wrapping only between words.

### Existing pattern and evidence

- The closest working filter pattern is `RecipeColumnFilter`: it owns the
  field-specific draft and preserves the existing staged **Apply** behavior.
  Keep that filter state and its mobile field picker; this follow-up changes
  only the compact trigger in Details table headers.
- The current header trigger is a 28px icon button beside the sort link. The
  sort link remains the ordinary click action.
- `.recipe-list-sort-header-label` currently uses `overflow-wrap: anywhere`,
  which permits breaking a word at arbitrary characters.
- The mobile chooser rule intends an 8px right inset, but the
  publication-mobile override sets `right: 0`. At a 300px document viewport,
  the live chooser measured 296px wide and touched the right edge; its fieldset
  also retains the browser's `min-content` minimum width. The live DOM
  contains and scrolls the option rows, so the screenshot's blank appearance
  still needs visual verification after correcting the sizing and stacking.
- The product contract currently describes a compact desktop header filter
  control. This follow-up supersedes that presentation; reconcile the visual
  guide after the new behavior is approved and verified.

### Approved scope and implemented behavior

1. Remove the visible filter icon from Details table headers. Right-clicking or
   long-tapping a column name opens that column's existing filter popover;
   ordinary click continues to sort. Cancel long-press activation when the
   pointer moves or is cancelled so sideways scrolling remains usable.
2. Keep filter values staged until **Apply**. Preserve existing field-specific
   comparisons, Tag membership behavior, dismissal, Escape, and applied
   criteria. Leave the separate mobile filter toolbar and its field picker
   unchanged.
3. Keep the sort indicator next to its label and reduce the header's unused
   right inset to a compact gap; do not reduce the resize handle's usable
   target.
4. Allow header labels to wrap at whitespace, never at arbitrary positions
   inside a word. Continue to let the table scroll horizontally rather than
   forcing a word break or page overflow.
5. Constrain the mobile List-columns chooser to the viewport with an 8px side
   inset and a usable minimum width, and keep its options vertically scrollable
   when they exceed available height. Preserve immediate visibility saving,
   Reset, and account/context persistence.
6. Size recipe Details columns to their natural header label plus the sort
   indicator and compact cell insets, while preserving explicit saved widths.
   Keep the 18px resize hit target clear of the indicator and use a 40px
   minimum width for ordinary columns; retain the established 64px Rating and
   56px Star/Heart UI minimums.

### Selected keyboard behavior

The user chose to open the filter with the Context Menu key or Shift+F10 while
the column's sort link is focused, and approved this brief. Right-click,
long-tap, and keyboard activation open the same filter. Do not leave header
filtering mouse-only.

### Scope, risks, and acceptance checks

- No change to filter data semantics, URL state, sort order, Grid/List behavior,
  or mobile filter toolbar. A guarded migration lowers the minimum saved width
  for recipe-explorer columns to 40px while preserving existing maximums; the
  app continues enforcing the configured Rating/Star/Heart UI minimums. It does
  not change the API shape.
  This remains one follow-up within the existing effort; no sub-slice is
  proposed.
- Tests cover right-click, touch long-press and movement cancellation, the
  selected keyboard path, ordinary click-to-sort, staged filtering, and
  preservation of existing mobile picker behavior. Width checks cover natural
  header sizing, explicit-width preservation, resizing, and persistence of
  compact widths through the RPC.
- Responsive browser checks cover chooser content and geometry at 300px, 352px,
  and 390px viewports, plus desktop; verify the panel stays inside the viewport,
  its rows remain legible and scrollable, and the page has no horizontal
  overflow.
- Header checks assert the icon is absent, the chosen keyboard interaction is
  available, the sort indicator remains adjacent to the label, labels do not
  split inside words, columns fit their labels and indicators, and the existing
  resize hit area remains usable.
- Update this brief, the visual guide, and relevant workstream/roadmap records
  to match the verified result. Assess versioning only after implementation.

### Verification result

- Seven focused Chromium tests pass for marker centering and resizing, filter
  and sort interactions, whitespace-only header wrapping, Tag membership and
  publication Tag sorting, and mobile Details layout. The Find chooser test
  also passes at 300px with a stable scrollbar gutter, asserting at least 8px
  on both sides.
- The Fold 6 publication mobile-filter test passes at 390px, 352px, and 300px;
  it verifies the chooser stays within the viewport and that its options remain
  vertically scrollable.
- Browser screenshots confirmed the compact desktop headers and a legible,
  scrollable mobile chooser. The integrated browser clamps its requested 300px
  viewport to a 228px layout viewport; after the scrollbar-safe sizing change,
  the chooser measured 8px from each edge there as well.
- `npm run typecheck` passes. Focused Biome lint passes with existing selector
  and `innerText` warnings. The stylesheet's full Biome check still reports a
  pre-existing formatter difference near its top.
- A fresh `npm run build` and the configured Tailwind PostCSS transform both
  pass. The shared Playwright page did reproduce the CSS error on the
  long-running dev server; restarting that server cleared the error and the
  refreshed Find page rendered. The underlying dev-server failure cause remains
  unconfirmed, and no CSS source change was needed.
- Focused unit and database tests for column state and compact-width RPC
  validation passed earlier in this effort. No full test suite or production
  suite was run. Dedicated all-columns performance profiling and a
  comprehensive accessibility audit remain deferred; the approved keyboard,
  focus, and interaction paths have focused browser coverage.

## References

- [Admin Updates effort assessment](../../admin-updates-effort-assessment.md)
- [First-draft spec](../../first-draft-spec.md)
- [Delivery roadmap](../../delivery-roadmap.md), Standing Rules and Completion
  Rule
- [Comprehensive reference § 7.1](../../comprehensive-reference/04-publications-and-search.md#71-recipe-and-publication-search-and-filters)
- [Data model](../../data-model.md), recipe columns, tags, and Query state
- [Design philosophy](../../design-philosophy.md), temporary state and personal
  metadata
- [Visual design guide](../../visual-design.md), Find Recipes (Slice 17)
- [Decision log](../../decision-log.md)
- [Slice 14D: Tags and assignment](../build/14d-tags-and-assignment.md)
- [Slice 17: Find recipes](../build/17-find-recipes.md)
- [Recipe column filter](../../../../src/app/recipes/find/recipe-column-filter.tsx)
- [Find recipe explorer](../../../../src/app/recipes/find/page.tsx)
- [Publication recipe explorer](../../../../src/app/publications/[id]/recipe-explorer.tsx)
- [Explorer column definitions](../../../../src/lib/explorer-state.ts)
- [Recipe search types and RPC](../../../../src/lib/recipes/search.ts)
- [Generic recipe column facets](../../../../supabase/migrations/20261208100000_recipe_display_column_filters.sql)
- [Picklist mutation action](../../../../src/app/actions/recipe-picklists.ts)
- [Tag catalog mutation action](../../../../src/app/actions/tag-catalog.ts)
- [Recipe sort implementation](../../../../supabase/migrations/20261101150000_sort_recipe_explorer_columns.sql)
- [Recipe search E2E tests](../../../../tests/e2e/recipe-search.spec.ts)
