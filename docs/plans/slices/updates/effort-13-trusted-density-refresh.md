# Effort 13: Trusted-density refresh and derived amounts

**Status:** Implemented and locally verified in app version 1.32.3. The
trusted-density journeys, including one-decimal derived gram display with
exact internal conversions and Settings refinements, pass on Chromium and Fold 6.
**Tracker entry:** `c864291c-34c8-47b6-be26-6b8686110d30` — Feature,
unarchived in the current Admin Updates response. The entry asks for recipes to
use current trusted densities when a counterpart is not manually overridden,
including after saving and reopening.
**Effort number:** Assumed to be 13, following the latest approved
[Effort 12](effort-12-measurement-and-admin-update-fixes.md). The Admin Updates
entry itself does not assign an effort number.

## Outcome

For private recipes with a trusted density, persist the source dimension and
any manual override, but not a density-derived counterpart. When a saved row
has only one Volume or Weight measurement, private recipe detail and edit views
derive the missing dimension from the current density. A saved pair is a
manual override. The user confirmed that existing paired weights with a
trusted density were derived and approved removing those saved Weight
measurements across all accounts. This is a one-time cleanup of already-saved
data, not a recurring runtime update.

## Current evidence

- [Slice 15](../build/15-trusted-density.md) established transient editor
  derivation and manual overrides. Effort 13 extends its save and private-reader
  behavior; the Slice 15 brief now links to this follow-up.
- [Measurement serialization](../../../../src/lib/recipes/measurement-rules.ts)
  omits the draft counterpart marked `derivedFromDensity`, while
  [ingredient-row serialization](../../../../src/lib/recipes/ingredient-rules.ts)
  preserves a manually entered pair.
- Private recipe loading already retrieves the current density through
  [recipe data loading](../../../../src/lib/recipes/data.ts). The
  [recipe reader](../../../../src/app/recipes/recipe-reader.tsx) derives a
  missing Volume or Weight dimension for private display and preserves a
  display-only marker so standalone output can omit it, without showing a
  derivation cue in the reader.
- [Recipe output generation](../../../../src/app/recipes/recipe-output-generator.ts)
  removes the display-only derived marker from private standalone output; the
  public projection remains allow-listed, and portable database export retains
  its existing snapshot contract without consuming reader-derived values.
- The approved one-time account-wide cleanup is implemented in
  [migration 20270130000000](../../../../supabase/migrations/20270130000000_effort13_trusted_density_refresh.sql)
  and covered by an isolated migration test.
- The [density rules](../../../../src/lib/recipes/density-rules.ts) already
  calculate both directions, ranges, and exact values. Reusing them preserves
  the current measurement math.
- The existing editor is the closest interaction pattern: it handles
  source changes, target-unit changes, manual override, clear-and-blur, and
  accessible derived status. It serves immediate editing well, but its
  transient state does not survive saving. The reader's existing paired
  measurement layout is the closest display pattern; the derived value remains
  plain recipe content, with an internal marker only for standalone-output
  filtering.
- The [roadmap](../../delivery-roadmap.md) marks Slice 15 complete and has no
  roadmap item for this follow-up. This is one coherent saved-recipe journey,
  not a new DLC or multiple sub-slices.

## Proposed scope

1. For a private recipe row with one saved Volume or Weight measurement and a
   current trusted density, derive the missing counterpart from that source in
   both the reader and editor.
2. Keep immediate editor derivation and manual-override behavior. Saving omits
   the derived target; an explicitly edited target is saved with its source and
   remains an override after reopening. Clearing it restores derivation.
3. Treat a saved pair as a manual override. Do not replace either value merely
   because density changes or the recipe is viewed.
4. On private reader display, keep the current derived value in the existing
   measurement group without a visible or screen-reader derivation cue. Keep
   its display-only marker so standalone output can omit the transient value.
5. The one-time migration removes Weight only from existing paired
   Volume/Weight measurements whose canonical ingredient has trusted density;
   it retains Volume. Pairs without density and Weight-only rows remain
   untouched.
6. Do not write recipe measurements, versions, or history because density
   changes or a recipe is viewed. Keep private print, public output, and
   portable exports unchanged; the portable database export continues to
   include trusted densities through its existing allow-list, not derived
   reader measurements.

The current data model does not distinguish an explicit Weight override from a
previously calculated Weight. The user confirmed that paired Weight values
with a current trusted density are derived, and approved applying that
classification account-wide. The migration removes Weight only from rows that
have both measurements and a trusted density at migration time; pairs without
a current density remain manual. New overrides remain distinguishable because
a manually saved pair is stored as both dimensions, while a derived target is
omitted.

