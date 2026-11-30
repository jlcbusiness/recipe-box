# DLC 52: Admin Update Feature Follow-up

## Status

Implemented in app version `1.23.0`. The focused regression passed on Chromium
and Fold 6, typecheck and production build passed, and desktop/mobile
screenshots were inspected. Biome reported three existing specificity
warnings; repository Markdown lint reported pre-existing diagnostics, with
none in this new brief.

## Source and references

- Admin Updates entries:
  - `de121b83-d27a-4be3-893e-de5545589684`: “Maybe make "Will not try" red text in tables?”
  - `ef66412b-1f88-4b22-b478-aecb30d6c19e`: “add direct edit clicka to details view in publications”
- [Admin Updates effort assessment](../../../admin-updates-effort-assessment.md)
- [Visual design guide](../../../visual-design.md), Find Recipes
- Current implementation:
  [Find Recipes](../../../../../src/app/recipes/find/page.tsx),
  [publication recipe explorer](../../../../../src/app/publications/%5Bid%5D/recipe-explorer.tsx),
  and [recipe explorer styles](../../../../../src/app/styles/recipe-explorer.css).
- Existing tests:
  [recipe search](../../../../../tests/e2e/recipe-search.spec.ts) and
  [publications](../../../../../tests/e2e/publications.spec.ts).

## Outcome

Complete the two active, non-archived Difficulty 1 Feature entries with
localized changes to the Details tables. Do not change recipe state data or
replace the existing recipe-reader navigation.

## Scope

- In Find and publication Details tables, render the **Will not try** state in
  the tomato-red accent and vertically center populated cell contents. Keep all
  other state labels unchanged. List and Grid state metadata remain unchanged.
- In a publication's Details view, keep the recipe title link opening its
  reader page and add a separate pencil-icon Edit link beside it. The icon-only
  link opens `/recipes/{recipe_id}/edit`, has the accessible name `Edit {recipe
  name}` and a matching title, and remains available in the responsive Details
  layout.
- Keep the edit action in the Name cell; do not add a configurable table
  column or change List and Grid views.

## Exclusions and boundaries

- No new state, filter, sort, database field, or recipe mutation behavior.
- No image treatment for **Will not try** recipes and no change to tile/list
  presentation.
- No changes to the existing publication, recipe-reader, or recipe-editor
  actions beyond adding this row-level Edit link.

## Existing patterns to preserve

- Details tables already render State as a text value and keep the recipe name
  linked to the reader.
- The recipe editor already has a direct `/recipes/{recipe_id}/edit` route.
- Reuse the existing tomato accent and explorer-table styling. Keep recipe
  names, state text, visible focus, and table overflow behavior intact.

## Interaction, state, and accessibility

The new Edit link is a normal in-app navigation link and does not replace the
recipe title link. Render the standard Pencil icon with an accessible name and
title that include the recipe name. Keep the title and action as separate
links, retain keyboard focus visibility, and ensure the 44px Edit target
remains reachable at mobile widths without horizontal page overflow.

The red state label is presentation-only. Preserve the underlying
**Will not try** text and recipe state, and do not apply the red treatment to
other states or to List/Grid metadata.

## Test-first acceptance

- **Find table state:** Add a **Will not try** recipe, open Find Details, and
  verify the State value is tomato red. Confirm other states retain their
  existing color and test at desktop and mobile widths.
- **Publication table state:** Verify the same presentation in a publication's
  Details table, including its responsive layout. Verify populated State and
  Visibility cells are vertically centered.
- **Direct editing:** In a publication Details row, verify the recipe title
  still links to the reader and the separate Edit link navigates directly to
  the matching recipe editor. Confirm the action is absent in List and Grid.
- Verify the changed views remain usable without horizontal page overflow.
- Run the focused E2E tests, typecheck, and targeted lint checks.
