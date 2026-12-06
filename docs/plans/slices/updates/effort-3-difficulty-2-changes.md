# Effort: Difficulty-2 Admin Updates classified as Change

Status: All five slices are implemented locally and focused checks pass. The
package version is 1.24.14 after the recipe-header and Author-contrast
refinements. Admin Updates tracker status was not refreshed after
implementation. The save-shortcut brief still records manual confirmation of
the browser-native Ctrl+S/Cmd+S behavior as pending.

## Selected Admin Updates

These are the five difficulty-2 entries classified as `Change` in the last successful Admin Updates fetch. Each was
incomplete and unarchived at fetch time; tracker status was not refreshed during this continuation.

- `0d7e2c71` — Try `Ctrl+Alt+Shift+S` for save.
- `6f294424` — Show tags on recipes in desktop List view.
- `0e0d29b3` — Add a state meaning “it’s here when you need it.”
- `14e0cb32` — Show “by &lt;author&gt;” when available in shared recipes.
- `94acbf07` — Add Author to Site and Magazine publications.

The selected scope is `Change` only; difficulty-2 `Feature` entries are excluded. The source assessment is [admin-updates-effort-assessment.md](../../admin-updates-effort-assessment.md).

## Outcome

Implement the five requested changes as one Admin Updates effort, with independent implementation slices for each
distinct behavior. Preserve existing behavior except where the user explicitly requested a change.

## Agreed product decisions

- Replace the app's existing `Ctrl+S`/`Cmd+S` save shortcut with `Ctrl+Alt+Shift+S` and the platform equivalent
  `Cmd+Option+Shift+S` on macOS. Do not retain the old app binding.
- Add a recipe state labeled **When needed**. It means a recipe may be useful someday but is not currently needed or
  particularly desired; it is distinct from Want to try.
- For the new state, display Made as zero without overwriting stored Made values, display Last Made as empty until made,
  and change the state to Tried on the first successful Made action. Include the state in search/filters and portable
  recipe JSON like the other states.
- Show tags in private desktop recipe List views only. Keep public/shared recipe tags excluded.
- Make Author optional for Site and Magazine publications; preserve current Book Author behavior.
- Shared recipe bylines apply to public shares and private saved copies. Every recipe has one editable Author field.
  Recipe Tin explicitly defaults to **Unknown author**; publication-linked recipes default to their linked publication's
  Author when available, and untouched defaults update when it changes. Recipe Tin also has an initially unchecked **By
  A** auto-fill checkbox when a public username exists; it only fills Author and does not affect the byline
  independently. When no username exists, explain how to set one in Settings. Preserve effective Author values in
  portable exports and copies.

## Evidence and existing behavior

- The editor already saves with `Ctrl+S`/`Cmd+S`; replacing that binding is an intentional behavior change. See
  [recipe-form.tsx](../../../../src/app/recipes/recipe-form.tsx) and
  [recipes.spec.ts](../../../../tests/e2e/recipes.spec.ts).
- Recipe state is a cross-cutting contract: the current three values are checked by the shared state rules, database
  constraints/RPCs, search and filters, and recipe JSON schema/validation. Want to try already displays Made as zero and
  Last Made as empty without overwriting stored values. The new value needs a forward migration where required.
- The assessment assumed the simple List in a publication's recipe explorer. It currently shows recipe names and
  marker/rating signals, not tags; the existing Details-oriented helper loads tag assignments but is not used by simple
  List. The user's broader “all desktop Lists” scope requires inventorying each applicable view.
- Publication Author is currently Book-only in form validation, actions, and database/RPC validation. The database
  already has an `author` column; existing explorer sorting/searching recognizes Author.
