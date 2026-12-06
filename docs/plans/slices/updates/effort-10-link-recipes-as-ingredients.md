# Effort 10: Link Recipes as Ingredients

**Status:** Implemented locally; focused acceptance checks pass. The migration
has been applied to the local database only.
**Tracker entry:** `248273eb-7194-47ee-b58a-24d07fbee89b` — Feature,
not archived. Its current text is: “Allow linking recipes as ingredients
(special case, does add to ingredient list, is a direct link instead)”.
**Effort estimate:** Difficulty 4, L, High churn, as recorded in the
[Admin Updates effort assessment](../../admin-updates-effort-assessment.md).

## Outcome

Allow a recipe row to refer directly to another recipe, without creating a
canonical ingredient-catalog entry for the linked recipe's title. The row
remains part of the ingredient list and retains its own quantity and other
row-level details. In the private reader, the linked name opens the target
recipe. Public recipe views show the name as static text and do not expose or
follow the private relationship.

This is one feature, not several separate projects: while editing a recipe,
choose another recipe as an ingredient, save, reopen the source recipe to
confirm the link was saved, then click the linked name in the private recipe
view to open the other recipe. The schema, search, history, privacy, and
recovery work below supports that same user journey, so no separate briefs are
proposed for those implementation areas.

## Evidence and current behavior

- The assessment identifies the ingredient picker in
  [`ingredient-rows-editor.tsx`](../../../../src/app/recipes/ingredient-rows-editor.tsx)
  and existing recipe links in
  [`recipe-relationships-editor.tsx`](../../../../src/app/recipes/recipe-relationships-editor.tsx)
  as the closest implementations. It also records that the user confirmed a
  direct link, not a catalog ingredient.
- Ingredient rows currently have a canonical `ingredient_id`. The save
  function creates a catalog ingredient for a newly typed name; the editor
  payload's nullable `ingredient_id` is not a persisted recipe-link identity.
  See [`ingredient-rules.ts`](../../../../src/lib/recipes/ingredient-rules.ts),
  [`data.ts`](../../../../src/lib/recipes/data.ts), and the
  [ingredient-row migration](../../../../supabase/migrations/20261007000000_add_recipe_ingredient_rows.sql).
