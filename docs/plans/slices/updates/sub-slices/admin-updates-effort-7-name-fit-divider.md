# Sub-slice: Preserve the Name divider after fit-all

**Effort:** [Effort 7: Sort and filter visible recipe columns](../effort-7-sort-filter-by-tags.md)

**Status:** Implemented and verified in app version 1.27.7.

## Outcome and boundaries

After double-clicking Name's left divider to fit every visible Details column,
keep the Name-to-next-column divider drawn and usable at the actual Name column
boundary. Do not silently hide the Publication column or its resize target.
Preserve viewport-row measurement, saved preferences, and horizontal table
scrolling. Use a shared 320px maximum for non-Name text columns; retain the
Name maximum of 720px and narrower bounds for structured numeric/date columns.

The user separately reported that publication Details' Name text could extend
beneath its Edit control at a narrow saved width. Keep that Name column at
least 120px: 44px for the Edit target, a 4px gap, and 72px for a title word.
Constrain and clip the desktop title row within its link so the control remains
clear; keep Find's 40px Name minimum and the existing mobile title treatment.

## Existing behavior and evidence

- `ExplorerColumnResizeHandle` renders a fit-all target on Name's left and a
  separate resize target on each column's right. Both targets are 18px wide.
- `fitColumns` measures only body rows intersecting the viewport and clamps each
  width to its configured maximum. The current E2E test verifies that fit-all
  changes State, but it does not assert that the Name/Publication divider
  remains visible or reachable afterward.
- The shared Playwright Find page showed the divider before fitting. Its current
  measured widths were Name 293px, Publication 145px, URL 240px, State 84px,
  and Occasion Details 320px. Fit-all was not triggered in the shared account,
  to avoid persisting an exploratory width change.
- The current code configures different maxima: State 180px, URL 240px, and
  Occasion Details 320px. The original implementation commit records no
  per-column rationale. The user chose a shared 320px maximum for text
  columns; numeric/date columns keep their narrower bounds.

## Proposed interaction

- Keep double-clicking Name's left divider as the fit-all gesture.
- Verify the Name right resize target still lines up with the Name column edge
  after fitting, and that the following column remains in the table.
- If the edge moves outside the viewport because Name expands, retain the
  existing horizontal-scroll behavior so the divider can be brought into view.
  Do not cap the fitted width to the viewport.
- Apply the common 320px text-column maximum to State and URL as well as
  Occasion Details and other non-Name text columns.
- Do not change the mobile layout or its 720px breakpoint.

## Acceptance mapped to tests

- In an isolated Playwright account, expose Name and Publication, create a
  visible long-name row, and double-click the Name left fit-all target.
- Assert the Publication header remains rendered and the Name resize target
  remains aligned with the Name header's right edge.
- If the target is outside the viewport, scroll the table horizontally and
  verify the divider and resize hit area remain available; confirm the page
  itself does not gain horizontal overflow.
- Assert State, URL, and Occasion Details share the 320px maximum while
  structured numeric/date columns retain their existing narrower bounds.
- Retain the existing checks for viewport-only measurement, width caps,
  persistence, sticky-copy Tab order, and the 720px mobile behavior.
- In an isolated account, save a 40px Name width in publication Details and
  verify the rendered Name cell reserves enough width for the Edit target,
  gap, and longest title word, with no text/control overlap.
- At 720px, verify the existing mobile title and 44px Edit target remain
  separate and the page has no horizontal overflow.

## Verification result

The focused Chromium E2E test passed in Find and publication Details, verifying
the Name divider remains aligned and reachable after fit-all without
page-level horizontal overflow. All 14 focused width-preference unit tests
passed, including the shared 320px text-column cap and narrower numeric/date
bounds. A separate isolated publication Details check passes at 721px and
720px, verifying the edit target has room, the title does not overlap it, and
the mobile page does not overflow. The latest fit-all regression verifies the
State column measures its direct table cell, including the full value and
horizontal spacing, in Find and publication Details. The broader suite and
comprehensive accessibility audit remain unverified.

## References

- [Effort 7 brief](../effort-7-sort-filter-by-tags.md)
- [Column resize and fit behavior](../../../../../src/app/explorer-list-preferences.tsx)
- [Sticky Details header](../../../../../src/app/recipe-list-scroll.tsx)
- [Recipe search E2E tests](../../../../../tests/e2e/recipe-search.spec.ts)
- [Visual design guide](../../../../plans/visual-design.md), Explorer Columns
  and Widths
