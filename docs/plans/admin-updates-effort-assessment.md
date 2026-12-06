# Admin Updates Effort Assessment

**Prepared:** November 27, 2026  
**Status:** Historical estimate snapshot; Sort/filter by tags and its Details
follow-ups are implemented in app version 1.27.6, and Load only a screen's
worth in tile mode is implemented locally in app version 1.29.0.

## Scope and estimate scale

This assessment covers 32 non-completed entries from the Admin Updates tracker
after excluding the two deferred History/Help features and one entry the user
reported as complete in version 1.22.0. The API snapshot still showed the
JSON-submission entry as incomplete, so that status has been superseded by the
user's clarification.

Effort is focused engineering time for implementation and focused tests, not
calendar time: **S** is less than 1 day, **M** is 1–3 days, **L** is 3–7 days,
and **XL** is more than 7 days. Difficulty is **1** (localized) through **4**
(cross-cutting or technically risky). Churn is estimated as **low**, **medium**,
or **high**, based on the number of application layers and behaviors affected.
Estimates assume the narrow scope in each entry; unresolved product decisions
are listed after the tables.

The endpoint and response contract are documented in
[Admin Updates API](../api/admin-updates.md). The UI treats entries with a null
`completed_version` as incomplete.

## Fix

| Entry | Difficulty | Effort | Churn | Current behavior and estimate basis |
|---|---:|---:|---|---|
| Put an exact ingredient suggestion first | 1 | S | Low | Suggestions filter matches but do not prioritize exact ones in [suggestion-cell-editor.tsx](../../src/app/recipes/suggestion-cell-editor.tsx); likely a local ranking change and focused test. |
| Recipe title field grows ahead of text | 1 | S | Low | The input sizes from title length in [recipe-form.tsx](../../src/app/recipes/recipe-form.tsx), with width rules in [recipe-form.css](../../src/app/styles/recipe-form.css); likely a sizing correction. |
| Remove white side borders from the recipe edit image | 1 | S | Low | Likely local media styling in [recipe-media.css](../../src/app/styles/recipe-media.css); no focused assertion was found. |
| Make the Book background white but keep the menu slightly gray | 1 | S | Low | Page and navigation colors are separate theme values in [foundation.css](../../src/app/styles/foundation.css); likely a small CSS adjustment. |
| Average measures accepts fractions/math | 2 | S–M | Low–Medium | Arithmetic parsing exists, but fraction literals are rejected. See [ingredient-catalog-manager.tsx](../../src/app/settings/ingredient-catalog-manager.tsx) and [numeric-expression.ts](../../src/lib/numeric-expression.ts). Estimate assumes fractions convert to numeric values rather than being preserved as text. |
| Fix desktop column spacing and columns doubling instead of scrolling | 2 | S–M | Medium | The table already has column sizing and scroll coverage in [recipe-query.css](../../src/app/styles/recipe-query.css) and [recipe-search.spec.ts](../../tests/e2e/recipe-search.spec.ts). A viewport-specific reproduction will determine the exact adjustment. |
| Preparation missing from picklist settings | 2 | M | Medium | Preparation is loaded separately from managed picklist categories in [data.ts](../../src/lib/recipes/data.ts) and [recipe-picklists.ts](../../src/app/actions/recipe-picklists.ts). Assumes adding it to the existing settings UI; a new persisted category could raise this to L. |
| Add new picklist items alphabetically | 2 | M | Medium | New values currently append by sort order in [recipe-picklists.ts](../../src/app/actions/recipe-picklists.ts) and its [database function](../../supabase/migrations/20261027010000_manage_recipe_picklist_values.sql). Assumes new values are inserted alphabetically while existing manual order is preserved. |
| Enter in a later ingredient section jumps to the first | 2 | M | Medium | Enter behavior resolves rows/placeholders in [ingredient-rows-editor.tsx](../../src/app/recipes/ingredient-rows-editor.tsx). Needs a focused regression test for a non-first section. |
| Recipe preference still renders Things as units | 2 | M | Medium | The reader measurement conversion path is in [recipe-reader-rules.ts](../../src/lib/recipes/recipe-reader-rules.ts). The “butter sticks” example should be reproduced to identify the incorrect display path. |
| Ctrl+C for cover images during recipe/publication creation | 2 | M | Medium | Clipboard handling exists in [media-manager.tsx](../../src/app/media/media-manager.tsx), while publication creation uses a file input in [publication-create-form.tsx](../../src/app/publications/publication-create-form.tsx). Assumes copying an image and pasting it into either form. |
| Photo insertion turns `+p` into `+p+photo-##` and moves the cursor | 2 | M | Medium | Photo triggers and caret restoration are in [instruction-steps-editor.tsx](../../src/app/recipes/instruction-steps-editor.tsx); related insertion coverage exists in [reported-fixes.spec.ts](../../tests/e2e/reported-fixes.spec.ts). |
| Makes accepts decimals | 3 | M | Medium | Makes is currently parsed as an integer in [recipe-rules.ts](../../src/lib/recipes/recipe-rules.ts), and [unit tests](../../tests/unit/recipe-rules.test.tsx) expect `1.5` to fail. The estimate assumes decimal values are stored, not fraction text preserved. |
| Add `-padding`, `-top`, and `-bottom` image tags | 3 | M | Medium | Photo token parsing and insertion are in [instruction-steps-editor.tsx](../../src/app/recipes/instruction-steps-editor.tsx). This spans instruction editing and rendering, with tag syntax needing tests. |
| Sort/filter by tags | 3 | M | Medium | The request was clarified to cover every visible Details column in Find and publication recipe lists, not Tags alone. Implemented in app version 1.27.7; Tag facets list individual values and match recipe membership, compact headers use the approved context-menu, long-press, and keyboard filter behavior, and desktop headers stay sticky with viewport-only auto-fit. Follow-ups preserve the Name divider after fit-all, measure direct table cells rather than duplicate mobile metadata, standardize non-Name text-column caps at 320px, add publication-only Clear columns recovery, reserve room for the publication Name edit action without changing Find's 40px minimum, and keep the open chooser above fixed navigation when viewport clamping makes them overlap. See the [Effort 7 implementation brief](slices/updates/effort-7-sort-filter-by-tags.md). |

