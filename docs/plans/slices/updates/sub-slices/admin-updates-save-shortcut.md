# Slice: Replace the recipe save shortcut

Status: Implemented. Focused end-to-end coverage passes on Chromium and Fold 6;
manual verification of native browser `Ctrl+S`/`Cmd+S` behavior remains pending.

## Outcome

Replace the app's `Ctrl+S`/`Cmd+S` recipe-editor shortcut with `Ctrl+Alt+Shift+S` and, on macOS, `Cmd+Option+Shift+S`.
The new chord uses the existing explicit save flow and preserves its in-editor success behavior.

## Scope and boundaries

- Support create and edit recipe forms only, including while a form input or instruction editor has focus.
- The new chord invokes existing validation, serialization, authorization, concurrency checks, and save feedback.
  Successful saves stay in the editor.
- Remove the app's old Ctrl/Cmd+S handler. Do not prevent the browser's native behavior for that old chord.
- Keep the visible Save button's current behavior and destination. Do not add autosave or alter unrelated keyboard and
  picklist interactions.
- No data-model or database change is expected.

## Interaction, keyboard, and failure behavior

- Saving is explicit; typing and clearing form values remain staged until Save or the new chord is used.
- On validation, upload, or concurrency failure, keep the form open, retain the draft, and show the existing accessible
  error feedback.
- On success, preserve the current shortcut behavior: an existing recipe stays on its edit route; a new recipe opens
  that recipe's edit route so later shortcut saves update the same record.
- Do not intercept the old shortcut on public pages or outside the active recipe form. Keep visible focus and existing
  Enter/picklist behavior.

## Acceptance tests

- Create and edit forms save once with the new chord and remain in the editor; a repeated shortcut updates the same recipe.
- Verify the old app shortcut no longer invokes a recipe save, while the visible Save button keeps its existing behavior.
- Cover validation, upload, stale-version, and authorization failures without success-shaped feedback or draft loss.
- Cover keyboard operation from text inputs and the instruction editor, visible focus, and no duplicate submit.
- Manually verify the browser's native `Ctrl+S`/`Cmd+S` behavior is no longer intercepted by the app.

## References and follow-up

- [DLC 26: Recipe-editor save shortcut](../dlc/dlc-26-recipe-editor-save-shortcut.md)
- [Recipe form](../../../../../src/app/recipes/recipe-form.tsx)
- [Recipe save action](../../../../../src/app/recipes/actions.ts)
- [Existing recipe shortcut tests](../../../../../tests/e2e/recipes.spec.ts)
- After verification, update DLC 26, the comprehensive reference, and the visual guide to describe the replacement chord.