- Public recipe pages currently identify the sharing account by public username (“In &lt;username&gt;'s recipes”). That does
  not establish who authored the recipe. The public projection includes publication name/type but not a per-recipe
  Author. The visual guide also specifies a `By {username}` byline; this implementation/documentation discrepancy must
  be reconciled with the new field.
- Public recipe tags are currently excluded. This privacy boundary must remain intact unless an explicitly approved
  product change changes it.
- Relevant implementation/tests include [recipe-rules.ts](../../../../src/lib/recipes/recipe-rules.ts), the recipe-basis
  migration, the portable JSON schema and validation,
  [recipe-explorer.tsx](../../../../src/app/publications/%5Bid%5D/recipe-explorer.tsx),
  [data.ts](../../../../src/lib/recipes/data.ts), [validation.ts](../../../../src/lib/publications/validation.ts),
  publication actions and migration, [public-data.ts](../../../../src/lib/recipes/public-data.ts),
  [[publicId].tsx](../../../src/pages/r/%5BpublicId%5D.tsx),
  [publications.spec.ts](../../../../tests/e2e/publications.spec.ts), and
  [public-recipes.spec.ts](../../../../tests/e2e/public-recipes.spec.ts).

## Proposed implementation slices

These are separate, testable changes under one effort; they need not be one
large implementation or release unit. The user approved the linked briefs
before production changes began.

1. **[Save shortcut](sub-slices/admin-updates-save-shortcut.md):** replace the old app binding with the requested chord;
   preserve the existing form save path and feedback.
2. **[When needed state](sub-slices/admin-updates-when-needed-state.md):** add the fourth state throughout UI,
   persistence, Made behavior, search/filter, and portable JSON.
3. **[Desktop List tags](sub-slices/admin-updates-private-list-tags.md):** show tags in private desktop recipe List
   views without exposing private tag assignments publicly.
4. **[Publication Author](sub-slices/admin-updates-publication-author.md):** allow optional Author for Site and Magazine
   while preserving Book behavior.
5. **[Recipe Author and byline](sub-slices/admin-updates-recipe-author-byline.md):** add one editable Author field with
   publication-derived or unknown default, preserve user overrides and public-copy attribution, and display the resolved
   author on public shares and private saved copies.

The briefs were reviewed before production changes. Add failing tests for each
changed behavior before implementing it. Use forward migrations for database
changes; never rewrite or run historical migrations against a hosted database.

## Exclusions

- Changes to the four difficulty-2 `Feature` entries or other Admin Updates.
- Retaining the app's old Ctrl/Cmd+S binding.
- Showing private recipe tags in public/shared data.
- Making the auto-filled Author immutable; users can replace it or clear it back to the current default.
- Changing publication types other than Book, Magazine, and Site.
- Redesigning unrelated list, publication, or sharing UI.

## Risks and verification

- The fourth state has wider contract impact than the shortcut or tag display. Partial implementation could leave
  database values, Made state, search, or exported JSON inconsistent.
- Replacing Ctrl/Cmd+S means the browser's native save behavior is no longer intercepted by the app; the new app chord
  must be clearly discoverable.
- “All desktop Lists” is broader than the assessment's original assumption. The list inventory and test plan must
  enumerate each affected view.
- Recipe authorship must be persisted provenance, not presentation-only metadata. It must distinguish the account
  owner's explicit authorship from unknown or known external authorship, and survive edits, public sharing, and private
  saved-copy flows.
- Publication Author is the requested default for linked recipes, not an immutable fact. The user can override it per
  recipe; the slice brief must distinguish an inherited default from an override and define behavior when the source
  publication changes.
- Focused E2E checks run through the local test server. The When needed flow
  passes in Chromium and Fold 6; no screenshot was captured because the state
  option reuses the unchanged form layout. Manual native-browser shortcut
  verification remains pending.

## Acceptance checks

- Shortcut tests verify the new chord saves and the former app binding does not trigger an app save; verify the existing
  save path and feedback remain intact.
- State tests cover selection, persistence/reload, Made 0 and Last Made display,
  first-Made transition to Tried, manual Tried transitions, search/filter,
  Recipe JSON validation/import mapping, and unsupported state rejection.
- List tests show tags in every in-scope desktop recipe List and confirm no private tag data is exposed in public/shared
  recipe data.
- Publication tests cover optional Author create/edit/load for Site and Magazine and unchanged Book behavior.
- Byline tests cover Author-value-driven attribution (including a manually entered account username), Recipe Tin's
  convenience checkbox, unknown/external authorship, public shared pages, private saved copies, and collection-context
  wording.
- Run relevant focused tests, type/lint/build checks, and migration validation. Inspect changed journeys at
  representative desktop/mobile sizes when the app is available.
- Reconcile affected product references and decision records, and apply versioning rules if appropriate.

## Slice review status

The effort is approved. All five slices are implemented locally and focused
checks pass. The Admin Updates tracker was not refreshed after implementation,
so its current status is unverified.
