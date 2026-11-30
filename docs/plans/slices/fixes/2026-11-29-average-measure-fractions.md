# Average Measures: Fractions and Arithmetic

**Status:** Implemented under approved Effort 1. Focused unit and Chromium
browser tests passed on 2026-11-29.

## Outcome

In Settings, Average Measures volume and weight inputs accept positive decimal,
simple-fraction, mixed-fraction, and arithmetic values, including supported
Unicode fraction glyphs. The saved equivalent remains numeric; fraction text is
not stored.

## Behavior and boundaries

- Reuse the existing non-evaluating exact numeric-expression path and the
  Average Measures field validation. Normalize only after parsing.
- Preserve the existing text inputs, labels, density derivation, and read-only
  derived dimension. A valid edit recalculates the derived amount as it does
  today.
- Reject malformed or incomplete expressions, zero denominators, zero, and
  negative amounts with visible correction feedback. A failed Save preserves
  the draft and does not report success.
- This applies only to Average Measures. Do not change nutrition amounts,
  ingredient quantities, density inputs, or other numeric fields.
- No schema or migration change. The stored amount and units remain the
  existing numeric columns.

## Acceptance tests

- Unit coverage proves simple and mixed fractions plus arithmetic resolve to
  the expected numeric values; malformed input and division by zero fail.
- Extend the existing Average Measures browser coverage to save and reopen a
  fraction and a mixed fraction, verify the normalized numeric value, and
  verify the density-derived dimension still updates and remains read-only.
- Verify invalid input leaves the dialog open, exposes an accessible error,
  preserves the entered draft, and does not change the stored equivalent.
- Preserve the current labels, text input mode, visible focus, and dialog
  behavior; no visual redesign is in scope.

## Existing patterns and references

- Parent: [Effort 1](../update-efforts/effort-1-catalog-and-display.md)
- [First-draft spec: ingredient numeric values](../../first-draft-spec.md)
- [Comprehensive reference: ingredient quantities and density](../../comprehensive-reference/02-ingredients-and-presentation.md#3-ingredient-rows-measurements-and-density)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: Average Measures](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Average Measures editor](../../../../src/app/settings/ingredient-catalog-manager.tsx)
- [Exact numeric parser](../../../../src/lib/numeric-expression.ts)
- [Average Measures browser tests](../../../../tests/e2e/ingredient-density-ui.spec.ts)
