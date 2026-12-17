# Effort 12: Measurement and Admin Updates fixes

Status: Approved by the user on 2026-12-17 and implemented locally in app
version 1.31.6. The three selected entries were current non-completed `fix`
entries in the 2026-12-17 Admin Updates fetch, all unarchived. No tracker entry
or database was changed for this effort.

## Selected entries

- `ca775f2e-3bb8-4668-956f-aae346b213c6` — Fix, unarchived: “Round g up to
  tenths' place”
- `4c5e8da3-e819-40cb-9ac9-d8a6b5a8fe66` — Fix, unarchived: “Adjust enter in
  updates. Involve Shift+Enter. Let's make that the default for "enter entry"
  (if a type is selected)”
- `d482a457-a87c-4ee5-9210-57864a2b5357` — Fix, unarchived: “Ingredient weight
  appears to use fractions with grams? (good for lb, not for oz, kg or g)”

## Outcome and confirmed structure

Address all three fixes in one coordinated effort, split into two independently
demonstrable slices:

1. **Weight quantity presentation:** Keep fractions for pounds (`lb`), use
   decimal display for ounces (`oz`), grams (`g`), and kilograms (`kg`), and
   round non-editing gram displays to the nearest tenth. Editable weight
   fields use exact decimals for `oz`, `g`, and `kg`; preserve the existing
   volume display rules and stored precision.
2. **Admin Updates entry shortcut:** Add the requested Shift+Enter behavior to
   the top, new-entry draft only. Plain Enter remains
   a newline/list-continuation key; Shift+Enter saves when a valid type is
   selected. Keep the existing behavior where selecting a type after entering
   non-empty text creates the entry immediately. Saved-row editing remains
   unchanged.

This grouping is an umbrella for the three fixes, not one implementation slice.
The measurement changes share quantity-formatting and density-derived-value
paths; the Updates shortcut has separate UI state and acceptance checks.

## Evidence and existing patterns

- The canonical [ingredient reference](../../comprehensive-reference/02-ingredients-and-presentation.md)
  says internal measurement values retain high precision, customary reader
  quantities may use fractions, metric display uses decimals to at most two
  places, and density-derived values use existing measurement controls.
- [Quantity formatting](../../../../src/lib/recipes/measurement-rules.ts)
  formats by measurement system; the editable formatter currently ignores its
  system argument. [Ingredient rendering](../../../../src/lib/recipes/ingredient-rules.ts)
  and [density derivation](../../../../src/lib/recipes/density-rules.ts) use
  shared quantity formatters. These are the closest implementation paths for
  the two measurement entries.
- Existing measurement coverage is in
  [measurement-rules.test.tsx](../../../../tests/unit/measurement-rules.test.tsx),
  [ingredient-rules.test.tsx](../../../../tests/unit/ingredient-rules.test.tsx),
  and [measurements.spec.ts](../../../../tests/e2e/measurements.spec.ts).
- The [Admin Updates reference](../../comprehensive-reference/06-sharing-and-accounts.md)
  and [visual guide](../../visual-design.md) define the top Markdown draft,
  required type picker, immediate creation when a type is selected after text,
  and draft retention on save failure. The current
  [Admin Updates component](../../../../src/app/admin/admin-updates.tsx) handles
  Markdown list continuation and persists a non-empty draft when a type is
  selected. Existing browser coverage is in
  [admin-updates.spec.ts](../../../../tests/e2e/admin-updates.spec.ts).
- The [interaction reference](../../comprehensive-reference/08-interaction-and-accessibility.md)
  and [design philosophy](../../design-philosophy.md) favor explicit saves,
  preserved drafts, visible focus, and keyboard behavior that does not make
  state changes ambiguous. The existing Updates field and type pill are the
  closest UI precedent; no layout redesign is included.
- The roadmap has no matching slice for these entries. Its standing rule says
  to split work that needs more than one demonstration, so this brief uses two
  slices without inventing a DLC roadmap entry.

## Scope and boundaries

- Update displayed/editable ingredient weight formatting so only `lb` uses
  fractions; `oz`, `g`, and `kg` use decimals. Preserve support for entering
  numeric expressions and fractions unless the user approves a separate input
  contract change.
- Round non-editing gram displays to one decimal place using round-to-nearest.
  Editable weight fields use exact decimal text for `oz`, `g`, and `kg`, not
  rounded display values. Keep saved values and underlying calculations at
  their existing precision.
- Scope the keyboard shortcut to the top new-entry draft. Keep required-type
  validation, existing error feedback, draft preservation on failure, and
  existing edit-row behavior. Do not create a new persistence API.
- No schema migration, data rewrite, hosted operation, or Admin Updates tracker
  mutation. Do not include the current Feature or Later entries or unrelated
  CLI/package changes already present in the worktree.

## Acceptance checks

### Weight formatting

- Unit tests prove `lb` retains the established fractions and `oz`, `g`, and
  `kg` use decimals, while volume formatting remains unchanged.
- Tests cover the approved gram precision and confirm display rounding does
  not alter saved values or the underlying density calculation.
- Browser coverage checks the affected editor and reader presentation at
  desktop and mobile widths, including density-derived gram values where
  applicable. Public and print output retain the established measurement
  privacy and layout behavior.

### Admin Updates keyboard behavior

- With a type selected in the top draft, Shift+Enter saves one entry; plain
  Enter inserts a newline and retains Markdown list behavior.
- Without a selected type, Shift+Enter does not create an entry, shows the
  existing required-type feedback, and preserves the draft.
- IME composition does not trigger a save. Existing immediate creation on
  selecting a type after non-empty text remains covered.
- Saved-row editing and failure recovery remain unchanged. Keyboard focus,
  labels, status feedback, touch flow, and narrow-screen layout are checked in
  focused browser tests.

## Confirmed decisions

1. **Gram precision:** All displayed `g` quantities use one decimal place,
   rounded to nearest tenth; saved values and underlying calculations retain
   their existing precision.
2. **Shift+Enter:** Plain Enter inserts a newline; Shift+Enter saves the top
   draft only when a type is selected. Keep immediate creation when selecting
   a type after non-empty text. Saved-row editing remains unchanged.

## Implementation and verification

- Implemented unit-aware weight formatting and Shift+Enter submission for the
  top Admin Updates draft. Version 1.31.6 is recorded in `package.json` and
  `package-lock.json`.
- Passed: 79 focused unit tests, TypeScript check, Biome check on all 14
  changed TypeScript files, Admin Updates keyboard E2E on Chromium and Fold 6,
  recipe detail/print E2E on Chromium and Fold 6, and an isolated production
  build.
- The measurement E2E journey exposed a redundant second Enter in its
  ingredient-row test helper and stale output expectations. Removed the
  redundant keypress, aligned the fixture and converted amounts with the values
  under test, and verified the journey on Chromium and Fold 6.
- Repository-wide Markdown lint still reports 24 errors in unrelated existing
  files; this brief was not among the reported files.