## Change

| Entry | Difficulty | Effort | Churn | Current behavior and estimate basis |
|---|---:|---:|---|---|
| Lowercase/small-caps for amount type | 1 | S | Low | Labels are in [measurement-editor.tsx](../../src/app/recipes/measurement-editor.tsx); likely a presentation-only adjustment. |
| Shrink specifics text slightly | 1 | S | Low | Reader styling is isolated in [recipe-reader.css](../../src/app/styles/recipe-reader.css). |
| Reorder publication actions to share, edit, new | 1 | S | Low | Actions are ordered in the [publication detail page](../../src/app/publications/[id]/page.tsx), with responsive rules in [publication-detail.css](../../src/app/styles/publication-detail.css). |
| Try Ctrl+Alt+Shift+S for save | 2 | S | Medium | Save is rendered in [recipe-form.tsx](../../src/app/recipes/recipe-form.tsx); needs a scoped shortcut and tests for focus/platform behavior. |
| Show tags in the desktop list | 2 | S–M | Medium | The simpler list and details table render differently in [publication recipe explorer](../../src/app/publications/[id]/recipe-explorer.tsx). Estimate assumes the simple list view; existing tag data can be reused. |
| Add a passive/prepared state (“it’s here when you need it”) | 2 | M | Medium | State selection/display already exist in [recipe-form.tsx](../../src/app/recipes/recipe-form.tsx) and the [recipe detail page](../../src/app/recipes/[id]/page.tsx). A distinct persisted state separate from active “Want to Try” needs coverage across existing state displays and filters. |
| Show “by `<author>`” when available in shared recipes | 2 | M | Medium | Public recipe pages already show author information ([public-recipes.spec.ts](../../tests/e2e/public-recipes.spec.ts)); private saved copies currently use protected-source metadata in the [recipe detail page](../../src/app/recipes/[id]/page.tsx). If this means saved copies, author data may need to be propagated and stored; if public pages, the behavior may already exist. |
| Add Author to Site and Magazine publications | 2 | M | Medium | The form currently limits Author and validation clears it for those types in [publication-edit-action.tsx](../../src/app/publications/publication-edit-action.tsx) and [validation.ts](../../src/lib/publications/validation.ts). Estimate covers form, validation, and persistence tests; whether creation is included affects scope. |

