# Instructions: Preserve Photo Modifier Order

**Status:** Complete; the implementation and focused regressions passed locally.

## Outcome

Photo modifiers remain in the order the author entered. `-w###` is valid
anywhere in the modifier chain after `+photoNN`; typing or saving never
reorders a valid suffix under the caret.

## Behavior and boundaries

- Parse valid modifiers for their rendering meaning, but preserve their textual
  order in the editor and stable instruction content. Do not canonicalize on
  keystroke, blur, recipe Save, or editor reopen.
- Preserve current modifier validity rules, including duplicate/contradictory
  modifier rejection and width bounds. Incomplete or invalid tokens remain
  literal text and do not alter adjacent prose.
- For example, `+photo37-left-nowrap-w700` remains in that order while typing,
  saving, and reopening, and renders using width 700, left alignment, and
  no-wrap behavior.
- The stored reference continues to use the stable photo UUID plus its
  modifier suffix. No database or media schema change; existing saved suffixes
  remain readable.
- This supersedes the comprehensive reference's canonical serialization rule;
  update the decision log and reference as part of this slice.

## Acceptance tests

- Unit tests parse modifiers in multiple valid orders and prove serialization
  and editor round-trips preserve each entered order and semantic meaning.
- Browser test types the width one character at a time after
  `+photo37-left-nowrap`, asserting after each change that neither text nor
  caret jumps. The final `-w700` remains complete.
- Save/reopen coverage proves suffix order survives persistence, and rendered
  output uses the requested width and alignment.
- Cover invalid/incomplete suffixes remaining literal and keep existing
  photo layout, rendering, and authorization assertions.

## Existing pattern and references

- Parent: [Effort 2](../update-efforts/effort-2-editing-and-media.md)
- [First-draft spec: instruction photos](../../first-draft-spec.md)
- [Comprehensive reference: instruction photo modifiers](../../comprehensive-reference/03-instructions-and-links.md#51-instructions-editor-and-mentions)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide: instruction photo modifiers](../../visual-design.md)
- [Decision log](../../decision-log.md)
- [Instruction step editor](../../../../src/app/recipes/instruction-steps-editor.tsx)
- [Instruction marker rules](../../../../src/lib/recipes/instruction-rules.ts)
- [Reported-fix browser coverage](../../../../tests/e2e/reported-fixes.spec.ts)
