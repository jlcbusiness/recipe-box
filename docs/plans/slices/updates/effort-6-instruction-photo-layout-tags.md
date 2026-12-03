# Admin Updates Effort 6: Instruction Photo Layout Tags

**Status:** Implemented and verified.

## Selected Admin Update

- **ID:** `06f17924-e17f-4951-a09c-dcd901463eeb`
- **Kind:** Fix
- **Archived:** No
- **Current entry:** “Add a `-padding` tag for images to give them a line of
  spacing. Allow `-top` and `-bottom` for only one”

This was the matching non-completed entry in the fresh Admin Updates API
response. No tracker entry will be changed as part of implementation.

## Outcome

Add one `-topspace` instruction-photo modifier to adjust the photo's top
position while preserving the existing bottom and inter-step spacing, stable
photo identity, authored modifier order, current editor Save boundary, and
private/public media authorization.

## Scope and implementation shape

Treat this as one integrated behavior across modifier parsing, instruction
rendering, and focused regression tests. The existing per-photo token supports
`-left`, `-center`, `-steponly`, `-nowrap`, and `-w<width>`; those modifiers
round-trip through the editor and are interpreted by the private/public reader
and output renderers. Extend that same mechanism rather than adding a new
editor, data field, or media workflow.

Update the existing Instruction encoding > Photo entry in the in-app Help
page so it explains picker behavior, supported modifiers and limits, spacing,
and keyboard interaction. Keep the existing Help layout; this does not add a
new screen or change photo behavior.

The current parser rejects duplicate or conflicting modifiers and leaves
unresolved token text literal. Keep that failure behavior for malformed new
modifier combinations. Existing valid modifier order must remain authored
order in the editor and saved instruction content; rendering may interpret
each modifier semantically, independent of order.

### Approved modifier behavior

- `-topspace` adds one instruction-text line-height of outer spacing above the
  image.
- Existing bottom margin and inter-step spacing remain unchanged; no
  bottom-spacing modifier is supported.
- Preserve the current float and text-wrapping behavior. Apply the spacing to
  the existing photo trigger's outer margin; a new wrapper is unnecessary.

## State, safety, and compatibility boundaries

- Modifier edits remain in the instruction editor draft until the recipe is
  explicitly saved. Cancel/reload discards unsaved edits; a failed save keeps
  the draft available for retry under the existing recipe-save behavior.
- Keep storing the stable asset UUID and layout suffix in instruction content.
  Do not store URLs, storage paths, or image bytes; do not change photo
  ownership, readiness, authorization, deletion, or public projection rules.
- No database migration or Admin Updates tracker mutation is expected.
- Preserve existing modifier syntax, default width/alignment, responsive
  fallbacks, and image alternative-text behavior except for the approved new
  layout semantics.
- Keep unrelated photo-gallery behavior, upload flows, cropping, and recipe
  content unchanged.

## Acceptance checks

- Add failing focused unit cases for valid modifier parsing, editor/save
  round-tripping, modifier-order preservation, and old or incomplete padding
  suffixes remaining literal.
- Verify the in-app Help page describes the photo picker, modifier syntax and
  constraints, top-only spacing, and keyboard behavior without horizontal
  overflow at desktop and narrow mobile widths.
- Add browser coverage for editing a tag, saving, reopening, and verifying
  rendered geometry in private recipe reading; verify the standalone public
  HTML output and print/output rendering wherever they use separate markup or
  styles.
- Verify keyboard photo selection uses Tab and Enter, and Help-page assertions
  cover the user-facing photo guidance.
- Verify existing photo modifiers and invalid-token behavior remain unchanged.
- Check the responsive photo treatment at representative desktop and mobile
  widths. No new screen or control is introduced.
- Run the focused tests first, then the relevant type/lint/build checks.
- Reconcile the comprehensive instruction contract, visual guide, and decision
  log only after the approved behavior is implemented and verified. Assess the
  appropriate version update at completion.

## References and evidence

- [Admin Updates effort assessment](../../admin-updates-effort-assessment.md)
- [First-draft spec](../../first-draft-spec.md)
- [Instruction and photo contract](../../comprehensive-reference/03-instructions-and-links.md)
- [DLC 05: Instruction authoring and references](dlc/dlc-05-instruction-authoring-and-references.md)
- [Visual design guide](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Data model](../../data-model.md)
- [Photo modifier parser](../../../src/lib/recipes/instruction-rules.ts)
- [Instruction display styles](../../../src/app/styles/recipe-instruction-display.css)
- [Print/output rendering](../../../src/app/recipes/recipe-output-generator.ts)
- [Focused photo modifier tests](../../../tests/unit/instruction-rules.test.tsx)

## Review status

The user initially approved three padding variants, then narrowed the scope to
only `-topspace` after reviewing the existing bottom and inter-step spacing on
the recipe reader. The implementation and acceptance checks for the narrowed
contract are complete.

## Verification

- `npx vitest run tests/unit/instruction-rules.test.tsx` — 30 tests passed.
- `npm run typecheck` — passed.
- Focused Help-page E2E assertions and photo-picker keyboard E2E tests — passed
  in Chromium and Fold 6.
- The Help page was inspected at 1024px desktop and 307px mobile viewport
  widths; the Photo entry remained within the viewport and neither layout had
  horizontal document overflow.
- Focused Chromium reader and public output tests — passed.
- Focused Fold 6 reader and public output tests — passed.
- The public-output test verifies that standalone HTML applies one line-height
  of top spacing; its print-path assertions also verify the top spacing and
  unchanged bottom margin.
- `npm run lint:md` reports no findings for this brief or the changed workstream
  records; the repository-wide command still reports unrelated findings.
- Legacy `-padding` variants remain literal and only `-topspace` adds spacing.
- Biome check on all changed implementation and test files — passed with 14
  selector-specificity warnings in unrelated sections of the existing display
  stylesheet.
- `npm version patch --no-git-tag-version --ignore-scripts` — updated the app
  to 1.26.4; package metadata consistency was verified.
- A follow-up regression test for inserting a second photo in the same step
  passed in Chromium and Fold 6; the editor now passes photo metadata when
  translating display offsets back to stored Markdown.
