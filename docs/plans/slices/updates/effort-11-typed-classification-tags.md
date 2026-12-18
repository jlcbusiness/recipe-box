# Effort 11: Classification Tags

Status: Phases 11A–11E, the active-local schema cutover and recovery rehearsal,
approved post-cutover polish, and the staged Any/All tag Result mode are
implemented and locally verified in app version 1.31.5. The focused checks
pass. The full accessibility run remains incomplete, and production migration
compatibility remains unverified; no hosted or linked database has been
changed.

## Post-cutover polish review (approved; locally verified)

This user-directed follow-up is not an Admin Updates entry. The current fetch
returned nine non-completed entries and none matched Effort 11; no tracker
changes were made.

### Initial evidence and approved scope

- Initial reproduction on the signed-in local Find page showed `bread`
  returning seven recipes and `at` returning none, while the Tags Query filter
  for **At** found the recipe. The first fallback migration patched the
  pre-advanced-rules function and facets, but the active public `search_recipes`
  function is a separate copy. The follow-up migration patches that active
  function with the same tag-name-only fallback when English parsing produces
  no query.
- `TagChips` already renders private Simple List rows, but Find and publication
  Details tables still render the Tags column as comma-separated text. Reuse
  `TagChips` in both tables and load chip data only when the Tags column is
  visible.
- Make tag chips pill-shaped and remove the border from ordinary chips;
  preserve typed-set border patterns and colors.
- A follow-up visual check found Food Type and Meal Type chip borders were
  1px, while Cuisine was 2px. Set all typed-tag chip borders to 2px, preserving
  each set's existing pattern and color.
- Equal-width native dashed borders made Meal Type and Cuisine indistinguishable.
  Cuisine was made solid. The user later requested swapping the other two
  patterns; the current mapping is Food Type dashed, Meal Type dotted, Cuisine
  solid.
- Query's pale yellow is the documented staged-change indicator. In the
  inspected Query screen, changed Field and Value controls are yellow, while
  the unchanged Operator is not; leave this behavior intact.

### Exclusions and acceptance

Do not change tag membership, query staging semantics, public/print tag
exclusion, or hosted database state. The user approved focused search and
Details-table regressions, local additive migrations, and desktop/mobile
rendering and overflow checks. No product decision remains unresolved. The
approved approach is implemented and verified below.

## Outcome and direction

Replace recipe Food Type, Meal Type, and Cuisine metadata with ordinary recipe
tag assignments whose catalog entries may belong to one of the three sets.
Every set can have multiple assigned values; a tag cannot belong to multiple
sets. Remove the separate fields,
columns, and filters; find these values through Tags instead. Existing
values and record assignments must survive migration. When the same name was
used in multiple sets, the agreed precedence intentionally discards the
losing set distinction.

This is a user-directed new idea, not an Admin Updates tracker entry. The
latest fetch returned nine non-completed entries and none matched Effort 11;
no tracker changes were made.

## Evidence and dependencies

