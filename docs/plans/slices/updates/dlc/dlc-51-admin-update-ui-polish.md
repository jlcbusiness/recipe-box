# DLC 51: Admin Update UI Polish

## Status

Implemented in the app version `1.22.3` worktree. The initial focused Chromium
tests, typecheck, production build, and whitespace check passed. After the
2026-11-29 Ingredient-first typography refinement, both focused reader tests,
typecheck, and whitespace check passed. The targeted Biome run reported
formatting/style diagnostics in untouched lines and existing selector
warnings. On 2026-11-29, the Amount Type display was changed from small caps to
true lowercase; its focused Chromium test and typecheck pass.

## Source and references

- Admin Updates entries:
  - `cbb429bd-9882-45dd-bdc2-2cad590be5d1`: “potentially see how amount type is in low and small caps”
  - `75ff1cb1-8995-40b8-bd2d-fa27f1cec2b5`: “Shrink specifics text slightly”
  - `640b639d-5ed4-4dd1-b507-27e8f9d6c45b`: “Resort publication action buttons to share, edit, new”
- [Admin Updates effort assessment](../../../admin-updates-effort-assessment.md)
- [First-draft spec](../../../first-draft-spec.md)
- [Comprehensive reference: ingredients and presentation](../../../comprehensive-reference/02-ingredients-and-presentation.md)
- [Comprehensive reference: publications and search](../../../comprehensive-reference/04-publications-and-search.md)
- [Design philosophy](../../../design-philosophy.md)
- [Visual design guide](../../../visual-design.md), Recipe Ingredient Editing, Ingredient Presentation, and Publication Editing
- Current implementation:
  [measurement-editor.tsx](../../../../../src/app/recipes/measurement-editor.tsx),
  [recipe-ingredient-editor.css](../../../../../src/app/styles/recipe-ingredient-editor.css),
  [recipe-reader.css](../../../../../src/app/styles/recipe-reader.css),
  [publication detail page](../../../../../src/app/publications/%5Bid%5D/page.tsx),
  and [publication-detail.css](../../../../../src/app/styles/publication-detail.css).
- Existing tests:
  [measurements.spec.ts](../../../../../tests/e2e/measurements.spec.ts),
  [recipes.spec.ts](../../../../../tests/e2e/recipes.spec.ts),
  [public-recipes.spec.ts](../../../../../tests/e2e/public-recipes.spec.ts),
  [publications.spec.ts](../../../../../tests/e2e/publications.spec.ts),
  and [exports.spec.ts](../../../../../tests/e2e/exports.spec.ts).

The separate “remove width from Sliced” tracker entry was removed by the user
before this brief was prepared. It is not part of this slice.

## Outcome

Apply three small UI refinements without changing measurement data, reader
content, or publication actions: render Amount Type labels in lowercase,
strengthen Ingredient-first name hierarchy over Specifics, and place the
existing publication Transfer menu before Edit and Add Recipe.

## Scope

- Render the four visible Amount Type choices—Unit, Count, Things, and Feel—in
  lowercase with normal glyph forms in both the picker trigger and its option
  list. Apply the treatment with CSS; retain the existing option values, stored
  measurement types, and accessible names.
- Render Ingredient-first ingredient names at `1.10em` of the ingredient cell's
  text size and reduce Specifics to `0.80em`. Apply consistently in private,
  public, and print readers on desktop and mobile.
- Order publication detail actions as Transfer, Edit, Add Recipe. The user
  confirmed that the existing Import/Export Transfer menu is the “Share”
  position meant by the tracker entry. On mobile, preserve the current order,
  which already matches. Collections omit Edit and retain Transfer before Add
  Recipe.
- Keep the Transfer menu's existing import/export behavior, accessible name,
  keyboard operation, and focus handling. Do not add a separate Share action.

## Exclusions and boundaries

- No measurement serialization, recipe data, database schema, API, or server
  action changes.
- No new sharing behavior and no change to the Transfer menu contents.
- No change to Specifics text, case, or saved values; this is a typography-only
  adjustment.
- No layout redesign, new controls, or changes to the Sliced Size behavior.

## Existing patterns to preserve

- Render Amount Type labels in lowercase, not small caps, while keeping their
  semantic text and assistive-technology names.
- Measurement pickers use the shared keyboard-operable listbox. Preserve
  selection, Enter/Tab behavior, focus, visible focus, and compact trigger
  sizing on desktop and mobile.
- Publication detail already uses one keyboard-operable Transfer menu. Reorder
  existing controls only; retain their hit areas, labels, focus, and menu
  behavior.
- Specifics use one shared reader selector at `0.80em`. Keep its existing
  indentation, color, weight, text content, and responsive layout. Ingredient
  names use `1.10em` while retaining small caps.

## Interaction, state, and accessibility

These are presentation and ordering changes only. They do not stage or commit
recipe data, affect Save/Cancel/Reset/Reload behavior, or introduce a new
failure or recovery state. The Amount Type picker continues to select the same
category and measurement records. The publication controls keep their existing
actions and destinations.

CSS must not replace the underlying Amount Type labels or their current
accessible names. Preserve keyboard and pointer access to every picker option
and publication action, the Transfer menu's current keyboard sequence, visible
focus, mobile touch targets, and the publication page's no-horizontal-overflow
behavior.

## Test-first acceptance

- **Amount Type:** In `tests/e2e/measurements.spec.ts`, verify the category
  trigger and all four options render lowercase with
  `font-variant-caps: normal`, while the trigger keeps its `Ingredient type,
  row N` accessible name and each choice still selects the existing semantic
  category. Retain the current keyboard, focus, and compact-layout coverage on
  desktop and mobile.
- **Specifics:** Update `tests/e2e/recipes.spec.ts` and
  `tests/e2e/public-recipes.spec.ts` to assert the `0.80em` result, including
  the 14.4px Specifics size beside a 19.8px Ingredient-first name at desktop
  sizing. Cover Standard and Ingredient-first reading, public reading, and
  print; retain mobile relative sizing and no-overflow assertions.
- **Publication actions:** In `tests/e2e/publications.spec.ts` and
  `tests/e2e/exports.spec.ts`, assert Transfer → Edit → Add Recipe at desktop
  widths, confirm the existing mobile order, and cover a collection where Edit
  is absent. Preserve the Transfer menu's keyboard behavior, action
  accessibility, hit areas, and no-horizontal-overflow checks.
- Run the focused E2E tests first, then the relevant type, lint, and build
  checks. Inspect the changed surfaces in the running app with representative
  content: recipe editing on desktop and mobile; private and public reader
  presentations and print; and publication details at 641px, 640px, and a
  narrow mobile width. Check layout immediately around the publication
  breakpoint and at an intermediate desktop width.

## Assumptions

- Group the three remaining localized UI changes in one slice; the removed
  Sliced Size entry is not being implemented.
- “Share” means the current Transfer menu's position, not a new sharing
  feature.
- The initial Specifics adjustment was refined after review: increase the
  Ingredient-first name to `1.10em` and reduce Specifics to `0.80em`.
