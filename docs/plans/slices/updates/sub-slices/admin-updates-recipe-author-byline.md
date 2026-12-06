# Slice: Add recipe Author and public/private bylines

Status: Implemented locally. Focused Author unit, database, and E2E checks pass
in Chromium and Fold 6; see Verification for the checked commands and remaining
coverage limits.

## Outcome

Add one editable Author field to every recipe and use its resolved value in shared public pages and private saved
copies. **Recipe Tin recipes default to “Unknown author”**; a recipe linked to a publication defaults to that
publication's Author when available, otherwise “Unknown author.”

## Field and persistence contract

- Add a nullable recipe-level Author override. When no override exists, derive the displayed default from the linked
  publication's Author; if absent, use the literal **Unknown author**.
- Show the derived default as actual, visibly lighter-styled text in the Author
  field, not as a placeholder. An accessible hint identifies it as the
  publication default or **Unknown author**. Typing a replacement creates an
  override; clearing it restores the current default.
- The user confirmed that an untouched default updates when the linked publication's Author changes. An explicit recipe
  override remains unchanged; clearing it restores the updated default.
- For Recipe Tin recipes, the Author field's exact initial default is **Unknown author**. When the account has a public
  username, show an unchecked **By &lt;username&gt;** checkbox as an auto-fill convenience, not a separate authorship setting:
  checking it fills Author with the account username; unchecking it restores **Unknown author**.
- If no public username is configured, omit the checkbox and show the helper “Set a public username in Settings to use
  this option.” Keep the Author field editable and its default **Unknown author**.
- If the user edits the Author text while the checkbox is checked, uncheck the convenience checkbox and keep the entered
  name as the Author override. The Author value alone is persisted and determines the public byline, whether the
  username was filled by the checkbox or typed manually.
- When saving a public recipe copy, preserve the effective source Author in the private copy and subsequent shares, even
  when the destination does not have the source publication record. Store that value as the copy's Author override when
  its source default cannot otherwise be resolved. Retain protected source reference IDs and permissions.
- Add the field to the recipe save/validation path, public allow-list, public page, copy allow-list, recipe JSON, and
  supported backup/import/export contracts. Keep unrelated private metadata out of public data.

## Public and private presentation

- Private recipe details show the resolved Author as a plain-text `By <author>` byline directly beneath the title. The
  unknown fallback renders as `By unknown author`; the editable Author default remains **Unknown author**.
- `In <username>'s recipes` identifies the account that shared the recipe; `By <author>` identifies the recipe's Author.
- When the resolved author is a different person from the sharing account, show `By <author>` and retain the collection
  context `In <username>'s recipes`.
