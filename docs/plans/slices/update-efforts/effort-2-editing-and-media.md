# Admin Updates Effort 2: Recipe Editing and Media

**Status:** Approved; all four implementation slices are complete and locally
verified.

This is an effort-level brief, not one roadmap slice. Each numbered
demonstration has a focused, single-demonstration slice brief and proceeds
test-first before production changes.

## Outcome

Address the difficulty-2 Fixes involving ingredient-section keyboard
navigation, clipboard images during creation, and instruction-photo insertion
and editing.

## Included updates

1. Enter in a later ingredient section keeps focus in that section.
2. Recipe and publication creation accept images from the clipboard.
3. Choosing a photo for `+p` inserts the photo token and restores the caret.
4. Editing a photo width modifier does not reorder text under the caret.

## Implementation slices

- [Enter stays in the active ingredient section](../fixes/2026-11-29-enter-in-active-ingredient-section.md)
- [Clipboard images during creation](../fixes/2026-11-29-clipboard-images-during-creation.md)
- [Photo selection replaces `+p` and restores the caret](../fixes/2026-11-29-instruction-photo-insertion-caret.md)
- [Photo modifier order is preserved](../fixes/2026-11-29-instruction-photo-modifier-order.md)

## Evidence and current behavior

- Enter commit currently selects the first empty ingredient row globally. That
  can move focus to an earlier section even when editing a later one.
- Edit-time recipe media management already accepts clipboard images. The
  recipe photo draft picker and publication creation flow do not provide the
  same behavior.
- Instruction photo insertion intends to replace the `+p` trigger with
  `+photoNN` and restore the caret. Existing browser coverage does not assert
  the immediate picker result and caret placement after selection.
- Before the photo-modifier-order slice, the serializer canonicalized modifiers
  on every editor change. The focused browser regression reproduced the caret
  jump while entering a width after `-nowrap`; the fix now preserves the
  authored order through typing, save, and reopen.
- The user clarified that clipboard support should accept any image available
  on the clipboard, regardless of where it was copied from.

## Proposed behavior

### 1. Enter within the active ingredient section

After Enter commits an ingredient or Preparation edit, move focus to the next
appropriate empty row in the same ingredient set. If that set has no empty
target, create or focus its trailing blank row. Never move to an empty row in a
different set merely because it appears earlier in the form. Preserve current
Tab navigation and recipe Save/Cancel behavior.

### 2. Clipboard images during creation

Reuse the existing media manager's clipboard image handling and validation for
both the recipe photo draft picker and publication creation cover picker.
Pasting works for any supported image present on the clipboard; the source
application is irrelevant.

- Provide a clear paste target or action and support Ctrl+V/Command+V where the
  browser exposes image data.
- Keep the selected image in the existing creation draft lifecycle. Recipe or
  publication creation remains the commit point.
- Unsupported clipboard contents, denied permission, upload failure, or invalid
  files show visible feedback and do not silently replace a valid current
  selection.
- Do not add a page-global paste handler that intercepts images outside the
  image picker context.

### 3. `+p` photo insertion

When the user selects a photo from the `+p` picker, replace exactly the
triggered marker range with the stable `+photoNN` reference, where `NN` is the
photo's two-digit code, and place the caret immediately after the inserted
token. The `+p` trigger must not remain in the text. Canceling the picker
preserves the editor text and returns focus/caret to the trigger location. Do
not change photo storage, token syntax, or recipe-save boundaries.

### 4. Photo modifiers retain their entered order

Preserve the order of valid photo modifiers exactly as entered. Allow `-w###`
anywhere in the modifier chain after `+photoNN`; do not reorder the token while
typing, on blur, on recipe save, or when reopening the editor. The parser may
interpret modifiers semantically for rendering, but must not sort their textual
representation. Incomplete or invalid tokens remain literal text and must not
silently alter adjacent prose.

For example, typing `-w700` after `+photo37-left-nowrap` must retain the
complete text `+photo37-left-nowrap-w700`, the entered modifier order, and the
caret position. It must not transform the text into
`+photo37-left-w7-nowrap` with `00` inserted elsewhere.

## State and failure boundaries

- Ingredient row edits remain staged in the recipe editor until explicit Save;
  Enter commits the current field/row interaction, not the entire recipe.
- Clipboard selection follows each form's existing draft/media upload state.
  Failures remain visible, and canceling creation follows the existing cleanup
  behavior.
- Photo picker selection updates only the current instruction draft. Cancel
  does not insert a partial or invalid reference; a failed selection leaves the
  `+p` marker available for retry.
- Reuse existing validation, authorization, upload, and storage boundaries.
  No new public storage path or hosted database operation.
- No Admin Updates tracker entries are changed.

## Acceptance checks

- An ingredient-editor browser test enters a later ingredient set while an
  earlier set has an empty row; Enter keeps focus in the later set and does not
  alter other rows. Cover the no-next-row case and preserve Tab behavior.
- Recipe creation and publication creation tests paste a supported image from
  a synthetic clipboard event and verify it appears in the correct draft
  picker. Test unsupported data and failed upload feedback. Confirm the
  existing edit-time paste behavior remains unchanged.
- Instruction editor browser coverage types `+p`, chooses a photo, and
  immediately asserts that the marker is replaced by `+photoNN` and the caret
  is positioned after the token. Cover cancellation and ensure the trigger
  remains usable.
- Instruction modifier tests prove `-w###` is accepted in any valid position
  after `+photoNN` and that the entered order survives save/reload.
- An instruction editor browser test types a width suffix character by
  character after `-nowrap` and asserts that neither text nor selection jumps,
  the full width is retained, and the rendered photo uses that width. Cover
  invalid/incomplete input remaining literal.
- Keyboard tests verify focus and visible-focus behavior. Check the image
  picker interaction at desktop and mobile widths where its layout changes.

## Exclusions

- No changes to image formats, maximum image counts, media storage lifecycle,
  or edit-time media behavior beyond shared helper reuse.
- No changes to instruction token syntax, photo rendering, or general
  instruction editing beyond preserving caret stability for photo modifiers.
- No changes to other ingredient navigation keys or ingredient-set behavior.
- No work on difficulty-3 or higher Admin Updates entries.

## References

- [Effort assessment](../../admin-updates-effort-assessment.md)
- [First-draft spec](../../first-draft-spec.md)
- [Ingredient and presentation contract](../../comprehensive-reference/02-ingredients-and-presentation.md)
- [Recipe and media contract](../../comprehensive-reference/01-recipe-card-and-metadata.md)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Ingredient row editor](../../../../src/app/recipes/ingredient-rows-editor.tsx)
- [Recipe photo draft picker](../../../../src/app/media/recipe-photo-draft-picker.tsx)
- [Publication creation form](../../../../src/app/publications/publication-create-form.tsx)
- [Existing media manager paste handling](../../../../src/app/media/media-manager.tsx)
- [Instruction step editor](../../../../src/app/recipes/instruction-steps-editor.tsx)
- [Instruction photo rules](../../../../src/lib/recipes/instruction-rules.ts)
- [Instruction and photo contract](../../comprehensive-reference/03-instructions-and-links.md)

## Approval

Approved by the user on November 29, 2026. Create one-demonstration slice
briefs for the four included behaviors before production changes. Record the
accepted photo-modifier contract change in the decision log and update the
comprehensive reference with the verified implementation.
