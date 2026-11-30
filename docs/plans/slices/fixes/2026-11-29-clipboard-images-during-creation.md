# Creation Forms: Accept Clipboard Images

**Status:** Complete — implemented and verified locally.

## Outcome

Recipe and publication creation accept a supported image pasted from the
clipboard, regardless of the image's source application.

## User flow and state

- Reuse the existing image validation and draft upload path in each form.
  Recipe creation uses the compact photo-manager trigger beside Name, showing
  the first staged photo with a corner pencil or a camera icon when empty. File
  selection, mobile camera capture, and paste controls stay inside the staged
  **Manage recipe photos** pane, not inline with the form; do not add a separate
  clipboard-paste button.
  Publication creation places a cover-shaped control at the upper right of
  Publication type; activating it opens the **Manage publication cover** pane.
  The pane supports Ctrl+V/Command+V and a labeled area for tapping and holding
  to choose Paste on mobile; do not add a clipboard-paste button.
- Pasted files remain draft selections until the existing recipe or publication
  creation Save commits the record. Done keeps pane changes in the form; Cancel
  restores the photo or cover draft from when its pane opened.
- Pasting unsupported data or an upload failure shows visible feedback and
  preserves any current valid selection. The ordinary file picker remains
  available as a fallback.
- Handle paste only while the pane is open; reject text-only paste there with
  visible feedback. Do not install a page-global paste handler. The source of a
  clipboard image is irrelevant.
- No media storage path, image authorization, format, quota, or database
  contract changes.

## Implementation and verification

- Recipe and publication creation handle paste at their open dialogs and
  provide labeled textareas for Ctrl+V/Command+V or mobile tap-and-hold Paste.
  Neither pane reads the clipboard through the Clipboard API or shows a
  clipboard-paste button.
- Both forms stage the image until Save and retain the current valid selection
  when clipboard data is unsupported or upload fails. The existing file picker
  remains available.
- Publication creation now uses the same upper-right cover trigger and
  **Manage publication cover** pane pattern as publication editing. The pane
  stages changes in the form, and Cancel restores the prior cover draft.
- Focused recipe and publication browser tests passed on Chromium and Fold 6:
  four tests total. They cover supported and unsupported paste, denied access,
  file-picker fallback, save, cancel, accessible focus, and upload recovery.
- `npm run typecheck` and targeted Biome checks passed. Desktop and Fold 6
  screenshots were reviewed; the creation layouts showed no horizontal
  overflow. The Fold 6 retry action is keyboard-activated in the test because
  its emulated visual viewport prevents pointer scrolling to that below-fold
  control; desktop pointer activation is tested.

## Acceptance tests

- Recipe creation browser test verifies the photo control opens **Manage
  recipe photos**, the pane has no paste button, and a supported image
  ClipboardEvent stages the photo until Done and form Save.
- Publication creation test covers the upper-right trigger, responsive
  placement, pane selection and cancellation, and the staged-to-saved lifecycle.
- Cover text-only/unsupported clipboard contents, replacement of an existing
  valid selection, visible validation/upload errors, and recovery through file
  selection.
- Verify Cancel does not create a record or leave staged media behind.
- Verify the labeled paste area advertises Ctrl+V/Command+V, the paste button
  is absent, and desktop/mobile paste works without horizontal overflow. No
  global paste interception.

## Existing pattern and references

- Parent: [Effort 2](../update-efforts/effort-2-editing-and-media.md)
- [First-draft spec: recipe photos and accessibility](../../first-draft-spec.md)
- [Comprehensive reference: recipe photos](../../comprehensive-reference/01-recipe-card-and-metadata.md#23-recipe-photos)
- [Comprehensive reference: interaction and accessibility](../../comprehensive-reference/08-interaction-and-accessibility.md#13-interaction-keyboard-first-design-and-accessibility)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: media manager](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Recipe photo draft picker](../../../../src/app/media/recipe-photo-draft-picker.tsx)
- [Publication creation form](../../../../src/app/publications/publication-create-form.tsx)
- [Existing media-manager paste handling](../../../../src/app/media/media-manager.tsx)
- [Media browser tests](../../../../tests/e2e/media.spec.ts)
- [Publication browser tests](../../../../tests/e2e/publications.spec.ts)