## Feature

| Entry | Difficulty | Effort | Churn | Current behavior and estimate basis |
|---|---:|---:|---|---|
| Make “Will not try” red in tables | 1 | S | Low | State text is rendered in [Find Recipes](../../src/app/recipes/find/page.tsx); likely a local style and assertion. |
| Edit a recipe directly from a publication page | 1 | S | Low | In the Details view, recipe names currently open the reader in [publication recipe explorer](../../src/app/publications/[id]/recipe-explorer.tsx); the recipe edit route already exists. Assumes a row-level Edit action in Details view. Extending it to list and grid views would likely be S–M. |
| Add a “Will not try” filter for tile/list | 2 | S–M | Low–Medium | State filtering already exists in [recipe-filter-builder.tsx](../../src/app/recipes/find/recipe-filter-builder.tsx); estimate assumes a dedicated toggle or clearer filter rather than new query capability. |
| Right-align Want to Try enthusiasm on desktop tiles | 2 | S–M | Low–Medium | Enthusiasm data is available in [Find Recipes](../../src/app/recipes/find/page.tsx); tile layout is separate in [recipe-explorer.css](../../src/app/styles/recipe-explorer.css). |
| Fade and cross out “Will not try” recipe images | 2 | S–M | Medium | Grid image styling is in [recipe-explorer.css](../../src/app/styles/recipe-explorer.css). Estimate assumes tile images only; extending it to other views increases churn. |
| Load only a screen’s worth in tile mode | 3 | M | Medium | Implemented locally in app version 1.29.0; see the [Effort 9 brief](slices/updates/effort-9-screen-worth-in-tile-mode.md). |
| Color the enthusiasm (“potential feels”) | 2 | M | Medium | The measurement editor has a Feel category in [measurement-editor.tsx](../../src/app/recipes/measurement-editor.tsx), and reader behavior has focused coverage in [recipe-reader-rules.test.tsx](../../tests/unit/recipe-reader-rules.test.tsx). The user clarified this means enthusiasm color, with red not necessarily negative; estimate assumes a bounded presentation treatment. |
| Link recipes directly as ingredients | 4 | L | High | Ingredient autocomplete currently offers catalog ingredients in [ingredient-rows-editor.tsx](../../src/app/recipes/ingredient-rows-editor.tsx); recipe relationships are separate in [recipe-relationships-editor.tsx](../../src/app/recipes/recipe-relationships-editor.tsx). The user confirmed a direct recipe link, requiring new ingredient identity/save/display behavior across multiple layers. |
| Mass-edit picklists and booleans across recipes | 4 | L–XL | High | There is no bulk-edit flow in current Find results or recipe mutations ([Find Recipes](../../src/app/recipes/find/page.tsx), [recipe actions](../../src/app/recipes/actions.ts)). The user specified all picklists and boolean controls; selection across result pages and batch failure behavior could push this above a week. |

## Decisions to resolve before implementation

- Confirm whether “desktop list” means the simple list or the Details table.
- Resolved: Find Grid uses a viewport estimate with a 10-recipe floor and
  appends bounded batches near the end while scrolling; resize alone does not
  request recipes and the remaining collection is not prefetched while idle;
  see the [Effort 9 brief](slices/updates/effort-9-screen-worth-in-tile-mode.md).
- Confirm whether “by `<author>`” applies to public shared pages or saved copies.
- Clarify the expected keyboard focus/platform behavior for Ctrl+Alt+Shift+S.
- Confirm whether Average measures should accept fraction notation as input
  only, or also preserve/display fractions.
- For bulk editing, define whether recipe selection spans result pages and how
  mixed/partial failures should behave.

The two History/Help entries remain intentionally deferred. The JSON bulk
submission entry is reported complete in 1.22.0 and is not included in the
effort tables.
