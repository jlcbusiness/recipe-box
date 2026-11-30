# Admin Updates Effort 1: Catalog and Display

**Status:** Approved; all five implementation slices are complete and locally
verified.

This is an effort-level review brief, not one roadmap slice. If approved, each
numbered demonstration will receive a focused, single-demonstration slice brief
before its production changes.

## Outcome

Address the five difficulty-2 Fixes involving measurement input, Find columns,
Preparation settings, picklist insertion order, and the private reader's
Count/Things equivalent display.

## Included updates

1. Average Measures accepts fractions and arithmetic.
2. Find column visibility does not leave hidden marker columns in the layout.
3. Preparation options can be managed in Settings.
4. New recipe picklist values are inserted alphabetically without reordering
   existing values.
5. The private reader's Recipe preference respects a saved Things measurement.

## Implementation slices

- [Average Measures fractions and arithmetic](../fixes/2026-11-29-average-measure-fractions.md)
- [Find hidden-column and scrolling behavior](../fixes/2026-11-29-find-hidden-columns.md)
- [Preparation Settings picklist](../fixes/2026-11-29-preparation-picklist-settings.md)
- [Alphabetical insertion for new Recipe picklist values](../fixes/2026-11-29-picklist-alphabetical-insertion.md)
- [Things under the Recipe reader preference](../fixes/2026-11-29-things-recipe-preference.md)

## Evidence and current behavior

- Average Measures already accepts arithmetic, but its decimal parser rejects
  fraction literals. Keep its saved numeric representation; do not broaden
  unrelated numeric fields.
- The user-provided Find screenshot shows Rating, Star, and Heart headers and
  values still taking a second row after those columns are removed from the
  selected visible columns. The remaining columns also stretch well beyond
  their content; the request is to use their minimum widths and scroll rather
  than wrap into another header/value row. The screenshot is retained in
  session evidence, not embedded in this repository document.
- Preparation is a suggestion picklist in the recipe editor. Its options
  currently combine built-in values, saved recipe Preparation values, and the
  current draft. Preparation is not a managed Settings category. Specifics is a
  separate text field and is out of scope.
- New managed recipe picklist values currently append. Existing Settings
  behavior also permits manual reordering.
- The user reports that the private reader shows butter in cups although the
  recipe was entered as Things (Stick), and that Things (Stick) is available in
  the unit picker. The supplied shared page displays the saved quantity as
  `1 ¾ sticks`. The private route redirects to Sign In in the review browser, so
  the private preference behavior has not been independently reproduced.
- The current product reference says that when only one equivalent dimension is
  available, the private reader shows it initially and offers Count/Things in
  the unit picker. The reported Recipe-preference behavior therefore conflicts
  with the documented default and must be treated as an intentional contract
  change, not merely a display bug.

## Proposed behavior

### 1. Average Measures fractions

Accept simple fractions and mixed fractions alongside the existing arithmetic
input, normalize them to the existing numeric value, and retain current
validation for zero, invalid, and out-of-range values. Do not store fraction
strings or change ingredient amount parsing outside Average Measures.

### 2. Find column visibility

When Rating, Star, or Heart is hidden, remove its header and cells from layout
and accessibility output. Hiding all three must not leave the second row shown
in the supplied screenshot. Keep visible columns at their defined minimum
widths unless the user has resized them; when their combined width exceeds the
available viewport, keep the columns on one row and scroll within the table
container. Preserve saved column choices, ordering, and user-resized widths,
and avoid page-level horizontal overflow.

### 3. Preparation in Settings

Add Preparation to the existing account-managed Recipe picklists UI and import
the distinct, non-empty values already stored in recipe rows, along with the
existing built-in suggestions. Keep recipe rows storing Preparation as text;
do not change Specifics or introduce ingredient-row foreign keys.

Proposed lifecycle:

- Settings add, rename, merge, and delete use the existing picklist manager's
  revision and conflict behavior. Renames and merges update matching recipe-row
  text; deleting a referenced value requires an explicit replacement or clear.
- The recipe editor continues to offer suggestions and allow an unmatched
  typed value. Proposed default: adding a new Preparation from the editor adds
  it to the account catalog immediately, while assigning it to the recipe
  remains staged until recipe Save. Canceling the recipe does not undo the
  catalog addition.