- [Recipe metadata](../../comprehensive-reference/01-recipe-card-and-metadata.md#21-metadata-fields-breakdown)
  currently defines Food Type as single-select and the other fields as
  multi-select. This proposal intentionally replaces that contract.
- [Settings and tags](../../comprehensive-reference/05-settings-and-taxonomies.md#81-centralized-picklist-management)
  defines managed ordered picklists, freeform tags, immediate catalog creation,
  staged entity assignments, and catalog lifecycle behavior.
- [Search](../../comprehensive-reference/04-publications-and-search.md#71-recipe-and-publication-search-and-filters)
  and [Effort 7](effort-7-sort-filter-by-tags.md) define staged Tags column
  filters, membership matching, and any-match behavior for selected tags.
- [Data model](../../data-model.md), [design philosophy](../../design-philosophy.md),
  [visual guide](../../visual-design.md), [decision log](../../decision-log.md),
  [Slice 14D](../build/14d-tags-and-assignment.md), and
  [roadmap](../../delivery-roadmap.md) describe the existing contracts.
- [Recipe JSON schema](../../../../schemas/recipe-json-v1.schema.json) currently
  has separate classification fields and string tags; [portable data](../../../../src/lib/recipe-json/portable-data.ts)
  maps those fields independently. ZIP backups use a separate versioned format;
  see [import/export](../../comprehensive-reference/07-import-export-and-history.md).
- [Import planning](../../../../src/lib/imports/planning.ts) currently matches
  picklists and tags separately; [export rules](../../../../src/lib/exports/rules.ts)
  define the current bundle version and allowed fields. Do not rely on older
  illustrative version numbers in the planning documents.
- [Explorer state](../../../../src/lib/explorer-state.ts) stores filter and
  column preferences. Query values include catalog IDs, and
  [multi-value filters](../../../../src/app/recipes/find/recipe-filter-builder.tsx)
  have distinct exact-set and membership operators.
- The current [recipe editor](../../../../src/app/recipes/recipe-form.tsx)
  puts classification controls immediately before the existing [tag editor](../../../../src/app/tags/tag-controls.tsx).
  They are the closest interaction precedents; the separate fields need to
  give way to the new tag workflow rather than be copied unchanged.

## Scope and proposed interaction

- A tag belongs to at most one set, or none. Preserve one tag for a given
  name rather than separate same-name tags for different sets. The three set
  lists remain editable and preserve their current relative ordering. A set
  value stays in its own set during ordinary management.
- Show selected classifications with other recipe tags. In recipe editors,
  provide distinct
  dashed-outline buttons labeled Add Food Type, Add Meal Type, and Add Cuisine
  in the tag section. They open an anchored, searchable, scrollable set list.
  Their faded, transparent appearance uses the corresponding set's shared
  colors, including after a color change. Keep labels and control boundaries
  accessible and distinguish the buttons from disabled controls. Adding
  another selection never replaces an existing selection.
- Keep the three recipe set buttons and generic `add tag` input inside one
  unified `TagMultiSelect` component owning one draft selection and catalog
  state. Reuse it in publication editors in ordinary-tag-only mode: omit the
  set buttons and do not offer typed-set values in generic search. Preserve
  any pre-existing typed assignments visibly and allow users to remove them.
- A recipe or publication can have a given tag only once, regardless of which
  picker or set button is used. Already-selected tags must not produce another
  chip or assignment. Hide selected tags from that record's set-option lists;
  removing a tag from the draft immediately makes it available again. This
  affects only the current record's options, not the shared catalog or other
  records. Preserve the uniqueness invariant in the UI and data layer, and
  when migration or import combines duplicate assignments.
- Use a consistent fill and border per set, with readable contrast and a
  non-color way to identify the set: distinct border patterns (**dotted**,
  **dashed**, and **solid**) for the three sets plus accessible set
  labels/tooltips, while ordinary tags keep solid borders. Each set has an
  editable shared color in Settings with an app-defined default; changing it
  updates all tags in that set. Ordinary tags retain their individual colors.
  Migrated tags use their set color rather than their former ordinary tag
  appearance. Initial defaults are `peach` for Food Type, `seafoam` for Meal
  Type, and `powder_blue` for Cuisine. Account Content Reset restores those
  defaults.
- Place the three sets at the top of the **Tags** section in Settings, each
  collapsed by default, rather than under Picklists. When expanded, give each
  set a border that defines its contents; otherwise treat set tags like tags.
  Update Settings tag items to use rounded corners closer to their recipe pill
  form.
- Preserve the existing editable-list operations, including ordering, rename,
  merge, deletion, and replacement. Offer separate **Remove from set** and
  **Delete tag** actions: removal keeps the tag and all its assignments as
  an ordinary tag; deletion follows the existing in-use replacement rules and
  affects assignments across recipes and publications. Explain the effects
  before either action. Keep existing untyped tag workflows working.
  In ordinary editing (Settings or inline set add), prevent a same-name tag
  from being added to a set if it already exists in another set **or** as an
  ordinary tag, and show a clear message explaining why. Prevent merges
  between tags belonging to different sets, including replacement during
  deletion.
- In Settings, explicitly **Add existing tag** to a set by selecting an
  ordinary tag. This changes that tag's membership rather than creating a
  second tag; it also lets a previously removed value return to a set. Show
  that all its existing recipe and publication assignments will acquire the
  set and offer Cancel and Confirm. Cancel makes no changes. On confirmation,
  preserve its ID and assignments, apply the set color, insert it using the
  existing ordered-list insertion rule, and record the catalog change.
  Tags already in a set are ineligible; moving between sets requires removing
  the tag from its current set first. A failed or stale change reports the
  error and leaves membership unchanged.
- An ordinary tag and a set tag may be merged or used as replacements. The
  surviving tag keeps its existing set or ordinary status. Before confirming,
  explain when that choice changes the set membership seen on other records.
- In the publication editor, offer only the ordinary-tag picker. Typed-set
  tags cannot be newly assigned there; preserve existing typed assignments
  visibly and allow users to remove them.
- Migrated classification tags appear as normal tag chips on private recipe
  detail and desktop simple List views, and remain excluded from public links
  and print/download output. Keep read-only formatting in history rules for
  pre-migration `food_type`/`meal_type`/`cuisine` snapshots while new saves
  record only `tags`.
- Catalog additions confirmed in the editor take effect immediately, while
  recipe assignment additions and removals are a draft until Save. Cancel or
  navigation discards the assignment draft; Save commits assignments atomically.
  Closing a picker or Escape discards an unconfirmed search, not selections.
  Clear affects the search, not committed catalog entries or other assignments.
  Save or catalog failure must expose an error and retain the correct draft.
- Pickers must support visible focus, meaningful labels, selected state,
  keyboard and screen-reader operation, touch, constrained mobile layouts,
  and viewport-bounded overlays. Empty sets and no matches need distinct,
  actionable states. Avoid layout overflow with many or long tag names.

## Search and compatibility

- Remove Food Type, Meal Type, and Cuisine as separate recipe fields, query
  filters, and explorer columns. Include their migrated values in normal Tags
  display and membership filtering.
- Provide both a Query Tag Type rule that finds recipes with any tag of a
  selected type and a type selector in the Tags filter that narrows the
  available individual tag choices. Keep all assigned tags visible in
  matching recipe cells. Preserve staged Apply behavior; tag membership uses
  the Any default and the approved optional All Result mode described below.
- Query Tag Type offers **Has Any**, **Has All**, and **Doesn't Have** across
  **Food Type**, **Meal Type**, **Cuisine**, **Ordinary** (non-typed tags),
  and **None** (no tags assigned). For filtering, a tagged record's types are
  the distinct sets present, plus Ordinary if it has an ordinary tag. An
  untagged record has the sole type None. Has Any matches an intersection;
  Has All requires every selected type; Doesn't Have matches no selected type.
  Thus Has Any None or Food Type matches untagged records and records with
  Food Type tags; Has All None and Food Type matches no records. No selection
  is an incomplete rule, not an implicit match. Expose these semantics in
  recipe Query and Library (publication) search, with accessible labels.
- The Tags column filter offers All, Food Type, Meal Type, Cuisine, and
  ordinary tags as option-list scopes. Selecting a scope only narrows the
  displayed choices; it does not itself filter recipes. Hide **Blank** when
  narrowed to a set (a set cannot contain a blank); keep **Blank** available
  under All. Previously selected tag values stay selected and visible in the
  draft when the scope changes. Matching follows the staged Result mode (Any
  by default; All as specified in the approved follow-up below). Query and
  column filter changes remain staged until Apply; clearing Tags or all column
  filters returns Result to Any, while cancel discards the draft.
- The Any default and All Result mode are documented in the
  [comprehensive reference](../../comprehensive-reference/04-publications-and-search.md)
  and implemented by the shared
  [recipe column filter](../../../../src/app/recipes/find/recipe-column-filter.tsx),
  [search parser](../../../../src/lib/recipes/search.ts), and
  [Result-mode migration](../../../../supabase/migrations/20270129000000_recipe_tag_result_mode.sql),
  layered on the earlier
  [tag-membership migration](../../../../supabase/migrations/20270115000000_recipe_tag_column_membership_filters.sql).
  The
  [E2E coverage](../../../../tests/e2e/recipe-search.spec.ts) exercises both
  modes, prompt choices, clear-mode reset, and responsive controls in Find and
  publication recipe explorers.

### Follow-up review: tag-filter All/Any matching (approved; locally verified)

The user clarified that **All Tags Types** is the scope option and is separate
from the proposed **Result** selector. Scope controls which tag values appear
in the checklist; Result controls how selected values affect matches. This is
for the Tags column filter in Find and publication-scoped recipe explorers.
The
[visual guide](../../visual-design.md) requires staged changes to remain clear,
and filter popovers to remain keyboard-operable and viewport-bounded.

Proposed behavior:

- Rename the scope option to **All Tags Types**, preserving Food Type, Meal
  Type, Cuisine, and Ordinary scopes. Keep it separate from a labeled
  **Result** selector with **Any** and **All** options.
- Place the scope and Result selectors side by side on one row in the existing
  filter pane. Give each an equal half of the pane's usable width; do not
  enlarge the pane or move Result to a separate row.
- **Any** is the default and preserves existing OR behavior: match recipes
  with no tags if **Blank** is selected, or with any selected actual tag.
  **All** is AND across selected actual tags. If **Blank** is selected by
  itself, match recipes with no tags.
- In **All** mode, Blank and actual tag selections are mutually exclusive.
  Selecting Blank disables the actual tag options; selecting an actual tag
  disables Blank. Disabled choices must expose their disabled state to
  keyboard and assistive-technology users, not rely on faded color alone.
  Previously selected tags outside the displayed scope still participate.
- If the draft already contains Blank and one or more actual tags when Result
  changes from Any to All, show an accessible choice prompt. **Keep selected
  tags** removes Blank and switches the staged Result to All; **Keep Blank**
  removes the actual tag selections and switches the staged Result to All;
  **Cancel** stays in Any and preserves the draft. This prompt considers all
  selected tags, including selections outside the currently displayed scope.
- The choice prompt changes only the staged filter. Results, URL, and
  remembered state change only after the user applies the filter. Support
  keyboard operation, clear focus entry/return, and an accessible name and
  description; follow the app's established dialog pattern. Avoid leaving an
  invalid Blank-plus-tags combination in All mode.
- Stage both selectors and tag checkboxes together. **Apply** updates the
  results; cancel or dismiss discards the draft. Clearing the Tags filter or
  clearing all column filters returns matching to **Any**.
- Include the non-default matching mode in the URL and remembered explorer
  state. Missing mode in old URLs or saved state means **Any**. Extend the
  client and database validation for saved state, preserving existing failure
  feedback and retry behavior. The user confirmed that the mode should persist.
- Update the relevant search and facet paths to use the same matching mode.
  No recipe/tag data conversion is needed. Any database changes are additive,
  tested and rehearsed locally; do not apply migrations to a hosted or linked
  database.

Scope excludes Query Tag Type rules and the Publications library filter.
Acceptance coverage will verify legacy URLs and saved state default to Any,
Any retains OR behavior, All requires every selected tag, Blank exclusivity,
the Any-to-All choice prompt and its Keep tags, Keep Blank, and Cancel
transitions, scope changes retain selections, staged Apply/cancel/clear,
remembered state, and both Find and publication recipe explorers. Verify the
two selectors share one row equally within the existing pane at desktop and
mobile sizes, without clipping the controls or causing overflow. Also check
focus, labels, dialog accessibility, touch use, and popover fit. The visual
implementation will follow the
[design philosophy](../../design-philosophy.md) and
[visual guide](../../visual-design.md).

The user approved this scope, behavior, layout, persistence, and acceptance
approach on 2026-12-17.

- Convert existing catalogs and preserve recipe and publication assignments,
  including
  values with equal names across sets or in ordinary tags, unused entries,
  ordering, owner boundaries, and trashed/restorable recipes. Consolidate equal
  names to one tag with at most one membership. For migration and imports,
  precedence is Food Type, then Meal Type, then Cuisine. Reuse an existing
  ordinary tag and assign it to the matching set. Preserve assignments even
  when collision resolution changes which set they match. Set membership is
  shared across all assignments of that tag. In a collision, the losing set
  and its membership information are intentionally not retained by the new
  model; do not describe the migration as fully lossless.
- Convert current Food Type, Meal Type, and Cuisine values and recipe
  assignments to tags. Do not introduce a separate migration for unrelated
  historical work that was already completed.
- Recipe JSON imports must recognize existing v1 `food_type`, `meal_types`,
  and `cuisines` as typed tags, not as the removed recipe fields. New v2
  templates use a `tags` array accepting ordinary name strings and
  `{ "name": "...", "type": "food_type" }` objects for set tags; the allowed
  types are `food_type`, `meal_type`, and `cuisine`. New v2 templates omit the
  old classification fields. Validate each document against its version and
  apply the agreed precedence to repeated names; do not silently create
  duplicate assignments. Existing ZIP backups also require versioned
  compatibility and a recoverable export/import path.
- Audit saved explorer state, deep links, search facets, duplication, history,
  account seeding and reset, import conflict handling, privacy, and copies
  before deciding precise compatibility behavior. Do not silently drop old
  filters or expose private tags in public output.

### Proposed migration and import boundaries

- Use the tag catalog as the sole source of current tag identity, optional set
  membership, and assignments. Perform a clean cutover: drop
  `recipes.food_type_id` and remove `food_type`, `meal_type`, and `cuisine`
  from `recipe_picklist_values` and `recipe_picklist_assignments` rather than
  maintaining parallel classification assignments or dormant columns.
  Account-owned set settings hold shared colors; retain each tag's individual
  color for its ordinary-tag state.
- Store membership in `tags.tag_type`, constrained to `ordinary`, `food_type`,
  `meal_type`, or `cuisine`; existing and untyped tags default to `ordinary`.
  Store one shared color per account and typed set in
  `tag_set_preferences(account_id, tag_type, color_key)`. The set-preference
  table is owner-readable under RLS and changed only through catalog-management
  operations.
- Update new-account seeding and Account Content Reset to seed the three sets
  into `tags` (with `Sauce` seeded only in `food_type`) and stop seeding
  those categories in `recipe_picklist_values`.
- Unify whitespace-collapsing name normalization on `tags` to match picklist
  uniqueness. When pre-existing ordinary tags become equal after whitespace
  collapse, preserve the earliest-created tag (ID breaks ties), move recipe
  and publication assignments to it, and remove duplicate catalog rows.
  Verify a recovery export is available first. Migrate tag identity, ordering,
  and assignments in one transaction. Duplicate assignment links collapse to
  one; active and trashed records stay assigned. Existing history is not
  rewritten into a fictional lossless classification. New recipe and
  publication history snapshots record `tag_type`; the private snapshot
  helpers retain their owner guard, while history triggers scope reads to the
  history row's account and record.
- Keep the legacy fields and picklist categories available while the remaining
  development phases update every consumer. They are removed only in the final
  coordinated cutover; phase 11A is not independently deployable.
- Example: if Food Type and Meal Type both contain `Sauce`, one Food Type
  tag remains. A recipe previously assigned only Meal Type `Sauce` retains
  the tag but now matches Food Type `Sauce`, not Meal Type `Sauce`. A matching
  ordinary tag is reused, so its existing recipe and publication assignments
  also acquire the winning set membership.
- On ZIP or Recipe JSON import, use the same precedence. An incoming winning
  set can change the set of an existing shared tag, affecting recipes and
  publications outside the import. Show affected tags, old and winning sets,
  and affected assignment counts before final confirmation. Recalculate this
  review when import choices change; skipped or kept-existing records must not
  cause catalog changes solely because their incoming content was skipped.
- Validate the preview's tag catalog revision and an account-scoped assignment
  change token at commit, alongside existing record versions. Read the tokens
  and preview data from one consistent snapshot. Assignment changes on recipes
  and publications, including deletions and cascading removals, must update
  the token transactionally. The final validation and import must synchronize
  with those writers within the database transaction, so an assignment cannot
  change after validation but before reclassification.
  Recompute affected tags and counts from the accepted import choices and
  compare with the preview. If a revision, token, or consequence differs,
  commit nothing and request a fresh preview. Unrelated assignment changes may
  conservatively require a refresh. Cancel and failed commits leave catalog
  membership, record assignments, and other import data unchanged.
- Read supported old ZIP and Recipe JSON formats, map legacy fields into tags,
  and write only the new canonical model. New ZIP exports version their
  allow-lists and preserve set metadata and colors. Recipe JSON templates omit
  the old classification fields; compatibility input remains accepted. Test
  older-to-new imports and new ZIP round trips without storing old and new
  classification assignments simultaneously.

### Saved filters and links

The existing Query `Is` operator for a multi-value field compares the exact
set of values in that field. Mapping it to `Tags is` would instead compare
against all tags, including unrelated ordinary tags, and can change results.
Collisions can also change which set a retained tag belongs to.

Do not build a compatibility layer for old classification filters or links.
Reset affected remembered rules and column filters, while retaining unrelated
filters and preferences. Reset an affected Advanced Rules expression rather
than run it incompletely. Replace a removed sort with a supported default.
Report a reset or outdated bookmarked filter so changed results are not
silently presented as equivalent; the user need not choose a migration path.

## Phase 11E implementation review (approved; local cutover completed)

### Current evidence and constraints

- The current ZIP exporter writes schema version 19. Its field allow-list still
  includes `recipes.food_type_id`, while `tags.tag_type` is not exported.
  Phase 11A already copied classification values and assignments into tags but
  deliberately retained the old columns and picklist categories. A v19 bundle
  can therefore carry both the legacy classification data and the corresponding
  tag assignments, without enough tag metadata to distinguish typed from
  ordinary tags.
- The version evidence is behind in the portable-format reference:
  `import-export-format.md` documents support only through v17, but current
  tests exercise v18 opinion colors and v19 recipe authors. The next ZIP format
  should be v20, and the reference must first be reconciled with the actual
  v18/v19 behavior.
- Recipe JSON currently validates against v1, maps classification fields to
  legacy picklists, and treats `tags` as strings. The upload, preview, and
  commit flow is already staged: users review incoming recipes and resolve
  Keep existing / Create duplicate choices before the final Import JSON action.
- ZIP and Recipe JSON import planning currently reuses tags by normalized name
  without reconciling type membership. The catalog has a revision token, but
  there is not yet an account-scoped revision for recipe and publication tag
  assignment changes.

### Proposed work, still one coordinated release

Use three internal implementation checkpoints to keep the format conversion,
global import effects, and destructive schema cutover independently
demonstrable. These are not separate releases or deployment boundaries.

1. **11E1 — Recipe JSON v2.** Keep v1 readable and map `food_type`,
   `meal_types`, and `cuisines` to typed tags using Food Type → Meal Type →
   Cuisine precedence. Make v2 the template and current schema: `tags` accepts
   ordinary name strings and `{ "name": "...", "type": "food_type" }` objects
   (`meal_type` and `cuisine` are the other allowed types); v2 rejects the
   retired classification fields. Validate by declared version, preserve
   ordinary string tags, and collapse repeated normalized names to one
   assignment with the agreed precedence. Generate strict-schema tag values
   from the live typed-tag catalog rather than the retired picklists.
2. **11E2 — ZIP v20 and import review.** Export typed membership and set-color
   metadata in v20, with no legacy classification fields or picklist
   categories. Continue accepting v1–v19 and normalize their legacy
   classifications into canonical tags before planning writes. In particular,
   recognize that v19 may contain both old classification assignments and
   their Phase 11A tag counterparts; imports must neither lose membership nor
   duplicate assignments. When the same normalized name has multiple incoming
   typed classifications, retain one tag using the approved precedence.
3. **11E3 — final schema cutover and recovery rehearsal.** Only after all
   consumers and import paths write the canonical tag model, remove
   `recipes.food_type_id` and the `food_type`, `meal_type`, and `cuisine`
   picklist categories/assignments. Preserve tag identities and assignments,
   including trashed/restorable records; do not rewrite historical snapshots.
   Rehearse the full transition and recovery locally, with no hosted or linked
   database changes.

### Import preview, conflicts, and concurrency

- Extend the existing staged import preview with an inline review of any
  existing tag whose type would change. Show the tag name, current and proposed
  type (including Ordinary), and affected recipe and publication assignment
  counts across the account. Count all affected assignments, not just records
  being imported. The existing final Import action is the explicit confirmation;
  do not add a second confirmation dialog.
- Recompute the review from the server-side import plan whenever root conflict
  choices change. Only accepted incoming records can cause catalog changes:
  kept, ignored, or otherwise skipped records must not reclassify a tag solely
  because their incoming data named it. A typed incoming value may reclassify
  a shared tag as specified above; an ordinary string by itself does not demote
  a destination tag from its existing set. Same-name assignments remain
  deduplicated.
- Read the tag catalog revision, an account-scoped assignment-change revision,
  records, and assignments from one consistent preview snapshot. Maintain the
  assignment revision transactionally for recipe/publication assignment
  inserts, changes, deletes, and cascades. At commit, synchronize with both
  revisions and existing root versions in the transaction, recompute the
  accepted plan/effects, and commit nothing if any expected revision,
  consequence, or root version is stale. Report that the user must refresh the
  preview. Cancelled and failed imports leave catalog membership, assignments,
  and other imported data unchanged.
- A database-scoped v20 backup preserves the three set colors. Consistent with
  scoped-import behavior in [Slice 21B](../build/21b-scoped-import.md),
  recipe/publication imports keep the destination account's set colors; new
  typed tags use the destination set color rather than changing the shared
  preference.

### Scope, exclusions, and acceptance checks

- Keep all five Effort 11 phases within one coordinated release. Do not deploy
  an intermediate phase independently, push a migration, or cut over a hosted
  database without separate authorization.
- Keep pre-migration history readable as already specified; new writes contain
  only typed tags. Do not restore compatibility for retired filters or migrate
  unrelated metadata. Preserve existing privacy boundaries: typed/private
  tags remain excluded from public recipe output and print/download surfaces.
- **JSON tests:** v1 and v2 schemas, templates, strict live-catalog values,
  precedence across legacy fields and mixed v2 tag items, duplicate
  normalization, v2 rejection of legacy fields, unsupported versions, and
  portable-data mapping to tags only.
- **ZIP tests:** v20 export and round trip of ordinary/typed tags and set
  colors; representative v1–v19 imports, especially v19's duplicate legacy
  and tag representations; collision precedence, assignment deduplication,
  unused catalog values, and no retired fields/categories in the v20 export.
- **Preview/commit tests:** visible account-wide reclassification counts;
  recalculation for conflict choices; no catalog effect from kept/ignored
  records; stale catalog, assignment, or root revisions; a concurrent
  assignment change between preview and commit; and atomic no-change behavior
  after cancel, stale preview, or failure.
- **Cutover tests:** collision, unused value, active and trashed assignment,
  recipe/publication assignment, and history cases; prove the old fields and
  categories are removed while canonical assignments remain. Run focused unit
  and database tests first, then the import E2E flows at desktop and mobile,
  accessibility checks, typecheck, lint, and an isolated local build.
  Verify the running import dialogs at representative viewports. Do not reset
  active local data without following the documented local recovery procedure.

### References inspected for this review

- [Portable bundle format](../../import-export-format.md),
  [export rules](../../../../src/lib/exports/rules.ts), and
  [import rules](../../../../src/lib/imports/rules.ts)
- [Recipe JSON v1 schema](../../../../schemas/recipe-json-v1.schema.json),
  [JSON schema/template generation](../../../../src/lib/recipe-json/schema-template.ts),
  [JSON portable mapping](../../../../src/lib/recipe-json/portable-data.ts),
  and the existing [Recipe JSON import dialog](../../../../src/app/publications/recipe-json-import-action.tsx)
- [Import planning](../../../../src/lib/imports/planning.ts),
  [ZIP scoped-import brief](../build/21b-scoped-import.md), and
  [Phase 11A typed-tag migration](../../../../supabase/migrations/20270120000000_typed_classification_tags.sql)

## Verified implementation progress

- **Phase 11A — verified locally:** Added tag-set membership, account-owned
  shared colors, collision-aware conversion with assignment preservation,
  reset/seeding behavior, and typed save/history coverage. Legacy fields remain
  until the coordinated 11E cutover.
- **Phase 11B — verified locally:** Settings now shows Food Type, Meal Type,
  and Cuisine as collapsed-by-default groups above ordinary tags. Values retain
  order, use rounded pills and set-specific border patterns, and share an
  editable set color. Adding an ordinary tag to a set requires confirmation
  with assignment counts and preserves its ID and assignments; removing it
  returns it to ordinary tags without losing assignments. Stale membership
  changes, individual typed-tag recoloring, and cross-set merges/replacements
  are rejected.
- **Phase 11C — verified locally:** The shared recipe editor supports staged
  typed-tag assignments and set add buttons; publication editors use the
  ordinary-tag picker without typed-set shortcuts or suggestions. Existing
  typed assignments remain visible and removable. Both workflows retain
  duplicate prevention, private detail/List chips, and public/print exclusion. Its
  responsive heading test waits for the measured stacked state at 761px before
  retaining the no-overflow assertion.
- **Phase 11D — verified locally:** Removed the retired classifications from
  recipe search fields, columns, sorts, and column filters; added Tag Type
  Query/search filtering, publication-scoped staged filtering, Tags-column
  option scopes, and retired-state/link cleanup with a notice. A legacy-state
  browser fixture now seeds historical data directly through the local
  service-role test config because the current state RPC correctly rejects
  retired filters.
- **Phase 11E1/11E2 — verified locally:** Recipe JSON v2, ZIP v20
  compatibility, account-wide typed-tag review, and catalog/assignment
  revision checks are implemented. Nine focused import suites passed 156/156;
  the isolated typed-tag migration test passed, including 15 import and
  concurrency assertions; typecheck, isolated production build, and full
  Biome lint passed with no diagnostics across 411 files. Focused browser
  regressions passed 35 tests with one Fold 6 skip. Authenticated ZIP database
  import and JSONC import E2E tests each passed on Chromium and Fold 6, with
  axe checks on Chromium and mobile overflow assertions on Fold 6. The staged
  JSON v2 reclassification review was visually inspected at 1024×720 and
  390×844 CSS pixels, then cancelled without committing; the publication
  remained unchanged. No hosted or linked database was changed.
- Verification through Phase 11B passed: `npm run test:migration:typed-classification-tags`,
  `npm run typecheck`, focused Biome checks, the complete
  `npx playwright test tests/e2e/tags.spec.ts` suite (22 runs across Chromium
  and Fold 6), and `npx vitest run tests/unit/history-rules.test.tsx` (four
  tests). The browser suite covers existing recipe/publication tag workflows,
  owner isolation, history, Settings management, set ordering and colors,
  assignment preservation, set borders, and keyboard scrolling. Assertions
  account for seeded typed tags and full-catalog history snapshots. No hosted
  or linked database was changed.
- Phase 11D verification passed: complete Find/search and explorer-state
  Playwright suites passed 82 tests with 10 viewport-specific skips across
  Chromium and Fold 6; the focused Phase 11D selection passed 14 tests with
  two viewport-specific skips. Explorer-state unit tests passed 21/21;
  `npm run test:database` passed 371 tests across 25 files; `npm run typecheck`
  and the isolated production build passed. Focused Biome checks passed with
  four existing `innerText` warnings. `git diff --check` passed. No hosted or
  linked database was changed.
- **Phase 11E3 — isolated and active-local rehearsals passed.** The migration
  removes the legacy field/categories; the isolated acceptance suite verifies
  typed assignment/history preservation, import validation, new-account
  seeding, and account-reset behavior. After explicit authorization, the
  migration was applied to the active local database, synthetic fixtures were
  restored, and the database suite passed 26 files/388 tests. Focused
  post-cutover tag/history E2E passed 36/36; database ZIP, JSONC, and
  import-commit E2E passed 6/6. These results verify the local environment, not
  production data or schema drift. Phases 11A–11E remain one coordinated
  release. Production cutover still requires the recovery export, full gate,
  and verified maintenance/drain procedure below; no hosted or linked
  database has been changed.
- **Post-cutover polish — verified locally in app version 1.31.0:** Find and
  publication Details render tag chips; ordinary chips are borderless and all
  chips are pill-shaped. The active `search_recipes` RPC now matches a
  stopword-only query against tag names without changing English full-text
  matching. The follow-up migration was applied to the local database; a
  read-only function-definition check confirmed the active RPC includes the
  fallback. Three focused Chromium E2E tests, typecheck, and targeted Biome
  checks passed. The signed-in local Find page returned one recipe for `at`;
  desktop and mobile inspection confirmed wrapped chips and no page-level
  horizontal overflow. Query's staged-change color remains unchanged. No
  hosted or linked database was changed.
- **Typed-tag display order — verified locally in app version 1.31.3:** In
  editors and rendered tag lists, show Cuisine, Food Type, and Meal Type first
  in that order, omitting unset groups, then ordinary tags. Preserve the
  existing relative order within each group. This changes presentation only;
  assignment storage and portable exports are unchanged.
- **Typed-tag border pattern swap — verified locally in app version 1.31.4:**
  Food Type chips and set values are dashed; Meal Type chips and set values are
  dotted; Cuisine remains solid. Set colors and 2px chip widths are unchanged.
- **Any/All tag Result mode — verified locally in app version 1.31.5:** Find and
  publication recipe filters stage Result mode with the existing scope and
  tag selections. Any retains OR matching; All requires every selected tag,
  with Blank exclusive. The Any-to-All choice prompt, URL and remembered-state
  persistence, focus return, and equal-width desktop/mobile controls are
  covered. The new SQL acceptance test passed 13/13, and the full local
  database suite passed 27 files/401 tests. The full unit suite passed
  825/825; typecheck, repository Biome, and an isolated production build
  passed. The desktop scenario passed in isolation after adding clear-mode
  reset assertions, and the mobile scenario passed with clear-reset coverage
  for Find and publication recipes. Axe checks found no violations in the
  filter popover or transition dialog. One combined desktop run hit the
  60-second timeout; its isolated rerun passed in 20 seconds. The earlier full
  accessibility run was interrupted after unrelated failures/timeouts and was
  not rerun. The configured Markdown check scanned 276 files and reported 19
  diagnostics, all outside the 10 related documents.

## Delivery and cutover

Develop and test the following five areas as phases of **one coordinated
release**, not as independently deployable releases. Until cutover, the
existing application and database remain the only live model; exercise the
new migration in an isolated test database. Do not apply 11A to the live
database while the old app, importers, or exports still depend on the old
schema. No production deployment is authorized by this brief alone.

Before cutover, verify a current recovery export and run the complete
end-to-end gate, including old imports and new backup round trips. Block
application access and drain in-flight writes using a verified maintenance
procedure while applying the migration and deploying the matching application.
Do not reopen access until schema, app, and recovery checks pass; prevent
stale clients or old server instances from writing with the retired contract.
If deployment fails after the database migration, keep access blocked and
resolve the mismatch before reopening. Restoring an export is a separate,
potentially destructive operation requiring explicit authorization; do not
assume an old app can safely run against the migrated schema.

1. **Slice 11A — Typed-tag schema, migration, seeding, and save/history
   support:** Add optional set membership, set-color settings, unified tag
   whitespace normalization, and transactional migration of existing
   catalogs/assignments; verify recipe and publication save RPCs persist typed
   tag assignments and history snapshots, seed/reset behavior, and read-only
   legacy history formatting. Keep the legacy columns/categories available
   until all consumers are updated.
2. **Slice 11B — Settings tag-set management:** Move Food Type, Meal Type, and
   Cuisine into collapsed-by-default sublists at the top of the Settings Tags
   section, with rounded tag pills, per-set shared color pickers, distinct
   dotted/dashed/solid borders, separate Remove-from-set vs Delete
   actions, same-name blocking, and cross-set merge prevention.
3. **Slice 11C — Recipe and publication editor UI:** Unify the three faded
   set-colored ghost add buttons and generic `add tag` input inside
   `TagMultiSelect`; remove the old recipe classification picklists; hide
   selected tags from set lists and restore on removal; block inline same-name
   additions into a set with a clear message; verify private detail and List
   chip rendering and public/print exclusion. **Implemented and locally
   verified:** the viewport-bounded set picker, staged assignments, duplicate
   prevention, editor/detail/List rendering, and public/print exclusion pass
   focused checks. The 761px responsive assertion initially raced the
   `RecipeDetailHeadingLayout` resize measurement: its first read saw the old
   toolbar placement at 857px, while the settled layout fit the viewport. The
   test now waits for the stacked state at 761px and narrower, then retains
   the strict no-overflow assertion. The test and companion heading-layout
   coverage pass in Chromium and Fold 6.
4. **Slice 11D — Search, Query, and explorer updates:** Remove Food Type, Meal
   Type, and Cuisine columns/filters/sorts; add Query Tag Type (three sets,
   Ordinary, None) to recipe Query and Library search; add option-list scope
   filtering (hiding Blank for set scopes) to the Tags column filter; reset
   retired remembered filters/links with a notice.
5. **Slice 11E — Recipe JSON v2, ZIP compatibility, and final schema cutover:**
   Add Recipe JSON v2 (`tags` strings + `{ name, type }` objects) while
   accepting v1 legacy fields; bump ZIP export/import schema version; add
   reclassification preview and catalog/assignment stale-preview protection
   on commit. Only after every consumer is updated, remove the retired
   classification columns/categories and verify the final migration preserves
   the converted tags and assignments.

### Phase 11D behavior and acceptance

- Remove the three retired classifications from recipe Query fields, recipe
  explorer columns, column filters, and sort choices. Keep their database
  columns and picklist categories until phase 11E. Continue searching and
  filtering typed values through the ordinary Tags field.
- Add a multi-value **Tag Type** Query field with Food Type, Meal Type,
  Cuisine, Ordinary, and None. Its only operators are **Has Any**, **Has All**,
  and **Doesn't Have**. An untagged recipe has only the None type; otherwise
  its available types are the assigned tag sets, plus Ordinary when it has an
  ordinary tag. The filter evaluates those types, not legacy recipe fields.
- The same server-side Tag Type filter must work for publication-scoped recipe
  results. Those results currently have no general Query builder; the user
  approved one dedicated, staged Tag Type filter there, not a full Query
  builder. It uses the same five values and three operators.
- Add an option scope to the recipe **Tags** column filter: All, Food Type,
  Meal Type, Cuisine, or Ordinary. Scope only changes the available choices;
  matching selected tag names follows the staged Result mode (Any by default).
  Keep selected values visible and selected when they are outside the active
  scope. Show Blank only under All. Apply remains the commit point for tag
  selections. Scope-aware Select all/Deselect all applies only to Tags; other
  column filters retain their existing selection-toggle behavior.
- In publication recipe explorers, place the staged Tag Type control after
  the Star/Heart/Will not try controls. On mobile, keep the marker-filter group
  left-aligned rather than shifting it to make room for Tag Type.
- When a URL or remembered explorer state contains retired filters, remove
  only those filters and preserve unrelated filters and display preferences.
  Remove an entire Advanced Rules expression if any of its numbered rules uses
  a retired field, because the expression cannot safely run without that rule.
  Drop retired column selections and widths, and replace a retired sort with
  the explorer's supported default. Show a clear notice that those filters
  were reset because the classifications are now tags. Do not remove schema
  fields or categories in this phase.
- The top-level Publications list remains out of scope: its Tags filter
  operates on publication assignments, while the retired classifications are
  recipe fields.
- Focused acceptance checks: database-backed tests cover all three operators,
  combinations of None with set types, Ordinary alongside set types, and
  untagged records; unit tests cover saved-state and URL cleanup while
  retaining unrelated state; browser tests cover Query editing and Apply,
  the publication-scoped Tag Type filter, tag-scope option narrowing,
  selected-value retention, Blank visibility, retired-state notice, and
  desktop/mobile interaction. Existing database/search error handling and
  “No values found” behavior remain visible; controls retain their existing
  keyboard and focus patterns.

## Remaining specification work

- Specify precise empty, no-match, all-selected, error, and recovery states
  within each slice before writing its tests.
- Prove the maintenance gate, stale-client handling, migration, and recovery
  procedure in an isolated environment before proposing a hosted cutover.

## Acceptance and delivery

Before production work, resolve material decisions, split this effort into
small testable demonstrations as needed, and obtain approval of the revised
brief. The following are acceptance targets, not claims of completion:

- Database and service tests cover migration of all three sets, duplicate names,
  unused values, multiple selections, trashed records, owner isolation,
  explicit collision consequences, ordinary-tag re-entry, catalog operations,
  failure rollback, and version/history boundaries.
- Recipe editor tests cover set selection, adding and removing multiple values,
  duplicate prevention across pickers, hiding selected options and restoring
  them after removal, search, keyboard/focus, draft Save/Cancel and failure
  recovery, set-colored add buttons and contrast, and mobile/desktop geometry.
  Publication editing verifies ordinary-tag assignment, omitted set buttons,
  and typed-set exclusion from generic search.
  Settings tests cover ordered set lifecycle and shared color changes.
- Find and publication explorer tests cover tag matching, type interactions,
  None alone and combined with sets under all three operators, selected/blank
  states, Apply/clear/cancel, saved state, retired rules and links, Advanced
  Rules, and pagination.
- Recipe JSON and old/new ZIP tests verify typed assignment, collisions,
  previewed reclassification effects, skipped imports, stale-preview rejection,
  including assignment changes and a concurrent writer during commit, round
  trips, validation, and no unintended public disclosure.
- A cutover rehearsal verifies maintenance gating, no old-contract writes,
  migration and application readiness, backup round trips, and staying blocked
  after a simulated deployment failure.
- Tests are written before production changes; verify type, lint, build,
  accessibility, and responsive browser behavior for each delivered slice.
  Phase 11C's focused typecheck and Biome checks passed. The previously
  failing 761px responsive test and its companion heading-layout test now pass
  in Chromium and Fold 6 after the test waits for the measured stacked state;
  the complete Phase 11C Playwright selection was not rerun after that fix.
