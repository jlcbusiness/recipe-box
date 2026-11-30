# Instructions: Replace `+p` with the Selected Photo

**Status:** Complete — implemented and verified locally.

## Outcome

Selecting a thumbnail replaces exactly the active `+p` trigger with its stable
`+photoNN` editor reference and leaves the caret immediately after the token.

## User flow and state

- Keep the existing anchored photo picker and stable two-digit photo code.
  Selection replaces only the trigger range; `+p` must not remain before or
  after the inserted token.
- The editor continues to store the stable photo asset reference, not a URL or
  display token. No storage or token syntax change.
- After selection, restore focus to the same instruction editor and place the
  collapsed selection after `+photoNN`.
- Escape/cancel closes the picker, preserves `+p`, and restores the caret to
  its trigger location for retry. A missing or failed selection must not
  silently remove adjacent text.
- Preserve the picker’s existing keyboard, pointer, touch, and viewport-bounded
  behavior.

## Implementation and verification

- Selecting a thumbnail replaces the trigger with its stable photo reference
  and restores the instruction editor focus with a collapsed caret after the
  inserted token. Escape closes the picker while preserving `+p` and restores
  the caret immediately after the trigger.
- The browser regression covers cancellation, pointer and keyboard selection,
  exact token placement, collapsed caret position, save/reopen resolution from
  the stable asset reference, and the existing picker viewport behavior.
- The focused `media.spec.ts` test passed on Chromium and Fold 6.

## Acceptance tests

- Browser test types `+p`, selects a known photo, then immediately asserts the
  editor text contains exactly one `+photoNN` at the trigger location and that
  `selectionStart === selectionEnd` immediately follows the token.
- Save and reopen the recipe; assert the same readable token resolves from the
  stable stored asset reference.
- Cancel with Escape and assert the picker closes, `+p` remains, and focus and
  caret return to the trigger. Cover selection with keyboard and pointer.
- Assert the photo reference still follows recipe ownership and existing
  authorization rules.

## Existing pattern and references

- Parent: [Effort 2](../update-efforts/effort-2-editing-and-media.md)
- [First-draft spec: instruction photos](../../first-draft-spec.md)
- [Comprehensive reference: instruction photo syntax and behavior](../../comprehensive-reference/03-instructions-and-links.md#51-instructions-editor-and-mentions)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: instruction photo picker](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Instruction step editor](../../../../src/app/recipes/instruction-steps-editor.tsx)
- [Instruction marker rules](../../../../src/lib/recipes/instruction-rules.ts)
- [Reported-fix browser coverage](../../../../tests/e2e/reported-fixes.spec.ts)
