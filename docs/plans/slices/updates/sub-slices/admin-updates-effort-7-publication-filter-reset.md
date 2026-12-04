# Sub-slice: Recover from empty publication Details filters

**Admin Update:** `e45518fd-6c1e-41bf-ba19-8850e8cd6a73`

**Effort:** [Effort 7: Sort and filter visible recipe columns](../effort-7-sort-filter-by-tags.md)

**Status:** Implemented and verified in app version 1.27.4.

## Outcome and boundaries

When publication Details column filters are active, provide a desktop toolbar
action to remove only those filters and return to matching recipe rows. Keep
the publication route, sort, direction, view, pagination reset, and unrelated
filters intact. Do not change Find's global Clear all behavior, filter
matching, recipe data, the Admin Updates entry, or database schema.

## Existing behavior and evidence

- The fresh Admin Updates list contains this open Fix entry:
  “On details view, it is possible to filter out everything- and then the
  columns vanish. It just shows ‘No recipes match these column filters.’ and
  you've got no way to unset the column filters”.
- The publication explorer renders only an empty-state paragraph when
  `matchingCount === 0`; the Details table and its column headers are omitted.
- The existing mobile column-filter navigation clears column filters while
  preserving other criteria. It remains available at 720px and below; the
  desktop publication toolbar has no corresponding action.
- Playwright reproduced the failure on a publication with five recipes by
  applying `column_name=__none__`: the page showed “0 recipes found” and
  “No recipes match these column filters.” with no clear/reset button or link.
  The clean publication URL was restored afterward, and its five rows
  returned.
- Find's desktop “Clear all filters” control clears every filter. Reuse its
  button styling and toolbar placement, but keep the publication action's
  narrower column-only semantics and the label “Clear columns”.

## Proposed interaction and state

- In desktop publication Details, show a keyboard-accessible “Clear columns”
  toolbar action whenever column filters are active, regardless of whether
  results remain.
- The action clears column selections and comparison filters, resets
  pagination to page 1, and preserves publication scope, non-column filters,
  sort, direction, and Details view. Navigation remains URL-backed and applies
  immediately when activated; there is no draft or confirmation.
- At 720px and below, keep the existing mobile clear control, label it “Clear
  columns”, and do not show a duplicate toolbar action.
- Keep Find's existing global “Clear all filters” behavior unchanged.
- A publication with no active recipes keeps its existing “Back to Library”
  recovery. If a filter request fails, retain the URL criteria and use the
  established error behavior.

## Scope and dependencies

Reuse `searchHref`, the existing filter classification, the publication
empty-state, and the mobile clear-filter contract. No migration, persistent
filter inventory, or recipe/publication write is involved. Keep the reset
publication-scoped and do not clear immediate Star, Heart, or visibility
filters.

## Acceptance mapped to tests

- On desktop, verify the toolbar exposes “Clear columns” when column filters
  are active, including when those filters produce zero results; ensure the
  action is hidden when there are no active column filters.
- Activate the action; verify column-filter URL parameters are removed, the
  publication path, non-column filters, sort, direction, and view are
  preserved, pagination resets, and the matching rows return.
- Verify the toolbar action is hidden at 720px and below, where the existing
  mobile “Clear columns” control remains available and functional.
- Verify an actually empty publication retains “Back to Library” and does not
  show a misleading filter-reset action.

## Verification result

The focused Chromium E2E test passed on desktop and mobile. It confirms the
desktop action is keyboard-activatable, removes column filters, preserves the
Star filter and publication route, resets pagination, and returns matching
rows; on mobile, the same label and recovery behavior remain available. The
broader suite and comprehensive accessibility audit remain unverified.

## References

- [Effort 7 brief](../effort-7-sort-filter-by-tags.md)
- [Publication recipe explorer](<../../../../../src/app/publications/[id]/recipe-explorer.tsx>)
- [Mobile column-filter controls](../../../../../src/app/recipes/find/recipe-column-filter.tsx)
- [Recipe search E2E tests](../../../../../tests/e2e/recipe-search.spec.ts)
- [Comprehensive reference § 7.1](../../../../plans/comprehensive-reference/04-publications-and-search.md#71-recipe-and-publication-search-and-filters)
- [Visual design guide](../../../../plans/visual-design.md)
