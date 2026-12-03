# Purpose: Add instruction-photo layout tags

## Progress History

- 2026-12-02: Freshly fetched the matching active Fix entry and reviewed the
  instruction-photo contracts and existing parser/rendering path. Drafted
  Effort 6 as one integrated slice. The requested padding extent and the
  `-top`/`-bottom` “for only one” rule need user confirmation; production code
  remains unchanged.
- 2026-12-02: The user approved one text-line of outer spacing for `-padding`
  and mutually exclusive per-photo vertical alignment for `-top`/`-bottom`.
  Updated the brief; proceeding test-first.
- 2026-12-02: Inspected the rendered private recipe photo at desktop and mobile
  widths. Its trigger is a block float on desktop and a standalone block on
  narrow screens; standard CSS vertical alignment would require changing the
  tagged photo's inline/wrapping behavior. Read the installed Next.js CSS
  guide. Paused before code to resolve this user-visible tradeoff.
- 2026-12-02: The user chose to preserve float wrapping and clarified that
  `-top`/`-bottom` add a line-height of space above/below the photo. The
  existing float can receive this outer spacing directly without a wrapper.
  Whether these tags combine additively with `-padding` remains unconfirmed.
- 2026-12-02: The user corrected the exact syntax: `-padding`,
  `-padding-top`, and `-padding-bottom`; only one is allowed per photo. The
  standalone `-top`/`-bottom` and `-padding-top-bottom` forms are not part of
  the contract. Updated Effort 6; proceeding test-first.
- 2026-12-02: Resumed in session `3b2cf853-7fa8-4d91-bf7e-870373c2f00b` and
  confirmed the requested update remains in the current incomplete Admin
  Updates results. The focused unit test exposed a second editor-to-Markdown
  regex that had not been extended; after fixing it, all 30 unit tests passed.
- 2026-12-02: Verified type safety and desktop/public-output plus Fold 6 reader
  behavior. Updated the browser assertions to check the approved vertical-only
  spacing while retaining float/wrap checks. Reconciled the comprehensive
  reference, visual guide, and decision log; bumped and verified version
  1.26.4. No implementation work remains.
- 2026-12-02: While preparing to test, reproduced a follow-up bug when inserting
  a second photo in a step that already contains one. The range replacement
  lacked photo metadata, so its stored-Markdown offset was wrong; passing the
  photo list fixed it. The regression test now passes in Chromium and Fold 6,
  with typecheck and focused Biome checks passing.
- 2026-12-02: After reviewing the live recipe's existing bottom and inter-step
  spacing, the user narrowed the modifier contract to only `-topspace`. Replaced
  the three draft padding variants in parsing, rendering, tests, and product
  docs. The focused unit, Chromium reader/output, and Fold 6 tests pass.
- 2026-12-02: A final coverage check found the standalone public HTML output
  had its own top-space CSS rule but no geometry assertion. Added one to the
  multi-page output test; the focused test passed in Chromium and Fold 6, and
  typecheck and Biome passed. The repository Markdown lint still reports
  unrelated findings; none refer to the changed effort brief or workstream
  records. Updated the effort brief to record this check.
- 2026-12-02: Updated the in-app Help Photo entry with picker behavior,
  modifier syntax and limits, spacing, and keyboard guidance. Added Help-route
  assertions, changed the photo-picker test to use Tab and Enter, and covered
  incomplete legacy padding suffixes. The first Help E2E run exposed DOM text
  normalization around an inline-code boundary; the whitespace-tolerant
  assertion passes on rerun. Unit tests (30), typecheck, Biome, Help and photo
  picker E2E tests in Chromium and Fold 6 all pass. Inspected the Help entry at
  1024px desktop and 307px mobile widths; neither layout has document overflow.
  Targeted Markdown lint passes for the Effort 6 brief and all three workstream
  records. Scoped `git diff --check` passes for the changed files; the
  repository-wide check reports trailing whitespace in the pre-existing,
  unrelated `.github/prompts/update.prompt.md`, which was left untouched.

## Save Point

- Goal/status: Add only `-topspace` for one line-height of spacing above an
  instruction photo and keep its in-app Help guidance current; implementation
  and focused verification are complete.
- Repository/branch: `/home/joshlamont/Code/recipe-box`, `main`.
- Current step: Complete.
- Last verified result: 30 focused unit tests passed; typecheck and changed-file
  Biome passed; Help-route assertions and keyboard photo insertion passed in
  Chromium and Fold 6. The Help page was inspected at 1024px desktop and 307px
  mobile widths, with no horizontal document overflow. Focused Chromium and
  Fold 6 reader/public-output tests also passed, including standalone HTML
  top-space geometry. The same-step photo insertion regression passes. Package
  files consistently report version 1.26.4. Targeted Markdown lint and scoped
  `git diff --check` passed for the changed files. The repository-wide diff
  check found trailing whitespace in the pre-existing unrelated
  `.github/prompts/update.prompt.md`; it was left untouched. Legacy `-padding`
  tags remain literal; existing bottom margins are unchanged.
- Next action: None; the Help guidance and focused checks are complete.
- Checklist: [checklist.md](./checklist.md)
- Trace: [trace.md](./trace.md); latest session
  `3b2cf853-7fa8-4d91-bf7e-870373c2f00b`, final action was checking Markdown
  and whitespace in the updated documentation and source files.
