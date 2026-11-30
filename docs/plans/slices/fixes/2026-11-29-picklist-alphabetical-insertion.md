# Recipe Picklists: Insert New Values Alphabetically

**Status:** Implemented and locally verified; not deployed. One demonstration.

## Outcome

When a value is added to a managed Recipe picklist, insert it alphabetically
without changing the relative order of any existing values.

## Behavior and boundaries

- Apply to managed Recipe picklist categories, including values added from
  Settings or an editor. The existing ingredient catalog and Tags remain under
  their separate alphabetical workflows.
- Compare labels case-insensitively. Insert before the first existing label
  that sorts after the new value; append when none does. This gives a
  deterministic insertion point even when the existing list has been manually
  reordered.
- Do not alphabetize or otherwise reorder existing values. Existing drag and
  keyboard reordering, display labels, duplicate checks, revision checks, and
  history remain intact.
- A concurrent add or stale revision retains the existing visible conflict
  behavior; no success-shaped fallback.
- No schema change. Renumber `sort_order` transactionally as needed so the
  persisted list is contiguous and keeps the existing relative order.

## Acceptance tests

- Database tests add values before, between, and after existing labels, with
  mixed casing. They also create a manually reordered list with gaps, then
  verify the new item is inserted before the first greater label, old relative
  order is unchanged, and persisted positions are contiguous.
- The database test verifies case-insensitive duplicate rejection, revision
  conflicts, and exactly one history entry per successful add. The browser test
  verifies Settings and editor additions use the insertion rule for Preparation.
- Preparation's migration-defined initial order remains intact; subsequent
  additions follow the same insertion rule.

Verification: the 17-assertion local database test and all four tests in the
focused Chromium picklist browser file passed. `npm run typecheck` and targeted
Biome and Markdown checks passed.

## Existing pattern and references

- Parent: [Effort 1](../update-efforts/effort-1-catalog-and-display.md)
- [Comprehensive reference: Settings picklists](../../comprehensive-reference/05-settings-and-taxonomies.md#81-centralized-picklist-management)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Decision log](../../decision-log.md)
- [Recipe picklist action](../../../../src/app/actions/recipe-picklists.ts)
- [Picklist database function](../../../../supabase/migrations/20261027010000_manage_recipe_picklist_values.sql)
- [Alphabetical insertion migration](../../../../supabase/migrations/20270108000000_insert_recipe_picklist_values_alphabetically.sql)
- [Ordering database tests](../../../../supabase/tests/recipe_picklist_ordering.test.sql)
- [Picklist action tests](../../../../tests/unit/recipe-picklists.test.tsx)
- [Settings picklist browser tests](../../../../tests/e2e/recipe-picklists.spec.ts)
