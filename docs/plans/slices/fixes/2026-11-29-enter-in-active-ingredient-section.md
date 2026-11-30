# Recipe Editor: Enter Stays in the Active Ingredient Section

**Status:** Complete — implemented and verified locally.

## Outcome

When Enter commits an ingredient or Preparation edit in a later ingredient set,
focus moves to that same set's next empty row instead of an empty row in an
earlier set.

## Behavior and boundaries

- Preserve the existing two-Enter suggestion contract: the first Enter selects
  an active suggestion; the next Enter commits the field/row.
- Resolve the post-commit target using the submitted row's ingredient-set ID.
  Use or create that set's trailing empty row; never choose an empty row from a
  different set based on flattened form order.
- Keep other ingredient sets and their draft rows unchanged. Do not change Tab,
  Escape, click, mobile row-pane, Save, or Cancel behavior.
- Focus restoration remains keyboard-visible and occurs after the updated rows
  render. No database or schema change.

## Implementation and verification

- Enter now targets the trailing empty row whose ingredient-set ID matches the
  submitted row. The browser regression confirms a later section receives focus
  while the earlier section's empty row remains unchanged.
- `commitRows` already creates a trailing empty row for each set before focus is
  resolved, so no separate missing-row recovery path is needed.
- The regression also verifies first-Enter suggestion selection, Tab, Escape,
  explicit Save, and the existing accessible label.
- The full `ingredient-sets.spec.ts` suite passed five tests across Chromium and
  Fold 6; the desktop-only regression was skipped on Fold 6. The focused
  ingredient-entry keyboard test in `measurements.spec.ts` passed on both
  projects. `npm run typecheck` passed.
- Targeted Biome checks completed with two unused-import warnings in the
  already-modified editor file; the new test file had no findings.

## Acceptance tests

- Browser regression: leave an empty row in the first set, commit a valid
  ingredient or Preparation in a later set with Enter, and assert focus is on
  the later set's empty row.
- Cover the no-existing-trailing-row recovery path if reachable, and prove no
  row in another set is modified.
- Verify first-Enter suggestion selection, Tab navigation, Escape, and explicit
  recipe Save remain unchanged.
- Assert the focused cell is visible and announced by its existing accessible
  label.

## Existing pattern and references

- Parent: [Effort 2](../update-efforts/effort-2-editing-and-media.md)
- [First-draft spec: ingredient sets and Enter behavior](../../first-draft-spec.md)
- [Comprehensive reference: ingredient editing and keyboard behavior](../../comprehensive-reference/02-ingredients-and-presentation.md#43-manual-reordering)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: ingredient editor](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Ingredient rows editor](../../../../src/app/recipes/ingredient-rows-editor.tsx)
- [Ingredient set browser tests](../../../../tests/e2e/ingredient-sets.spec.ts)
