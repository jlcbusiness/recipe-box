# Purpose: Address three Difficulty 1 Admin Updates

## Progress History

- 2026-11-27: Started an assessment of the open Admin Updates entries. The user
  excluded the two broad Help/history features and chose to track this as a new
  workstream. No product files have been changed.
- 2026-11-27: Initially confirmed 34 in-scope entries across Fix, Change, and Feature.
  Split read-only codebase investigation into four non-overlapping domains so
  each item can be estimated against current behavior, tests, and contracts.
- 2026-11-27: Received local implementation/test evidence and provisional
  estimates for 21 entries across explorer, publication, and cross-cutting
  display behavior. Redirected the remaining investigator to use the supplied
  tracker descriptions and local code rather than looking for GitHub issues.
- 2026-11-27: Completed the remaining editor/import investigation and
  reconciled estimates for all 34 initially in-scope entries. The user then
  confirmed the bulk JSON submission entry is complete in 1.22.0, reducing the
  active assessment to 33 entries, and clarified recipe-link, Makes, bulk-edit,
  and enthusiasm/state semantics. No product code changed.
- 2026-11-27: The user clarified publication recipe editing means adding a
  direct Edit action on a recipe from the publication page, bypassing its
  reader page. The publication explorer currently links titles to the reader,
  and the recipe edit route already exists; for the Details view, this is a
  low-churn S-sized addition.
- 2026-11-27: The user requested the effort tables as a Markdown plan. Preparing
  a standalone file in `docs/plans/` with the latest clarifications and a note
  that JSON submission is complete.
- 2026-11-27: Created the standalone assessment and validated its Markdown lint
  and every relative repository link. The initial check caught an incorrect
  migration filename and raw angle brackets around the author placeholder;
  both were corrected before the successful rerun.
- 2026-11-28: The user selected the four Difficulty 1 Fix entries for sequential
  implementation: exact ingredient suggestions, recipe-name input sizing,
  white borders around the edit photo, and the Book page background. The Book
  color request supersedes DLC 47's earlier tinted page surface while
  preserving its slightly gray navigation.
- 2026-11-28: Implemented normalized exact-match-first ordering for ingredient
  suggestions only. Other matching ingredients keep their configured order,
  and other `SuggestionCellEditor` fields retain their existing behavior. The
  focused desktop ingredient-row E2E and project typecheck passed; targeted
  Biome completed with two unused-import warnings in the touched editor file.
- 2026-11-28: Updated the desktop Recipe Name input to preserve 96px of trailing
  room when available, while retaining the 3-inch minimum, viewport cap, and
  full-row mobile layout. Desktop and Fold 6 E2E checks passed, as did
  typecheck and targeted Biome. A screenshot confirmed the field still fits
  the established form layout. Full Markdown lint found 117 repository-wide
  diagnostics; targeted lint found only an unrelated existing issue elsewhere
  in `visual-design.md`.
- 2026-11-28: Removed the white letterbox around the contained recipe edit
  preview by making the populated trigger transparent; the camera-only
  control remains white. Desktop and Fold 6 media E2E, typecheck, and targeted
  Biome passed. Targeted Markdown lint reported only the previously identified
  unrelated MD038 issue at `visual-design.md:1522`.
- 2026-11-28: Made the Book page surface white while preserving its slightly
  gray navigation and the Magazine/Site themes. Updated the visual guide,
  DLC 47 contract, decision log, and affected color assertions. The focused
  theme E2E passed on Chromium and Fold 6; publication and export-action E2E,
  typecheck, targeted Biome, and `git diff --check` passed. Targeted Markdown
  lint found only existing issues at `decision-log.md:192` and
  `visual-design.md:1524`.
- 2026-11-28: The user clarified that ingredient suggestions should prioritize
  normalized prefix matches, then alphabetize the prefix and substring groups;
  for `Pepp`, `Pepper` should precede `Black Pepper`. The user also clarified
  that the 96px Recipe Name gap was a bug and requested 4px. Updated the
  ingredient ranking, title sizing, E2E assertions, and visual contracts. The
  focused browser tests passed on Chromium and Fold 6 (the desktop ingredient
  test is skipped on Fold 6), and typecheck passed. Screenshots confirmed the
  menu order and expanded title width. Biome's only failure was formatting,
  now corrected; its two unused-import warnings predate this follow-up.
- 2026-11-28: The user clarified that the recipe edit photo still had a square
  outline rather than an outline following the photo. The populated trigger
  now has a borderless square hit target and a 1px border on the
  ratio-preserving image; letterboxing stays transparent and the camera-only
  control stays white. The media E2E passed on Chromium and Fold 6, typecheck
  and targeted Biome passed, and screenshots confirmed the outline follows the
  image ratio.
- 2026-11-28: The user clarified that the border should match the square
  gallery thumbnails, not follow the photo aspect ratio. Replaced the
  ratio-preserving border with a square frame around the contained image and
  attached the pencil to its corner. The focused media E2E passed on Chromium
  and Fold 6, as did typecheck, targeted Biome, and `git diff --check`.
  Desktop and Fold 6 screenshots confirmed the frame and were removed.
