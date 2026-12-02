# Effort: Makes accepts decimal quantities

**Status:** Approved on 2026-12-02. Production implementation is authorized.

## Selected Admin Update

- `7401a4bb-b7a8-4248-a073-ac0c060e7af2` — Fix, incomplete and unarchived in
  the fresh Admin Updates response: “Makes doesn't allow for decimal or
  fraction.”
- The selected row in the [effort assessment](../../admin-updates-effort-assessment.md)
  is **Makes accepts decimals**. Its estimate assumes numeric decimal values are
  stored rather than preserving fraction text.

This is one coherent maintenance change related to the already implemented
[DLC 11: Yield and servings](dlc/dlc-11-yield-and-servings.md). It does not need
a new DLC number or a separate sub-slice.

## Outcome

Allow recipe Makes quantities to be entered and stored as positive decimal
values. Preserve the existing optional quantity-and-thing pair, saved base
quantity, reader scaling, and authored thing text.

## Evidence and current behavior

- Before this effort, the product reference, data model, visual guide, decision
  log, and DLC 11 brief required Makes quantity to be a positive integer.
- [`parseMakesInput`](../../../../src/lib/recipes/recipe-rules.ts) and the
  recipe form use grouped-integer parsing; valid arithmetic expressions are
  rounded to integers. The form's Makes input uses the shared text keyboard,
  grouping on blur, and visible pair/quantity errors.
- The database column and save-function chain use `integer`; the recipe save
  trigger casts to integer, and public recipe-copy persistence casts to integer.
- Bundle validation requires a safe integer and the recipe JSON v1 schema
  declares an integer. The portable data type is already `number`.
- Reader scaling already formats fractional displayed quantities through the
  shared quantity formatter. The authored thing is kept unchanged.
- The existing Makes fieldset is the closest UI reference and remains a good
  fit: a compact, labeled quantity/thing pair beside Serves. The requested
  change is numeric input and persistence, not a new workflow or redesign.
- There is no local app server responding on ports 3000 or 3001, so rendered
  behavior could not be inspected during this research pass.

## Proposed scope

- Accept positive decimal quantities and, unless the user narrows scope,
  standard fraction notation (simple fractions, common fraction glyphs, and
  mixed numbers), converting them to numeric values rather than preserving the
  authored fraction text.
- Preserve fractional results from the existing arithmetic-expression input;
  do not round them to whole numbers. Keep the existing parser's safe,
  non-evaluating behavior and reject malformed, zero, negative, non-finite, or
  non-scalar values.
- Keep both Makes fields present together or both blank. Do not change Serves:
  it remains a positive integer.
- Store Makes quantity as PostgreSQL `numeric`, with no new fixed decimal-place
  cap; the app continues to use its existing finite JavaScript-number
  representation. Existing integer values migrate losslessly. Fraction input
  is normalized to a number, so repeating values such as one third are not
  preserved as exact rational text.
- Keep recipe reader/public/print formatting and scaling behavior. Scaling
  remains transient; only the saved base quantity is persisted, and the thing
  text is not pluralized or rewritten.
- Update the editor error wording, accessible validation state, import/export
  validation and schema, active recipe-save RPC chain, database constraint,
  import trigger, and public-copy cast so decimal values survive every existing
  path.

## Exclusions

- No changes to Serves, ingredient measurement rules, recipe scaling controls,
  Makes pluralization, or the authored thing text.
- No preservation of the original text spelling of a fraction.
- No new Admin Update tracker edits, roadmap DLC, new UI workflow, or unrelated
  Admin Updates work.
- No remote migration push or hosted-database operation.

## State, interaction, and failure contract

- **Edit:** Makes quantity and thing remain staged in the recipe form. The
  quantity accepts a positive scalar decimal/fraction or a valid arithmetic
  expression; valid expressions normalize on blur without integer rounding.
  Keep the existing text input, fieldset/legend, labels, centered 36px control,
  visible focus, and one-line quantity/thing group on desktop and mobile.
