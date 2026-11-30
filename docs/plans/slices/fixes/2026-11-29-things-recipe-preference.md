# Reader: Recipe Preference Keeps the Saved Things Measurement

**Status:** Implemented and locally verified; not deployed. One demonstration.

## Outcome

In the private reader, the **Recipe** unit preference shows a saved Count or
Things measurement by default even when a Volume or Weight equivalent exists.
For the reported case, the initial display is `1 ¾ sticks`, not its cup
equivalent.

## State and behavior

- Apply only when the private reader's relevant unit preference is Recipe and
  the recipe has a saved Count/Things source measurement.
- Keep the equivalent available in the existing unit picker. Switching to
  cups or another equivalent is transient; Reset clears the override and
  restores the saved Things value.
- Preserve US customary and Metric conversion behavior, scaling, explicit
  equivalent data, and the saved recipe amount.
- Do not expose private equivalents or account preferences in public recipes.
  Public output continues to use the recipe's saved value.
- No data migration or persistence change. Reader overrides and Reset remain
  temporary.
- The private behavior was not independently reproduced in the review browser:
  the private route redirected to Sign In. The supplied shared page does show
  the saved `1 ¾ sticks` value. Treat this as a reported defect with automated
  reproduction, not as a visually verified private baseline.

## Acceptance tests

- Unit/component coverage uses a Things source and an available cup equivalent.
  Under Recipe preference, assert Things initially, cups after selection, and
  Things again after Reset.
- Browser coverage saves/loads a recipe with a Things source and equivalent,
  verifies the private reader across the full switch/reset flow, and confirms
  the recipe data remains unchanged.
- Public reader coverage confirms the account preference and private equivalent
  remain unexposed and the saved Things output remains unchanged.
- Preserve keyboard operation and the unit picker's accessible label and
  focus behavior.

## Existing pattern and references

- Parent: [Effort 1](../update-efforts/effort-1-catalog-and-display.md)
- [First-draft spec: Recipe unit preferences](../../first-draft-spec.md)
- [Comprehensive reference: unit display preferences and equivalents](../../comprehensive-reference/02-ingredients-and-presentation.md#35-unit-display-preferences)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: reader unit controls](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Reader measurement rendering](../../../../src/app/recipes/recipe-reader.tsx)
- [Equivalent resolution](../../../../src/lib/recipes/measure-equivalent-rules.ts)
- [Reader unit tests](../../../../tests/unit/recipe-reader-rules.test.tsx)