## Existing-data boundary

The current schema has no provenance flag for a saved measurement. The user
confirmed that a paired Weight with a current trusted density is derived and
approved this rule for all accounts. The migration removes those Weight rows
account-wide and retains Volume; pairs without a current density and
Weight-only rows remain untouched. This classification applies only to the
one-time migration. Afterward, any saved Volume/Weight pair means both values
are manual overrides.

## User flow and state transitions

- **View:** A saved single dimension plus a valid current density displays the
  derived counterpart. The one-time migration converts eligible legacy pairs
  to a Volume-only source. A saved pair is a manual override. Without density,
  existing saved values remain in use.
- **Edit:** Load the counterpart as derived from whichever single dimension is
  saved. Changes to the source amount or unit update only that derived value.
  Editing the target turns it into a manual override that survives reload.
- **Clear:** Clearing a manual override and leaving the field re-derives it
  under the current editor behavior. Saving then persists only the source
  dimension. Clearing the source or entering invalid/incomplete source data
  clears only the derived counterpart.
- **Density change:** Settings continues to save density through its existing
  revision-checked action. A subsequent private detail load or edit load uses
  the new density for a missing counterpart. A stored pair remains unchanged.
  The action does not write or version recipe data.
- **Submit:** A valid recipe save stores the source and any manually entered
  override; it does not store a density-derived counterpart.
  The usual recipe version check and save-error behavior remain in force; a
  failed or conflicting save retains the editor draft.
- **Cancel/reload:** Canceling discards staged recipe edits. Reloading uses the
  saved source or manual pair and the current density.
- **Invalid or missing data:** Existing measurement validation remains
  authoritative. If derivation cannot produce a positive finite amount, do not
  fabricate a value; retain the valid saved source and expose the existing
  validation/error behavior in the editor.

## Boundaries and exclusions

- Exclude public pages, printed output, and portable exports from this
  behavior. This follows the current Slice 15 output boundary; changing private
  print semantics would be a separate scope decision.
- Do not infer which side of a saved legacy pair was once calculated.
- Do not add density history, multiple densities, density profiles, automatic
  ingredient renaming, or writes to recipe records after a Settings change.
- Do not change nutrition or Count/Things precedence. Continue using the
  existing density and equivalent rules for those independent calculations.
- Preserve the Settings density editor's optimistic catalog revision and
  audit-history behavior. Its approved presentation refinements are limited to
  row-to-edit activation, hover/tooltip behavior, and existing-row alignment;
  density semantics and persistence remain unchanged.

## Dependencies and failure boundaries

- Reuse Slice 15's one-density-per-canonical-ingredient model and
  `deriveDensityRange` conversion rules.
- Reuse the versioned recipe-save path and existing Settings density action.
- Density remains owner-scoped and private under current RLS. Derived display
  values must not add density fields to public allow-lists or browser payloads.
- The account-wide one-time migration is covered by the isolated local
  migration harness. Do not run it against a hosted or linked database as part
  of local verification.
- Density-save conflicts and recipe-save conflicts retain their existing
  separate recovery behavior. Loading errors must remain visible through the
  current recipe/settings error handling; no silent fallback to a success
  state.

## UI and accessibility contract

- Keep the ingredient row's existing amount hierarchy and Volume-before-Weight
  order; add no columns or new screen.
- In the private reader, keep the generated amount in the existing measurement
  group without a visible or screen-reader derivation cue. Preserve its
  display-only marker for standalone-output filtering.
- In the editor, retain the established calculator tint/icon, `Derived from
  density` status, focus order, and keyboard behavior. The derived target
  remains editable; editing it is the explicit override action. Derived gram
  values display at most one decimal place while `derivedQuantity` retains the
  exact conversion. Other derived units use normal input formatting;
  authored and manually overridden gram values retain normal input precision.
- In Settings, the density expression is an accessible edit button without a
  measurement tooltip or value hover styling. Hover highlights only the
  ingredient name, focus retains a visible ring, and existing-row separators
  and preview align with the controls while actions stay at the row's far edge.
- Preserve compact controls and prevent horizontal overflow on desktop and
  mobile. Check the recipe ingredient row at the existing responsive layouts,
  including the relevant reflow boundary.

## Acceptance checks mapped to automation

1. **Serialization and formatting unit tests:** A density-derived target is
   omitted from the saved payload while its exact source amount and unit remain;
   a manually edited pair is preserved. Cover one-decimal derived gram
   formatting with exact internal scalar/range conversions, other-unit input
   formatting, and both derivation directions.
