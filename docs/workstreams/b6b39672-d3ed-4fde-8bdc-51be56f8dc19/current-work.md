# Purpose: Implement difficulty-2 fixes from the Admin Updates effort assessment

## Progress History

- 2026-11-29: Started research after retrieving the current Admin Updates entries. The worktree contains unrelated
  existing changes that will be preserved.
- 2026-11-29: Mapped all eight difficulty-2 Fix rows to active, non-archived tracker entries and checked their contracts
  and implementation paths. Preparation management and alphabetical insertion conflict with or extend current catalog
  behavior; the Things report needs a concrete reproduction. Pausing for review before production edits.
- 2026-11-29: Resumed in session 7eb951d8-ade0-4856-a5e7-0b925f4113b0 to present the review context in readable Markdown
  before asking for decisions.
- 2026-11-29: The user supplied a Find screenshot confirming hidden Rating, Star, and Heart columns still occupy a
  second row, chose alphabetical insertion for new values without reordering existing ones, clarified that Preparation
  uses editor suggestions and Specifics is separate, and confirmed clipboard image origin should not matter. The
  provided public recipe page does not reproduce the Things preference report.
- 2026-11-29: The user requested approval of two effort briefs before production changes, confirmed Preparation should
  be managed in Settings with existing values imported, and supplied the correct shared recipe URL. Its public view
  shows the saved Things (Stick) measurement; the private route remains inaccessible without sign-in.
- 2026-11-29: Drafted both effort-level briefs. They separate the work into one-demonstration slices for later
  implementation and flag the Recipe-preference default for Things as a contract change needing approval.
- 2026-11-29: The user approved Effort 1 and requested that Effort 2 also cover the caret jump caused by modifier-order
  normalization while typing photo widths. Revised Effort 2; its approval is pending.
- 2026-11-29: The user clarified the desired fix is to remove modifier resorting entirely and allow `-w###` anywhere
  after `+photoNN`. Effort 2 now proposes preserving authored order through save and reload.
- 2026-11-29: The user approved revised Effort 2. A fresh API fetch confirmed the active tracker still contains the
  difficulty-2 items; slice preparation can proceed, with production edits still gated on focused slice briefs.
- 2026-11-29: Prepared nine one-demonstration slice briefs and recorded the accepted Preparation, picklist-ordering,
  Things preference, and photo-modifier decisions. The Find brief also captures the source entry's minimum-width
  scrolling requirement, confirmed by the supplied screenshot.
- 2026-11-29: Implemented Average Measures fraction and arithmetic parsing with a field-scoped exact parser. Focused
  unit and Chromium browser tests passed, including save/reopen, density derivation, and invalid-save preservation;
  the comprehensive reference and slice status now match the verified behavior.
- 2026-11-29: Re-fetched Admin Updates and confirmed the Find fix remains active. Added a failing layout regression,
  corrected hidden-marker specificity and Find's default track sizing, then verified the focused Chromium case at
  768px and its 760/761px, wide-desktop, mobile, and saved-width checks. No schema or hosted data changed.
- 2026-11-29: Implemented Preparation as an account-managed Settings catalog while keeping recipe rows as text.
  Local migration and 28 database assertions, focused unit tests, typecheck, and desktop/mobile Chromium coverage
  passed. Browser coverage also verifies that deleting a referenced value requires an explicit clear choice.
- 2026-11-29: New Recipe picklist values now insert before the first case-insensitively greater label without
  reordering existing values. A manually reordered list with gaps, duplicate rejection, conflict handling, and
  history passed 17 database assertions; Settings and editor additions passed the full Chromium picklist file.
- 2026-11-29: The private reader now keeps saved Count/Things measurements under the relevant Recipe unit
  preference, with equivalents available through the existing `Units` picker. Reset restores the authored
  measurement; public readers retain saved Things output and expose no private equivalents. Unit tests, the full
  density/reader browser file, and public-equivalent browser coverage passed.
- 2026-11-29: Enter now focuses the trailing empty row in the submitted ingredient's own section. The new
  browser regression reproduces the former cross-section focus and verifies suggestion selection, Tab, Escape,
  Save, and preservation of the earlier section's blank row. The complete ingredient-section browser suite and
  focused mobile ingredient-entry keyboard coverage passed; typecheck passed.