- **Submit:** Save both values together. Invalid input keeps its visible value,
  announces the existing field error, and blocks save. A server/database save
  failure remains an explicit failure and must not clear the user's edit.
- **Clear:** Clearing both fields and saving removes Makes. Clearing only one
  leaves the pair error and blocks save.
- **Cancel/reload:** Cancel discards staged edits; reload restores the saved
  pair. No autosave is introduced.
- **Reader scaling/reset:** The applied scale changes only displayed Makes.
  Reset returns to the saved base quantity, without writing recipe data.
- **Accessibility and input:** Retain the labeled text input and its standard
  text keyboard for expressions, fieldset semantics, `aria-invalid`,
  `aria-describedby`, and announced error. No pointer-only or drag interaction
  is added.

## Data, migration, and security boundaries

- A forward migration changes the Makes quantity column and active save RPC
  parameter chain to numeric, retains the positive paired-value constraint, and
  updates the import trigger and public-copy path. Existing integer rows require
  no data rewrite beyond a lossless type conversion.
- The RPC continues to enforce authentication and existing recipe ownership
  rules. No new public fields or access paths are introduced.
- Bundle and portable JSON compatibility remains additive: existing integer
  quantities remain valid, while positive numeric quantities become valid too.
- Query sorting/filtering already uses numeric Make values; verify it continues
  to work without changing its semantics.

## Acceptance checks

| Observable behavior | Automated coverage |
| --- | --- |
| Positive decimal, fraction, mixed-number, and fractional-expression inputs resolve to numeric quantities; integer inputs remain unchanged. Invalid, non-positive, malformed, incomplete-pair, and range inputs fail without rounding to an integer. | Focused cases in [`recipe-rules.test.tsx`](../../../../tests/unit/recipe-rules.test.tsx), including exact decimal math and parsing boundaries. |
| Recipe create/edit submits, reloads, and displays a fractional base Makes quantity; invalid values remain visible and block save. | Focused browser cases in [`recipes.spec.ts`](../../../../tests/e2e/recipes.spec.ts), including persisted API data and the existing accessibility/error behavior. |
| The database accepts positive decimal pairs, rejects zero/negative and incomplete pairs, and the active save RPC preserves decimals. | [`recipe_makes_constraint.test.sql`](../../../../supabase/tests/recipe_makes_constraint.test.sql) and focused recipe-save browser coverage. |
| Bundle imports, recipe JSON validation/schema, exports, history, and public recipe copies preserve numeric Makes values. | Focused cases in [`import-rules.test.tsx`](../../../../tests/unit/import-rules.test.tsx), portable JSON/schema tests, public-copy tests, and existing relevant E2E flows. |
| Existing scaling and quantity formatting remain unchanged, and the compact metadata group remains usable on desktop and mobile. | Existing scaling/reader tests plus focused layout and interaction checks at representative desktop/mobile widths when the app can run. |

## Approved behavior

The user approved accepting both decimal and standard fraction notation while
storing the resulting numeric value. The original fraction spelling will not be
preserved; existing reader formatting remains in control of how a quantity is
displayed. No fixed decimal-place limit is added, and the app continues to use
its finite JavaScript-number representation.

## Implementation status

Implemented in the forward migration
[`20270113000000_makes_decimal_quantities.sql`](../../../../supabase/migrations/20270113000000_makes_decimal_quantities.sql)
and the editor, import, and portable JSON paths. The product reference, data
model, visual guide, decision log, numeric-input contract, and DLC 11 brief now
describe the positive numeric Makes quantity.

Focused unit tests (76), the recipe-save and public-copy browser flows (desktop
and Fold 6), typecheck, and the Makes database constraint test passed. The full
database suite still reports two failures in unrelated Admin Updates reorder
audit tests; repository Markdown lint also reports existing findings. Query
sorting and screenshot-based geometry checks were not run.
