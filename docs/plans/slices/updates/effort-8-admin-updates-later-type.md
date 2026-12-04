# Admin Updates Effort 8: Later entry type

**Status:** Implemented in app version 1.28.0; Later palette refined in
app version 1.28.1.

## Selected request

- **Source:** The user's standalone request: “Add a ‘Later’ tag for things that
  are far off, not immediate ‘let’s knock this out’ stuff.”
- **Selected Admin Update:** `caaa0e8f-6b92-45dc-a37e-f37876ae61b9`
- **Kind:** Feature
- **Archived:** No
- **Current entry:** “Add a "Later" tag for things that are far off, not
  immediate "let's knock this out" stuff”
- **Interpretation:** The user's clarification controls the implementation:
  Later is a fourth mutually exclusive entry type, not a separate optional
  tag.
- **Tracker access:** The initial fetch was blocked by missing configuration
  and credentials. A subsequent read-only fetch succeeded and matched this
  exact entry. No tracker entry was changed.
- **Review:** The user approved this brief on 2026-12-04 before production
  implementation.

## Outcome

Admins can classify an update as **Fix**, **Change**, **Feature**, or
**Later**. Later uses the existing required, mutually exclusive entry type;
it does not change manual order, completion, or visibility.

## Implemented behavior and evidence

- The Updates row has one required classification picker. Its choices are Fix,
  Change, Feature, and Later; selecting a type on a populated draft creates the
  entry, and changing a saved type follows the existing inline-save behavior.
- `AdminUpdate.kind` stores the required classification. The TypeScript rules,
  server actions, database constraint, and create/update RPCs enforce these
  four fixed choices.
- The database audit trigger records allow-listed before/after state and
  classifies type edits as `classification_changed`. Its snapshot and event
  behavior records Later transitions without changing the audit shape.
- The read-only Admin Updates API validates and returns `kind: "later"` without
  changing its response shape.
- Later uses a warm amber pill to distinguish deferred work from error and
  destructive-action red while keeping its text label visible.
- The existing Updates screen is the closest working precedent. Browser
  acceptance passed in Chromium and Fold 6, including saved-state reload,
  contrast, and the existing mobile widths. The amber Later chip measures
  7.72:1 contrast.

## Proposed scope

- Add the fixed classification value `later` to `AdminUpdate.kind`, the picker,
  client validation, server-action validation, database constraint, and
  create/update RPC validation.
- Preserve the existing single required type behavior and inline-editor flow.
  Selecting Later on a populated top draft creates it; selecting it on an
  empty draft stages it. Changing a saved entry to Later saves through the
  existing inline editor.
- Keep the existing kind-only data shape. The database audit trigger records
  a type change to or from Later as `classification_changed`, using the
  existing before/after `kind` fields. The read-only API returns
  `kind: "later"` without adding a separate field.
- Give Later a distinct, high-contrast chip treatment. Keep its visible text so
  color is not the only signal. Keep the existing row columns and measured
  text-reflow behavior.

## Exclusions and boundaries

- No independent optional Later flag or a new general-purpose/account-managed
  tag catalog.
- No due dates, notifications, filtering, grouping, or automatic reordering.
- No change to Admin authorization, RLS, public recipe data, account exports,
  or API authentication. The Admin Updates endpoint remains read-only.
- Do not edit or complete the selected tracker entry as part of implementation.
- No hosted database changes or local database reset. Use a forward-only
  migration ordered after the repository's current latest migration
  (`20270116000000_compact_recipe_explorer_column_widths.sql`).

## Dependencies and failure behavior

- Reuse the Admin-only Updates screen, inline editor, `app_updates` row,
  optimistic revision check, and append-only `admin_update_events` mechanism.
- A forward-only migration must extend the kind constraint and create/update
  RPC validation. It must preserve function grants, existing kinds, and all
  stored rows; no new column, audit event type, or audit snapshot field is
  required.
- Non-admin access remains denied through the existing authorization path.
  Save failures and stale revisions must preserve the staged classification and
  show the existing recoverable row error. Reload must show only persisted
  values.

## Interaction and accessibility

- Later is selected through the existing required type picker. It has a visible
  **Later** label and the same accessible selection and focus behavior as the
  other types.
- On mobile, retain the existing type-control touch target and row layout.
  Allow the established measured-width text reflow to move body text below
  controls when necessary.
- Choosing Later on the top draft follows the existing staged-type/create
  behavior. Changing a saved row's type is staged in the inline editor, saved
  on blur, and discarded by Escape. Failed writes preserve the editor draft.
- Completion and reorder behavior remain unchanged. The entry's type remains
  Later across those transitions unless an Admin explicitly changes it.

## Acceptance criteria and automated coverage

1. **Rules and row model:** Unit tests accept exactly Fix, Change, Feature, and
   Later as entry types and continue rejecting unsupported and empty values.
2. **Database:** SQL tests prove an Admin can create an update as Later and
   change an existing type to and from Later, revision checks still reject
   stale writes, and both transitions append the existing
   `classification_changed` audit event with before/after kind values.
   Existing authorization and other classification tests continue to pass.
3. **Admin UI:** Browser tests select Later from the top draft and change a
   saved row to Later; verify the visible label and persistence after reload;
   and verify Escape discards an unsaved type change. Tests cover mouse,
   keyboard, touch, visible focus, and accessible selection.
4. **API:** Route tests verify an entry with `kind: "later"` is returned while
   ordering, authentication, no-store behavior, and the existing response
   shape remain unchanged.
5. **Responsive and contrast:** Verify no page or list overflow and that the
   Later label remains legible at the existing desktop and mobile acceptance
   widths, including 641px, 640px, 473px, and 390px. Assert at least 4.5:1
   contrast for its visible text.
6. Write the focused unit, database, API, and browser tests before production
   code. Then run focused tests, typecheck, targeted lint, and an isolated
   production build. Inspect the running screen at desktop and mobile widths
   if the local app can be run without resetting data.

## Documentation and release reconciliation

After approval and verified implementation, update the Admin Updates contract
in the comprehensive reference, data model, visual guide, decision log, API
guide, and delivery roadmap. Add this as Admin Updates Effort 8 with its
acceptance evidence; retain the earlier DLC briefs as historical records.
Check the project's release practice and bump the package version if required.

## Assumptions and open decisions

- Later is a fourth fixed, mutually exclusive type, not an independent tag.
- Later identifies work that is far off. It does not change completion or
  manual ordering; any automatic Later section or reordering is outside this
  proposal.
- The existing type picker and API `kind` field remain the only mechanisms for
  choosing and exposing the classification.

## Verification record

- Focused unit and API tests pass 11/11.
- Admin Updates SQL tests pass 64/64, including create, both type transitions,
  audit snapshots, authorization, stale revisions, and existing history checks.
- The targeted browser journey passes in Chromium and Fold 6 when run serially.
  Concurrent runs share the local test database and timed out; serial execution
  is the verified invocation.
- `npm run typecheck` passes. Targeted Biome checks pass with five existing CSS
  specificity warnings.
- No local database reset, hosted migration, or tracker mutation was performed.