- 2026-11-28: The user clarified that the border must outline the rendered
  image itself, not a square container. Moved the border to the image and made
  its positioning wrapper follow the rendered image proportions, keeping the
  pencil anchored to the image corner. Desktop and Fold 6 screenshots confirmed
  the outline on portrait and landscape previews; the focused media E2E passed
  on both projects, as did typecheck, targeted Biome, and `git diff --check`.
  Temporary screenshots were removed.
- 2026-11-28: Extended the image-following border to recipe-view gallery
  thumbnails. Their 64px square buttons remain the click targets, while each
  image border follows its rendered proportions; the featured image already
  had a border on the image itself. The focused media E2E passed on Chromium
  and Fold 6, typecheck and `git diff --check` passed, and screenshots confirmed
  landscape and portrait thumbnails. Biome completed with one
  `noDescendingSpecificity` warning on unchanged selectors outside the diff.
  Temporary screenshots were removed.

- 2026-11-28: The user reported that “remove width from Sliced” had already been
removed from the Admin Updates page and asked to exclude it from the slice and
effort assessment. The user confirmed lowercase small caps for Amount Type
labels, `0.90em` Specifics across reader/public/print surfaces, and treating
the existing Transfer menu as the requested Share position. Drafted DLC 51
with those three UI changes and paused before code for the required review.
The assessment and roadmap were updated; focused Markdown lint and link checks
passed for the new brief and roadmap documents. The decision log still reports
an existing line-length diagnostic on an unchanged row.
- 2026-11-28: The user approved DLC 51. Read the installed Next.js App Router CSS
and Server/Client Components guides; beginning test-first UI implementation.
- 2026-11-28: Added focused E2E assertions first; the six selected Chromium
  tests failed against the pre-change UI at the expected Amount Type styling,
  Specifics size, and desktop action order checks. Implemented the category
  picker’s trigger and portaled-option styling, changed shared Specifics to
  `0.9em`, and reordered desktop publication actions while retaining mobile
  order. The publication test now covers the Recipe Tin collection and the
  641/640px breakpoint.
- 2026-11-28: Focused Chromium E2E tests passed, including desktop/mobile
  screenshots at 641px, 640px, and 390px, mobile Amount Type options, private
  and public reader layouts, and print. Typecheck and production build passed.
  Biome passed with 18 warnings on unchanged selectors and an unrelated test
  parameter. Bumped package metadata to 1.22.3 and updated the visual contract,
  slice status, and roadmap.
- 2026-11-29: The user reported that Ingredient-first names still looked
  smaller than Specifics. The initial `1.05em`/`0.85em` balance remained too
  subtle in the mobile screenshot, so it was refined to `1.20em` names and
  `0.75em` Specifics. Focused Chromium tests passed for private/public reader
  layouts and print sizing; screenshots were inspected at desktop and mobile
  widths. Typecheck and `git diff --check` passed.
- 2026-11-29: The user asked to try `1.10em` names and `0.80em` Specifics.
  Updated the reader styles, visual contract, and E2E expectations. Both
  focused Chromium reader tests and typecheck passed; desktop and mobile
  screenshots were inspected.
- 2026-11-29: The user noted that small caps did not work for Amount Type in
  recipe editing and requested lowercase. Changed the category trigger and
  portaled options to normal glyph forms with lowercase text transformation.
  The focused Chromium edit test, typecheck, stylesheet/test Biome check, and
  `git diff --check` passed; the mobile picker screenshot confirms lowercase
  rendering while the accessible option remains `Unit`.
- 2026-11-29: Expanded the E2E typography assertions to cover all four Amount
  Type options and confirmed the current docs no longer prescribe small caps.
  The focused Chromium test, typecheck, Biome check, and whitespace check
  passed. The test run also emitted a WebServer stream error; the post-run
  server was no longer listening, consistent with the Playwright-managed
  server lifecycle, but the message's exact cause remains unverified.

## Save Point

- **Goal/status:** Complete. DLC 51 and its Ingredient-first typography
  follow-up are implemented in the app version 1.22.3 worktree; the current
  balance is `1.10em` names and `0.80em` Specifics. Amount Type labels render
  in true lowercase in recipe editing.
- **Repository/branch:** `/home/joshlamont/Code/recipe-box`, `main`.
- **Current step:** No further DLC 51 implementation is pending.
- **Last verified:** The focused Chromium Amount Type edit test passed;
  lowercase trigger/options and the unchanged `Unit` accessible label were
  confirmed. Typecheck, Biome (13 existing warnings), and `git diff --check`
  passed. Playwright also emitted a non-failing WebServer stream error; its
  exact cause remains unverified.
  App metadata remains 1.22.3.
- **Next action:** None for the approved UI scope. The non-failing test-server
  stream diagnostic is noted in the trace; the unrelated picker observation
  remains outside scope.
- **Checklist:** [checklist.md](./checklist.md)
- **Trace:** [trace.md](./trace.md); session
  `e22127e3-c001-4d7e-a17d-7af1949f9898`.
- **Trace boundary:** See the 2026-11-29 typography follow-up sections and
  Amount Type correction in
  [trace.md](./trace.md). No hosted tracker write was performed.