- When the author is **Unknown author**, render `By unknown author` and retain the collection context.
- The public byline is based only on the effective Author value, never on whether the convenience checkbox was used.
  When Author matches the sharing account's username, show `By <username>` without repeating `In <username>'s recipes`.
  A different known Author shows `By <author>` plus the account context; `By unknown author` also retains the account
  context.
- Public recipe tags, login email, account IDs, private evaluation fields, and storage paths remain excluded.

## Interaction, accessibility, and recovery

- The Author field is staged with the rest of the recipe form. Save persists only the user's override; Cancel or
  navigation without saving discards it.
- Clearing the field and leaving it removes the override and restores the current publication-derived/Unknown default.
  Do not provide a separate reset control; reload shows the saved override or recomputed default.
- The Recipe Tin checkbox is a form convenience staged with the Author field; it is not saved separately. Cancel
  discards the field edit; a failed save retains the Author draft and checkbox interaction state.
- A failed save keeps the draft and reports the error through the existing accessible form feedback; it must not change
  the saved author or public output.
- Use the established labeled text-field pattern and visible focus. The lighter
  auto-filled style cannot be the only indication of the value's source;
  provide a concise accessible hint. It must remain distinct from an override
  (at least a 3:1 contrast ratio between the two text colors) while retaining at
  least 4.5:1 contrast against the field background. An inheritance icon is
  optional and should be omitted if it adds interaction or accessibility
  complexity.
- For Site recipes above 640px, float the Author default hint beneath the field so it does not increase the row height;
  align the URL row beneath Publication and keep the URL row's top and bottom gaps equal. At 640px and below, return the
  hint to the flow and stack fields. Retain a 12px horizontal gap between fields sharing a row.
- Give the checkbox a visible label that includes the current username; support keyboard toggling and announce its
  checked state. Editing the Author field while checked must uncheck it immediately. When the username is missing, the
  helper must explain how to enable the option.
- On narrow screens the field and helper text must fit without horizontal overflow. Public byline text wraps within the
  title/content column and does not collide with output controls.

## Data, security, and migration boundaries

- Recipe Author is user-owned recipe data; reads/writes remain owner-scoped and use the existing version-checked save path.
- Add a forward migration and update recipe-save RPC validation. Do not rewrite historical migrations or grant direct
  table-update access.
- Extend the public recipe projection only with the resolved Author string needed for the byline. Never expose editable
  override metadata, checkbox state, account identifiers, or unrelated private data.
- For public copies, use server-loaded allow-listed data and preserve author attribution without accepting
  client-supplied source identities. Keep the existing protected-source URL/reference boundary.
- Existing recipes and older imports without an Author use the derived default. Portable exports must include the
  effective Author, not only a nullable override; import it as an override when the source publication/default is
  unavailable. Public copies likewise preserve the effective Author. The checkbox is not persisted, exported, or copied.

## Automated acceptance tests

- Recipe form tests cover publication-derived default, Unknown author default, editing to a custom author, clearing back
  to default, cancel/reload, and failed saves retaining the draft.
- Recipe Tin tests explicitly verify the initial Author value is **Unknown author** and the checkbox is unchecked;
  checking **By &lt;username&gt;** fills the Author, unchecking restores **Unknown author**, and editing to **Grandma Alice**
  unchecks the convenience checkbox while preserving the name.
- Verify that when no public username exists, the checkbox is absent, its explanatory Settings helper is shown, and
  Author remains editable with **Unknown author** as its default.
- Test changing the linked publication: an untouched field follows the new default; an explicit override remains;
  clearing the override returns to the new default.
- Test create/edit/save/load, recipe version/history behavior, validation, and owner isolation.
- Test public projections and pages for unknown, external, publication-authored, and Recipe Tin account-authored cases;
  verify identical Author values produce identical bylines regardless of whether the value was typed or auto-filled.
- Test private recipe details show the effective Author; align the bottom of action controls with the bottom of the
  title text when their rendered widths fit, and stack them after the heading content without shrinking or wrapping the
  title when they do not. Keep the byline close beneath the title when actions fit; extra height in the inline action
  row must not create blank space above it. Keep inline **Last made** out of layout flow so it cannot separate the title
  from the byline; when stacked, keep it below all controls. Verify resize transitions across the fit boundary. Keep the
  byline and source URL below the title/action row, with the URL spanning the full header width.
- In photo layouts, place Recipe details below the photo and heading in a full-width row aligned with the left edge of
  the Ingredients/Instructions reader.
- Test direct public-copy saves preserve a publication-inherited effective Author when the destination lacks that
  publication, preserve protected source identity, and retain the source byline on subsequent shares.
- Test portable exports include an inherited effective Author and imports preserve it as an override when its source
  publication/default is unavailable; verify old bundles still use the derived default.
- Verify inherited Author text is visibly distinct from an override while
  meeting the specified text-color and field-background contrast thresholds.
- Test keyboard input, labels, visible focus, accessible auto-filled hint, axe, and responsive geometry around relevant breakpoints.
- Verify tag privacy and public allow-list behavior remain unchanged.

## Decisions confirmed during review

- The Author field appears on every recipe, including standalone/Recipe Tin recipes. For Recipe Tin recipes, its exact
  initial value is **Unknown author** and **By &lt;username&gt;** starts unchecked.
- For recipes linked to a publication, an untouched value follows that publication's Author; where none is available, it
  displays **Unknown author**. Changes to the publication Author update the untouched recipe default. User-entered
  overrides remain unchanged; clearing an override restores the current default.
- The default is visible as lighter-styled text inside the field, not as a placeholder. The recipe stores an override
  only when the user changes the value.
- Recipe Tin recipes add a **By &lt;username&gt;** auto-fill checkbox. It only fills the Author field and is not saved as
  separate state. The public byline depends only on the Author value: `By <username>` replaces `In <username>'s recipes`
  when the values match, regardless of how the field was filled.
- If the account has no public username, the checkbox is hidden and the form explains that a public username must be set
  in Settings; the Author field remains usable.
- A custom or unknown Recipe Tin Author retains `In <username>'s recipes` as sharing-account context. A copied recipe
  keeps the source Author; no checkbox state is transferred.

## Verification

- `npm run typecheck` passed.
- Focused Author, public projection/copy, ZIP import/export, and Recipe JSON unit tests passed: 88 tests across 7 files.
- The recipe Author and public header E2E checks passed in Chromium and Fold 6: 4 tests total. They cover
  publication-default updates, Recipe Tin checkbox behavior, saved overrides, public byline/context behavior, and
  narrow-screen overflow.
- The public-copy E2E check passed in Chromium and Fold 6 and verifies the copied `author_override`: 2 tests total.
- The Author persistence/import SQL test passed: 8 assertions. Public-copy protection and database-import tag regression
  tests also passed: 14 and 2 assertions respectively.
- Targeted Biome error-level checking passed for all 25 Author implementation/test files. The full-repository check
  still reports four pre-existing formatting diagnostics outside the Author slice.
- Captured and reviewed the Author field/checkbox and public byline/context at desktop and Fold 6 widths. Responsive E2E
  checks found no horizontal overflow; focused axe checks passed for the Author control.
- Follow-up Chromium and Fold 6 E2E checks verify the private action bar's
  title alignment, compact byline spacing, and responsive stacking, plus
  inherited-Author contrast against overrides and the field background.
- The feature effort bumped the package version from 1.23.1 to 1.24.0; the
  initial Author-form UX follow-up applied patches 1.24.1 and 1.24.2. Later
  header/byline and inherited-default contrast refinements are in the 1.24.14
  worktree. No commit or tag was created.

## References

- [DLC 30: Safe Public Recipe Publishing](../dlc/dlc-30-safe-public-recipe-publishing.md)
- [DLC 31: Save Public Recipe Copies](../dlc/dlc-31-save-public-recipe-copies.md)
- [Visual design guide](../../../visual-design.md), Public Recipe View and byline
- [Recipe record](../../../../../src/lib/recipes/data.ts)
- [Public projection](../../../../../src/lib/recipes/public-rules.ts)
- [Public recipe loading](../../../../../src/lib/recipes/public-data.ts)
- [Public recipe page](../../../../../src/pages/r/%5BpublicId%5D.tsx)
- [Public copy rules](../../../../../src/lib/recipes/public-copy-rules.ts)