- A catalog write failure is visible and must not report a successful addition.

Editor-created Preparation values are added to the managed catalog
immediately, while assignment to the recipe remains staged until recipe Save.
Canceling the recipe does not undo the catalog addition.

### 4. Alphabetical insertion for new values

For managed recipe picklists, insert each newly added value at its
case-insensitive alphabetical position. Preserve the relative order of all
existing values, including any manual order; do not alphabetize the whole
category. Keep the existing drag and keyboard reorder behavior. Duplicate and
revision-conflict handling remains visible and unchanged.

### 5. Recipe preference and Things

When the private reader's relevant volume/weight preference is **Recipe**,
display the ingredient's saved Things value (for example, `1 ¾ sticks`) by
default rather than automatically showing its available cup equivalent. Keep
the unit picker so the reader can temporarily choose cups; Reset returns to
the saved Things value. Preserve public output and explicit public/private
data boundaries. This is an approved change to the current single-equivalent
default in the comprehensive reference; reconcile that contract in this
slice.

## Data, UI, and failure boundaries

- Any Preparation catalog migration is account-scoped, preserves existing
  recipe-row text, and runs locally in tests. No hosted database changes.
- Preserve the current Settings picklist's collapsed-by-default layout,
  category selector, keyboard reordering, visible focus, labels, and failure
  feedback.
- New catalog writes are revision checked. Failed writes show the existing
  conflict or permission feedback; no success-shaped fallback.
- Reader preference changes and unit overrides remain transient. Do not change
  stored measurement amounts, public projections, or expose account preference
  data on public pages.
- No Admin Updates tracker entries are changed.

## Acceptance checks

- Unit coverage proves fractions and arithmetic parse to the intended numeric
  value and invalid input remains rejected.
- A Find browser test hides all three marker columns and asserts no hidden
  headers/cells, no extra marker row, one-row table structure, content/minimum
  column sizing with container scrolling when needed, and no page-level
  horizontal overflow. Visible-column behavior and saved width overrides
  remain covered.
- Settings tests cover migration of existing Preparation values, add/rename/
  merge/delete reference behavior, account isolation, revision conflicts, and
  the approved recipe-editor add lifecycle. Recipe tests prove Specifics is
  unchanged and Preparation selection remains staged until Save.
- Picklist tests add values after a manually reordered list and prove existing
  relative order is preserved while the new value is inserted as approved.
- Private reader tests use a recipe with a Things (Stick) source and a cup
  equivalent. Under Recipe preference, assert the approved default, transient
  switch to cups, and Reset behavior. Public output continues to show the saved
  value without exposing private preferences.
- Run responsive and keyboard/focus checks for the changed Settings and Find
  views at the relevant desktop and mobile widths.

## Exclusions

- No changes to Specifics, ingredient naming, measurements outside Average
  Measures, or unrelated catalog categories.
- No changes to public recipe data or public unit preferences.
- No sorting of existing manually ordered catalog values.
- No work on difficulty-3 or higher Admin Updates entries.

## References

- [Effort assessment](../../admin-updates-effort-assessment.md)
- [First-draft spec](../../first-draft-spec.md)
- [Ingredient and presentation contract](../../comprehensive-reference/02-ingredients-and-presentation.md)
- [Settings picklist contract](../../comprehensive-reference/05-settings-and-taxonomies.md#8-settings-taxonomies-and-picklists)
- [Find and column contract](../../comprehensive-reference/04-publications-and-search.md)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Average Measures editor](../../../../src/app/settings/ingredient-catalog-manager.tsx)
- [Find column styles](../../../../src/app/styles/recipe-query.css)
- [Preparation option loading](../../../../src/lib/recipes/data.ts)
- [Picklist manager](../../../../src/app/settings/recipe-picklist-manager.tsx)
- [Recipe picklist action](../../../../src/app/actions/recipe-picklists.ts)
- [Reader equivalent rules](../../../../src/lib/recipes/measure-equivalent-rules.ts)
- [Reader display](../../../../src/app/recipes/recipe-reader.tsx)

## Approval

Approved by the user on November 29, 2026. Create one-demonstration slice
briefs for the five included behaviors before production changes. Record the
accepted contract changes in the decision log and update the comprehensive
reference with the verified implementation.
