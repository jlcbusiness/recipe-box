# Purpose: Implement the three current Admin Updates fixes

## Save Point

Repository: `recipe-box`; branch: `main`.
Status: Effort 12 is implemented locally in app version 1.31.6. Focused unit
tests, typecheck, Biome, Admin Updates keyboard E2E, recipe detail/print E2E,
measurement E2E on Chromium and Fold 6, and the isolated production build
passed. Repository-wide Markdown lint still reports 24 errors in unrelated
files.
Next: no further implementation action remains. No tracker entry or database
was changed.
Checklist: [checklist.md](checklist.md).
Trace: [trace.md](trace.md); this session's bounded verification record is
appended, while earlier trace coverage remains partial.

## Progress History

- 2026-12-17: Started Effort 12 after a fresh Admin Updates fetch. Three active
  Fix entries concern gram precision, non-pound weight formatting, and the
  Admin Updates entry keyboard shortcut. Recommended one umbrella effort with
  two slices because the measurement fixes share formatting paths while the
  keyboard change is independent. Recorded current contracts and unresolved
  behavior choices before production changes.
- 2026-12-17: The user approved the two-slice approach. Confirmed all displayed
  gram values round to the nearest tenth for display only, preserving stored
  precision; plain Enter adds a newline, Shift+Enter submits when a type is
  selected, and immediate creation on type selection remains unchanged.
- Resumed on 2026-12-17 in session 68b238a2-8891-41d2-a8e8-9c3d6a9ac402.
- 2026-12-17: Implemented the measurement and Admin Updates changes, bumped the
  app to 1.31.6, and passed focused unit, typecheck, Biome, keyboard/print E2E,
  and isolated build checks. The measurement browser journey initially exposed
  a redundant Enter in its test helper and stale expectations; both were
  corrected, and the journey now passes on Chromium and Fold 6.