- 2026-11-29: Clipboard images now stage in recipe and publication creation until Save. The shared paste action
  reports unsupported/denied access and preserves valid selections; focused browser coverage passed on Chromium
  and Fold 6. Typecheck, targeted Biome, and responsive screenshot checks passed. The Fold 6 retry action is
  keyboard-activated because that emulator's pointer scrolling cannot reach the below-fold control.
- 2026-11-29: `+p` cancellation now preserves the trigger and restores the caret; choosing a photo replaces it
  with the stable reference and restores focus/caret. Focused Chromium and Fold 6 coverage, typecheck, and
  targeted Biome passed.
- 2026-11-29: Photo modifier suffixes now retain authored order in the editor and stable content while rendering
  still parses modifiers semantically. Unit tests, per-character caret and save/reopen browser coverage on
  Chromium and Fold 6, typecheck, and targeted Biome passed. Product references now state the order-preserving
  contract.
- 2026-11-29: Completed the requested publication-creation cover refinement. A cover-shaped trigger now sits at
  the upper right of Publication type and opens a staged **Manage publication cover** pane. Portaling the pane
  and centering it in the visual viewport keeps its actions in view on Fold 6; focused desktop/mobile E2E,
  typecheck, Biome, and whitespace checks passed. Markdown lint found no issues in the updated sections; existing
  findings remain in the earlier visual-design content and workstream entries.
- 2026-11-29: Replaced the publication draft pane's clipboard button with the dialog-level paste handler and
  labeled Ctrl+V/Command+V paste area used by publication-cover management. Chromium and Fold 6 E2E checks
  passed for paste, validation, staging, cancellation, and upload retry. Typecheck and whitespace checks passed;
  targeted Biome reported only three existing CSS warnings. Full Markdown lint remains red on existing findings.
- 2026-11-29: Add Recipe now opens a staged **Manage recipe photos** pane from the Name-row photo control.
  Device selection, mobile camera capture, and dialog-scoped Ctrl+V/Command+V paste share the same pane; Done
  keeps edits in the creation draft and Cancel restores the prior selection. Twelve focused Chromium/Fold 6
  E2E cases and typecheck passed. Desktop screenshots with zero and one staged photo were reviewed.
- 2026-11-29: Investigated a screenshot showing inline file and clipboard controls. A fresh Add Recipe page
  renders only the right-aligned camera trigger; the file inputs and paste area remain inside the closed
  management pane. The screenshot does not match the current render, so no UI code change was needed.
- 2026-11-29: Clarified the creation trigger and pane-only picker/paste controls in the comprehensive reference,
  visual guide, and slice brief. Added E2E assertions for no inline controls and right-edge alignment; the
  Chromium/Fold 6 regression, typecheck, Biome, focused Markdown lint, and whitespace check passed.

## Save Point

- Goal/status: Approved Efforts 1 and 2 and the recipe/publication creation media refinements are implemented
  and locally verified; the reported Add Recipe layout mismatch was checked against a fresh render.
- Repository/branch: `/home/joshlamont/Code/recipe-box`, `main`.
- Current step: All requested implementation work is complete.
- Last verified result: Recipe creation's focused media, recipe, and offline E2E cases passed on Chromium and
  Fold 6, covering the pane, paste, staging/cancel, device fallback, and post-save behavior. Typecheck and
  whitespace checks passed; targeted Biome passed on the changed component/media files. A fresh `/recipes/new`
  render showed the right-aligned photo trigger with no inline picker or paste controls. The new Add Recipe
  layout regression passed on Chromium and Fold 6; updated product-document ranges passed Markdown lint.
  The full Biome check still reports existing warnings in `recipes.spec.ts`.
  See [trace.md](./trace.md).
- Next action: None; the reported layout discrepancy is documented and regression-tested.
- Checklist: [checklist.md](./checklist.md)
- Trace: [trace.md](./trace.md), last action: added and ran the Add Recipe photo-trigger layout regression.
