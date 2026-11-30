# Find: Hidden Columns Stay Hidden and Scroll as One Row

**Status:** Implemented and verified on November 29, 2026.

The focused Chromium test, TypeScript check, and browser layout assertions pass.
The 768px screenshot review confirmed one row with only the four selected
columns. Standard Biome lint reports existing warnings elsewhere in the
touched files; the changed TypeScript files pass formatting.

## Outcome

Find Details renders only selected List columns. Rating, Star, and Heart do not
reappear as a second header/value row when hidden. Visible columns use their
defined minimum widths, and overflow scrolls inside the table container.

## Behavior and boundaries

- Reproduce the supplied screenshot case: Name, Publication, State, and
  Visibility are selected; Rating, Star, and Heart are not. Hidden marker
  headers and values must not occupy layout or accessibility output.
- Keep all visible columns in one header/value row. Do not wrap marker fields
  into a second row. Use existing minimum widths unless the User has saved a
  resize; preserve selected-column order and saved width overrides.
- When the combined column widths exceed the available width, the existing
  table scroller handles horizontal movement. The page itself must not gain
  horizontal overflow.
- Hiding a column changes presentation only. Search, filters, sorting, and
  current-page values continue to use their existing data.
- No schema or preference-format change.

## Acceptance tests

- Extend Find browser coverage with the screenshot's visible-column selection.
  Assert hidden Rating/Star/Heart headers and cells are absent, no second
  marker row or empty grid tracks remain, and the page has no horizontal
  overflow.
- At the 768px reproduction width, assert the visible columns remain on one
  row and overflow is contained by the table scroller. Also verify the
  existing 760px/761px responsive boundary and a wide desktop viewport.
- Verify selected marker columns still render and saved resized widths remain
  effective after changing visibility.
- Keep keyboard operation, accessible column chooser labels, sorting, and
  filters unchanged.

## Existing pattern and references

- Parent: [Effort 1](../update-efforts/effort-1-catalog-and-display.md)
- [Comprehensive reference: Find and List columns](../../comprehensive-reference/04-publications-and-search.md#7-queries-search-and-library-explorer)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: explorer columns](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Find Details table](../../../../src/app/recipes/find/page.tsx)
- [Find table styles](../../../../src/app/styles/recipe-query.css)
- [Find browser tests](../../../../tests/e2e/recipe-search.spec.ts)