- The existing `#` recipe autocomplete and recipe-link lifecycle are a useful
  interaction and data precedent. Only active recipes in the signed-in
  account are selectable; trashed targets remain text, become links again on
  restore, and are detached on permanent purge. See the
  [recipe-link reference](../../comprehensive-reference/03-instructions-and-links.md#52-recipe-to-recipe-links-pairs-with)
  and [decision log](../../decision-log.md).
- The closest screen is the recipe edit form's Ingredients section. At the
  available 819px viewport, it rendered as the existing one-column ingredient
  row editor; its current Ingredient picker offers catalog values and new
  text. The proposed change belongs in that existing row interaction, not a
  new screen. The existing interaction remains a good layout precedent, but
  it does not yet distinguish recipe identities from catalog ingredients.
- The canonical product reference describes ingredient rows as catalog-backed,
  and the decision log says a recipe row cannot exist without an ingredient.
  This feature intentionally changes that contract. No matching feature is
  currently listed in the delivery roadmap.

## Approved scope

1. In the existing Ingredient cell, typing `##` opens the recipe suggestions;
   one `#` does not. Selecting an active recipe explicitly makes the row a
   direct recipe link and shows a normalized `##slug` token while editing.
   Ordinary ingredient suggestions and typed ingredient text keep their
   current behavior; recipe titles are not mixed into the ingredient catalog
   or added to it just because one was typed.
2. A linked recipe row starts with the Count measurement category and amount
   `1` (one recipe/batch). It has no Preparation field or value. Specifics
   remains available for a recipe variation, and Alternative / note remains
   available for an authored adjustment. The user may change the amount and
   measurement category. Main, Divide, and persistent row order keep their
   existing behavior. Saving the recipe commits the staged link; canceling or
   leaving without saving discards it. A failed or conflicting save retains
   the draft and reports the existing save error.
3. Use a same-account recipe relationship with a saved display-name snapshot.
   A linked recipe is a separate identity from a canonical ingredient. A row
   cannot be both. Prevent self-links; allow cycles because this is navigation,
   not recursive recipe expansion. Preserve row uniqueness by link identity
   and detail within each ingredient set.
4. In private recipe detail, an active linked recipe name is a navigable link.
   A trashed target remains readable but is not navigable; restoring it
   reactivates the link. Permanent target purge detaches the relationship and
   preserves its last display name, following existing recipe-link behavior.
   The target recipe also shows a separate **Used in** subsection listing
   recipes that contain it as an ingredient. List source recipes
   alphabetically; active sources link to their private detail, while trashed
   sources remain visible as text. Omit the subsection when there are no
   sources. Keep it private and do not expose it on public recipe pages.
   Removing the source row or purging its recipe removes it from Used in.
   Selecting a recipe as an ingredient does not create or change a Pairs With
   entry: ingredient composition and serving suggestions are different
   relationships.
5. A public recipe may display the saved linked name as ordinary ingredient
   text, but its public payload must not include the linked recipe ID or turn
   it into a link. Saving a public recipe copy must not transfer the source
   account's private recipe relationship.
6. Preserve the row through recipe history, duplicate/copy behavior, and
   portable database export/import. Full recovery bundles remap linked recipe
   IDs when both recipes are included; links to excluded targets remain as
   display text. A single-recipe transfer carries the display name but does
   not silently link to another account's recipe.
7. Main-ingredient search uses the linked recipe's display name when the row
   is marked Main. A recipe link does not inherit ingredient Settings density,
   measure equivalents, or nutrition. Manual row-level nutrition remains
   available; an otherwise unmeasurable linked row must not be treated as
   zero in calculated totals.

## Exclusions

- Expanding or copying the target recipe's ingredient rows, instructions, or
  measurements into the source recipe.
- Recursive ingredient expansion, automatic scaling across recipes, or
  automatic nutrition roll-up from the target recipe.
- Bulk linking, cross-account links, or public navigation to a linked recipe.
- Automatically adding an ingredient link to Pairs With. That section remains
  for recipes a person chooses to serve together, not recipe components.
- Changing how ordinary catalog ingredients, unmatched ingredient text, or
  unrelated Pairs With and References entries work.

## Data, security, and migration boundaries

- The row needs a durable distinction between canonical ingredient identity,
  linked recipe identity, and a preserved text-only name after target purge.
  The migration and save RPC must enforce valid identity combinations and
  per-set uniqueness without changing existing rows.
- Enforce account ownership in the database with an account-scoped recipe
  relationship, not only in the picker. Keep row access under existing RLS,
  use owner-derived recipe saves and optimistic version checks, and test that
  another account cannot link or read the target.
- Include the linked identity and display snapshot in recipe history, private
  loading, public projection (name only), search/index paths, duplicate/copy
  paths, and recovery formats. Do not expose private recipe IDs or metadata in
  guest responses.
- Load Used in from same-account recipe ingredient links and source recipe
  states. Keep it in the private detail projection only; it is not part of the
  public allow-listed recipe data.
- Migrations are local-first. Do not push or repair a hosted migration as part
  of this effort.

## Interaction and accessibility contract

- Reuse the Ingredient cell editor and compact suggestion menu. The explicit
  `##` command opens only recipe suggestions; selecting one shows a normalized
  `##slug` while editing and the readable name while reading. Keep the row
  layout and visual hierarchy.
- The change is staged in the recipe draft until **Save recipe**. Escape
  closes/cancels an unselected suggestion without creating a link. Save
  persists; Cancel discards; reload shows only saved state. Validation or
  save failure must not silently convert a recipe link into a catalog
  ingredient.
- Preserve keyboard selection, visible focus, labels, and focus progression
  from the existing ingredient editor. Keep the same mobile row pane and its
  touch targets; no page-level horizontal scrolling.
- Render Used in as a separate read-only subsection in private recipe detail,
  following the existing incoming Pairs With link pattern without combining
  the two relationship types.
- Desktop and mobile verification must include the complete select, save,
  reopen, read, and navigate journey. Check the actual responsive boundaries
  used by the row editor rather than assuming a generic breakpoint.

## Acceptance checks and automated coverage

| Observable result | Focused automated coverage |
| --- | --- |
| A single `#` does not offer recipes; `##` opens recipe suggestions. Explicit keyboard selection creates a recipe-linked row; plain unmatched text still creates the existing canonical ingredient. | Extend ingredient-row editor E2E coverage and row serialization unit tests. Verify the linked target is not inserted into `ingredients`. |
| A new linked row starts as Count 1 with no Preparation; Specifics and Alternative / note remain editable and persist. | Extend ingredient-row E2E and serialization tests for defaults, edits, and save/reload. |
| A linked row survives save/reload with its ID, display name, amount, and other row fields; duplicate identities follow the per-set uniqueness rule. | Recipe save/API tests and ingredient-rules unit tests. |
| Private detail links to an active target; trash makes it static, restore reactivates it, and purge keeps the final text without a dangling ID. | Extend source-link/lifecycle browser tests and migration/API tests. |
| A linked target's private detail has an alphabetized Used in subsection: active sources navigate, trashed sources remain static, and the subsection is absent when empty. Public views expose no Used in relationships. | Extend recipe-link lifecycle E2E coverage and public recipe projection tests. |
| Private detail stacks Notes, Used in, Pairs With, and References in that order. At 761px and wider, Nutrition sits in a left column up to 340px wide and the supporting stack sits to its right; without Nutrition, the stack uses the full width. On mobile, Notes, Used in, and Pairs With precede Nutrition, then References comes last in both visible and screen-reader order; without Nutrition, References remains last in the stack. | E2E coverage renders all four sections and Nutrition, asserts visible and accessible heading order, confirms one exposed References heading, checks desktop/mobile geometry at the breakpoint, and verifies full width without Nutrition. |
| Cross-account and self-links are rejected at the save/database boundary. | API/RLS integration tests that prove account isolation and self-link validation. |
| Public detail and public copies expose only readable row text, never the linked ID or navigable URL. | Public projection and public-recipes E2E tests. |
| Main search indexes the linked name. Missing linked-recipe nutrition is not counted as zero; explicit row overrides still work. | Search/RPC tests and focused nutrition unit tests. |
| Database recovery preserves included links and remaps IDs; single-recipe transfer does not create cross-account links. | Export/import planning and portable-data tests. |
| Adding a recipe ingredient does not create a Pairs With entry. Keyboard, focus, accessible name, touch target, and mobile layout remain usable. | Extend source-link and ingredient-row E2E coverage at mobile and desktop widths. |

Write the failing focused tests before production code. Follow the
[roadmap standing rules](../../delivery-roadmap.md#standing-rules-for-every-slice)
and completion rule when implementing; update the roadmap, comprehensive
reference, data model, decision log, and version metadata to match verified
behavior. The project is currently at app version 1.29.0; this Feature is
expected to require the next minor version, subject to the repository's
release practice at implementation time.

## Assumptions for review

- `##` explicitly selects a recipe; a single `#` never opens recipe
  suggestions, and typing an identical recipe title without selecting it
  remains ordinary ingredient text.
- A new linked row starts at Count 1, interpreted as one recipe/batch, but its
  quantity and measurement category remain editable.
- Recipe links as ingredients never change Pairs With. Pairs With continues to
  mean “serve these recipes together.”
- The target name is a snapshot, matching the existing recipe relationship
  behavior. Renaming a target does not rewrite saved source rows.
- A linked row's amount and hand-authored detail remain independent; the link
  is navigational only. No target recipe data is copied or calculated into
  the source.
- Public views show the row's saved display name as text, consistent with the
  existing public-link restrictions on in-app recipe links.
- Used in follows the existing incoming Pairs With lifecycle: show source
  recipes alphabetically, link active sources, keep trashed sources as text,
  and omit the private subsection when empty.
- This remains one feature with one user-visible workflow; its supporting
  database, search, history, privacy, and recovery work does not need separate
  briefs.

## Approved behavior

- The user approved `##` as the explicit recipe-picker trigger; a single `#`
  never opens recipe suggestions, and typing an identical recipe title without
  selecting it remains ordinary ingredient text.
- The user chose Count 1 as the starting amount for a new linked row. It means
  one recipe/batch; its amount and measurement category remain editable.
- Linked recipe rows have no Preparation. Specifics and Alternative / note
  remain available for recipe variation and authored adjustments.
- Recipe links as ingredients do not change Pairs With. Pairs With continues
  to mean “serve these recipes together,” rather than “one recipe is part of
  another.”
- The target recipe has a separate private Used in subsection. It lists source
  recipes alphabetically, links active sources, displays trashed sources as
  text, and is omitted when empty; public views do not expose it.
- Private recipe detail stacks Notes, Used in, Pairs With, then References in
  one supporting column. On desktop, Nutrition sits to the left when present;
  without Nutrition, the supporting stack uses the full width. On mobile,
  Notes, Used in, and Pairs With precede Nutrition, then References comes last
  in visible and screen-reader order. Without Nutrition, References remains
  last in the supporting stack. The edit form's section order is unchanged.
- The no-expansion and no-automatic-nutrition-roll-up boundaries, private
  navigation, public static text, lifecycle, and recovery behavior from the
  proposed scope are approved.

No material product decisions remained unresolved before implementation.

## Implementation and verification

- The recipe-link identity, save/history/search behavior, private Used in
  lookup, and purge handling are implemented in the local migration
  `20270119000000_link_recipes_as_ingredients.sql`. It has been applied to the
  local Supabase database; no hosted migration was run.
- The `##` picker, Count 1/no Preparation defaults, staged row editing, private
  reader link, and Used in section are implemented. Private detail stacks Notes,
  Used in, Pairs With, then References in one supporting column. On desktop,
  Nutrition sits to the left when present; without Nutrition, the supporting
  stack uses the full width. On mobile, Notes, Used in, and Pairs With precede
  Nutrition, then References comes last in visible and screen-reader order.
  Public projections expose only the saved name. Duplicate and portable
  import/export paths preserve links only when the target is included or
  explicitly retained in the same account.
- Focused unit coverage passes: 111 tests across six files. TypeScript
  typecheck passes.
- The original tagged browser coverage passed on Chromium and Fold 6, covering
  save/reload, navigation, Used in, owner boundaries, `#` versus `##`, row
  details, and desktop/mobile layouts. Axe reported no violations on the
  ingredient surface, and the mobile reader had no page-level horizontal
  overflow. Screenshots at 1024px and 390px confirmed that the linked name is
  visibly green and underlined.
- The focused responsive layout E2E passes on Chromium at 1024px, 761px, 760px,
  and 390px. It verifies the desktop columns, mobile Notes/Used in/Pairs
  With/Nutrition/References heading order, References-last geometry, and the
  full-width supporting stack without Nutrition. Fold 6 was not rerun for the
  References-last follow-up; an earlier combined run passed the layout checks
  but later failed at an existing ingredient-row locator after target trash,
  while one isolated Fold 6 run passed fully.
- The previous desktop screenshot review confirms the Nutrition-left /
  supporting-right layout. The latest mobile sequence is verified by visible
  heading and geometry assertions; the mobile widths have no page-level
  horizontal overflow. At 761px, the page-wide overflow is from the existing
  recipe-title/action header above the changed sections; the new columns remain
  within the viewport.
- `npm run typecheck` passes. Targeted Biome exits successfully with three
  specificity warnings in unrelated existing selector groups.
- The local database suite passes: 358 tests across 24 files. Biome passes on
  the changed CSS and browser test, with one pre-existing specificity warning.
  The isolated production build and TypeScript check pass.
- The full Markdown lint command still reports existing issues in unrelated
  instruction/prompt files and earlier workstream trace entries; it reports
  no errors in the changed product-reference files. The browser test server
  and migration remain local.
