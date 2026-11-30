# Preparation: Account-Managed Settings Picklist

**Status:** Implemented and locally verified; not deployed. One demonstration.

## Outcome

Preparation remains text on recipe ingredient rows and becomes an
account-managed Recipe picklist in Settings. Existing saved values and the
built-in suggestions are imported into the catalog without rewriting recipe
rows.

## State and behavior

- Add Preparation to the existing Recipe picklist manager and its
  revision-checked server/database workflow. The recipe editor's Preparation
  suggestions come from this account's managed values.
- A new Preparation entered in the recipe editor is added to the catalog
  immediately. Selecting it for the ingredient remains a draft until recipe
  Save. Canceling or failing the recipe Save does not remove the confirmed
  catalog value.
- Settings rename and merge update matching Preparation text in recipes owned
  by the same account. Deleting a referenced value requires an explicit
  replacement or an explicit clear; deleting an unused value is direct.
- Preserve the original `recipe_ingredients.preparation` values during
  migration. Catalog rows use normalized, case-insensitive uniqueness while
  retaining a display label; duplicate legacy labels must not create duplicate
  catalog entries.
- Keep Preparation separate from Specifics and Size. Do not add a foreign key
  or replace recipe-row text with a picklist ID.
- Use the existing account ownership, RLS, revision conflict, and
  `recipe_picklist_history` mechanisms. The migration and all tests are local;
  no hosted database operation.
- On load or write failure, show an actionable error; do not silently fall
  back to recipe-row values or report a successful catalog write.

## Acceptance tests

- Migration tests seed a per-account Preparation revision and import existing
  distinct non-empty values plus built-in suggestions. Recipe-row text remains
  byte-for-byte unchanged, and another account's values are not visible.
- The 28-assertion database test covers account isolation, add/rename/merge/
  delete, replacement and clear behavior, revision conflicts, recipe history,
  and picklist history.
- Recipe editor tests cover selecting a managed value, immediately adding an
  unmatched value to the catalog, and keeping assignment staged until Save.
  Canceling the recipe preserves the catalog addition. Browser coverage checks
  Settings' explicit clear choice for a referenced value and editor suggestions
  on desktop and mobile; the existing ordered-picklist workflow covers its
  keyboard reorder, rename, and delete behavior. Specifics remains a separate
  free-text field.

Verification: the focused Chromium workflow, two focused Vitest files,
`npm run typecheck`, the local database test, and targeted Biome and Markdown
checks passed. The repository-wide Markdown check still reports unrelated
existing errors.

## Existing pattern and references

- Parent: [Effort 1](../update-efforts/effort-1-catalog-and-display.md)
- [First-draft spec: Preparation and Settings](../../first-draft-spec.md)
- [Comprehensive reference: ingredient rows](../../comprehensive-reference/02-ingredients-and-presentation.md#31-ingredient-row-structure)
- [Comprehensive reference: Settings picklists](../../comprehensive-reference/05-settings-and-taxonomies.md#81-centralized-picklist-management)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: Settings and ingredient editor](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Settings picklist manager](../../../../src/app/settings/recipe-picklist-manager.tsx)
- [Recipe picklist actions](../../../../src/app/actions/recipe-picklists.ts)
- [Recipe and picklist data loading](../../../../src/lib/recipes/data.ts)
- [Picklist database function](../../../../supabase/migrations/20261027010000_manage_recipe_picklist_values.sql)
- [Picklist action tests](../../../../tests/unit/recipe-picklists.test.tsx)
- [Recipe picklist browser tests](../../../../tests/e2e/recipe-picklists.spec.ts)