2. **Private editor E2E:** Save a derived recipe and verify only its source
   dimension is stored; reopen and verify the current derived value and status.
   Update the density and verify a fresh view/edit derives the new value.
3. **Override E2E:** Edit the derived target, save both dimensions, change the
   density, and verify the saved pair is unchanged. Clear the override, blur,
   save, then verify the target is again derived and follows a later density
   change.
4. **Read-only persistence checks:** Verify density changes and recipe views
   do not change the recipe version, measurement rows, or recipe-history
   snapshots. Verify the migration retains pairs without density and
   Weight-only rows, and that a saved manual pair remains unchanged after a
   density change.
5. **Reader presentation and accessibility:** Verify source and derived amounts
   use existing scaling/unit preferences, ranges retain shape, the derived
   value remains available to assistive technology without an additional
   derivation cue, and standalone output omits it. Run focused Chromium and
   Fold 6 browser/axe checks at desktop and mobile widths; capture
   representative screenshots.
6. **Privacy regression:** Confirm private standalone output removes
   display-only derived values, public recipe output remains allow-listed, and
   portable database export retains its existing schema without including
   display-only derived measurements.
7. **Settings interaction and geometry:** Verify the density expression opens
   inline editing without a tooltip or value hover change, ingredient-name
   hover remains, and existing-row separators/preview align with the controls.
   Run on Chromium and Fold 6.

## Assumptions and decisions for approval

- **Approved migration:** Across all accounts, remove Weight from existing
  pairs only when a current trusted density exists. The user confirmed those
  paired values are derived. Leave pairs without a current density intact.
- **One-time boundary:** New recipe saves must not persist derived
  counterparts. A clean database has no eligible legacy pairs; the ordered
  migration may run as a no-op during a fresh setup, but it must not be
  manually rerun or implemented as a recurring data update.
- **Approved output scope:** Limit live derivation to the private reader and
  editor. Keep private print and public output at their existing
  saved-measurement behavior; keep the portable database export schema and
  stored-density behavior unchanged.
- **Reader presentation:** Show the derived value without a visible or
  screen-reader derivation cue; preserve the display-only marker used to omit
  derived values from standalone output. Keep the editor's existing cue.
- **Effort numbering:** Use Effort 13, following Effort 12; adjust the brief
  name if the project assigns this entry a different number.

## Documentation and completion follow-up

Slice 15, Comprehensive Reference § 3.3, the data-model notes, visual design
guide, decision log, and delivery roadmap now reflect the implemented behavior
and version. The package version follows the repository's minor-version
practice for Feature efforts.

## Implementation and verification

- Implemented save filtering, private reader and edit-load derivation,
  display-only output stripping, and the account-wide one-time migration.
- Focused unit tests passed: 82 tests across density, measurement, and
  ingredient serialization suites. TypeScript typecheck and targeted Biome
  checks passed.
- The isolated migration test passed its account-boundary, no-density,
  Weight-only, recipe-version/history, and repeat-run checks. No hosted or
  linked database was changed.
- The saved-recipe refresh browser journey passed on Chromium and Fold 6,
  including density refresh, editor reload, manual override behavior,
  unchanged recipe history, and downloaded HTML exclusion. Desktop/mobile
  accessibility and geometry checks and screenshot review passed in the
  preceding focused browser run.
- The editor journey exposed that derived editable amounts used the rounded
  reader formatter. Updated it to use exact input formatting and corrected
  browser assertions to distinguish edit precision from preferred-unit reader
  display. Scalar and ranged precision, both editor layouts, and manual
  overrides now pass on Chromium and Fold 6.
- The latest full repository Markdown lint reports 32 existing diagnostics in
  guidance, prompt, and older workstream lines; newly added documentation and
  trace lines are clean.
- Package and lockfile were bumped from 1.31.6 to 1.32.0, following the
  repository's minor-version practice for Feature efforts. Public, export, and
  portable-data unit suites passed; those output paths remain unchanged.
- The reader derivation indicator was removed while retaining its output
  filtering marker, and the Settings equation now opens inline editing without
  a measurement tooltip or hover decoration. Hover highlighting is limited to
  the ingredient name. The package and lockfile were bumped to 1.32.1.
- The existing-row Settings editor alignment is documented and covered by
  geometry assertions. Derived gram values display at most one decimal place
  without reducing the exact internal conversion; the updated unit and
  desktop/mobile regression tests are included in app version 1.32.3.
