# Purpose: Address three Difficulty 1 Admin Updates

## 2026-11-27 — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Read `docs/api/admin-updates.md` and confirmed the authenticated,
  read-only `GET /api/admin/updates` contract.
- Queried the user-provided HTTPS instance with the existing environment key;
  received 36 entries with `completed_version` unset.
- Read the API route, update rules, and Admin Updates UI; confirmed the UI
  separates incomplete entries using `completed_version === null`.
- Read the user-selected process prompt and excluded the two named
  history/help feature entries from this assessment.
- Located the closest existing Updates workstream and confirmed it is complete
  and does not cover this set; user approved a new workstream.
- Started four bounded, read-only investigations for recipe editing/import,
  explorer/table behavior, publication behavior, and cross-cutting presentation
  items. Three returned local evidence and provisional estimates for 21
  entries. The editor/import investigator initially searched for matching
  GitHub issues instead of assessing the supplied tracker descriptions; it was
  redirected to local source/tests and then returned evidence for the remaining
  13 entries.
- Consolidated all 34 ratings using the shared effort scale (S <1 day, M 1–3,
  L 3–7, XL >7 focused engineering days), difficulty 1–4, and low/medium/high
  churn. Recorded assumptions that would change estimates, including linked
  recipe semantics, bulk-edit scope, and JSON submission destination.
- Asked the user about high-impact scope ambiguities. The user confirmed direct
  recipe-link behavior, narrowed bulk editing to picklists and boolean controls,
  defined decimal Makes behavior, and clarified the new passive/prepared state
  and enthusiasm-color request. The user reported mass JSON submission complete
  in 1.22.0; it was removed from the open estimate count, leaving 33 entries.
- User clarified that publication-page direct editing means an Edit action on
  each recipe, bypassing the reader page. Read the publication explorer's
  Details/list/grid link behavior and confirmed the existing recipe edit route;
  refined the Details-view estimate to S / low churn.
- Created `docs/plans/admin-updates-effort-assessment.md` with 33 active entries,
  three effort-ordered tables, current evidence links, and remaining scope
  assumptions. A targeted markdownlint run and relative-link check passed after
  correcting the migration filename and escaping the literal author placeholder.
- No product code or existing user changes were modified.

## Session e22127e3-c001-4d7e-a17d-7af1949f9898 — 2026-11-28

- Read the ingredient suggestion component, its ingredient-row E2E flow, and
  the DLC 37 and visual-design contracts.
- Added opt-in exact-match-first ordering to `SuggestionCellEditor`, enabled it
  only for the ingredient-name editor, and updated both contracts.
- Expanded the desktop ingredient-row E2E fixture with matching catalog
  entries. Added assertions for normalized exact-match ranking and unchanged
  order among other matches.
- Ran the focused Playwright test. Initial attempts exposed an empty catalog in
  the new-user fixture, then test assertion/commit-flow issues; adjusted the
  fixture and assertions. Final focused run passed.
- Ran `npm run typecheck` successfully. Targeted Biome completed with two
  unused-import warnings in `ingredient-rows-editor.tsx`.

Last recorded action: successful focused E2E run followed by typecheck and
targeted Biome check.

## Recipe title sizing — 2026-11-28

- Read the title input and responsive styles, the Slice 11 and visual-design
  contracts, the source-links E2E, and the existing tag-input text measurement
  pattern.
- Added a browser geometry assertion for 96px of trailing title space. The
  current rendering measured 78px. A character-count experiment did not map
  reliably to rendered width, so the input now measures text and sets a
  pixel-width CSS variable; the existing size attribute remains as fallback.
- Updated the visual-design and Slice 11 contracts. A desktop screenshot of a
  long title was inspected and the temporary screenshot was removed.
- Focused E2E passed on desktop and Fold 6; an isolated desktop rerun passed
  after a combined run hit an earlier enthusiasm-width assertion. Typecheck and
  targeted Biome passed after adding an input type guard and formatting the
  geometry test.
- Full Markdown lint reported 117 diagnostics across the repository. Targeted
  lint of the changed contracts and this trace found only the existing
  `visual-design.md:1522` diagnostic, outside the edited contract.

Last recorded action: successful focused desktop title-sizing E2E, typecheck,
targeted Biome check, and targeted Markdown lint.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: recipe photo preview

- Read the media preview component, framing behavior, CSS, E2E coverage, and
  the Slice 12 and visual-design contracts.
- Added assertions for the white camera-only state and transparent populated
  preview. A portrait test fixture made the existing crop-editor flow exceed
  its 60-second timeout; restored the original fixture dimensions, then the
  test reached the intended assertion and confirmed the white background.
- Made the populated trigger transparent without changing image containment,
  updated both image contracts, and removed the temporary screenshot.
- Focused media E2E passed on Chromium and Fold 6; project typecheck and
  targeted Biome passed. Targeted Markdown lint found only the existing
  MD038 issue at `visual-design.md:1522`.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: Book page surface

- Read the Book theme contract, role-token mapping, publication detail
  styles, and existing theme and export assertions. Compared rendered Book and
  Magazine pages on desktop and the Book page at mobile width.
- Set the Book page-surface token to white and preserved its `#FAFBFC`
  navigation. Updated the visual-design guide, DLC 47 contract/index,
  decision-log entry, and E2E color expectations.
- The theme E2E passed on Chromium and Fold 6; publication and export-action
  E2E passed on Chromium. Project typecheck, targeted Biome, and
  `git diff --check` passed. Targeted Markdown lint found existing issues at
  `decision-log.md:192` and `visual-design.md:1524`; no old Book surface values
  remain in the checked docs, styles, or E2E tests. Removed temporary
  screenshots.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: suggestion and title corrections

- Updated ingredient name suggestions to rank normalized prefixes first and
  alphabetize both prefix and substring matches. Updated the fixture and
  assertions for `Pepp` (`Pepper`, `Black Pepper`, `Red Pepper Flakes`).
- Changed Recipe Name trailing space from 96px to 4px. Updated its E2E
  geometry assertions and visual-design and slice contracts.
- Focused Playwright tests passed: ingredient rows on Chromium; source links on
  Chromium and Fold 6. The ingredient test is skipped on Fold 6 because its
  desktop table is hidden. Project typecheck and `git diff --check` passed.
- Targeted Biome passed with two previously observed unused-import warnings.
  Markdown lint scanned the full repository despite file arguments, so it did
  not establish a targeted clean result.
- Captured and inspected the ingredient suggestion menu and expanded Recipe
  Name field; temporary screenshots were removed after inspection.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: photo outline follows image ratio

- Moved the recipe-photo outline from the square trigger to the
  ratio-preserving image box. The trigger remains a square hit target, its
  letterboxing remains transparent, and the camera-only state remains white.
- Updated the media E2E to check border placement, aspect-ratio preservation,
  and trigger alignment with the Name field.
- The focused media E2E passed on Chromium and Fold 6; project typecheck and
  targeted Biome and `git diff --check` passed. Captured and inspected
  screenshots at both viewports, then removed them. Markdown lint still reports
  existing issues in the visual guide and workstream notes.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: square gallery-style photo frame

- Updated the edit-photo preview to use a 48px square border around the
  contained image, matching the gallery thumbnail treatment; the pencil sits
  on the frame and the letterboxing remains transparent.
- The first desktop/Fold 6 check found a small frame-size mismatch on Fold 6.
  Set explicit square dimensions, then reran the focused media E2E successfully
  on both projects.
- Project typecheck, targeted Biome, and `git diff --check` passed. Inspected
  desktop and Fold 6 screenshots and removed the temporary files.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: border follows rendered photo

- The user clarified that the border belongs on the rendered image itself,
  rather than on a square container. Moved the border to the image and made
  its positioning wrapper follow the rendered image dimensions; kept the
  pencil anchored to its lower-right corner.
- Updated the E2E to assert the border is on the image and its rendered aspect
  ratio is preserved. The focused media E2E passed on Chromium and Fold 6;
  typecheck, targeted Biome, and `git diff --check` passed.
- Inspected portrait and landscape preview screenshots, then removed them.

### 2026-11-28 — Session e22127e3-c001-4d7e-a17d-7af1949f9898: recipe-view image-following borders

- Updated recipe-view thumbnail images to size to their intrinsic proportions
  inside unchanged 64px square buttons; the border remains directly on each
  image. Updated gallery layout checks to measure the square buttons and added
  image-border/aspect-ratio assertions.
- The focused media E2E passed on Chromium and Fold 6; typecheck and
  `git diff --check` passed. Biome reported one `noDescendingSpecificity`
  warning on unchanged selectors outside the diff.
- Inspected desktop and Fold 6 gallery screenshots, then removed them.

## 2026-11-28 DLC 51 preparation — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Read the slice workflow, roadmap, assessment, design/product references, and
  the relevant measurement editor, reader styling, publication actions, and
  existing E2E coverage.
- The user reported that the Sliced Size tracker entry had already been removed
  and requested its exclusion from the assessment and slice. The user confirmed
  lowercase small caps for Amount Type, `0.90em` Specifics across reader/public/
  print surfaces, and the existing Transfer menu as the Share-position action.
- Updated the assessment count and removed the Sliced Size row; drafted DLC 51
  and added its roadmap and decision-log entries. No hosted tracker write or
  production code change was made.
- Focused Markdown lint passed for the assessment, roadmap, DLC README, and new
  brief. The new brief links resolved and `git diff --check` passed. The
  decision-log lint reports its pre-existing MD013 warning at line 192; a
  broader relative-link check also found pre-existing missing DLC 25 links in
  the decision log and DLC README.
- Last recorded action: pause for user review of the DLC 51 brief before
  test-first implementation.

## 2026-11-28 DLC 51 implementation — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Added the three accepted UI assertions before production changes. The six
  focused Chromium tests failed on the expected existing styles and desktop
  action order.
- Added a category-specific class to the portaled Amount Type listbox and used
  CSS for lowercase small caps on its trigger/options. Changed shared reader
  Specifics from `0.92em` to `0.9em`; reordered desktop publication actions to
  Transfer, Edit, Add Recipe. Mobile order remains unchanged.
- Updated the measurement width assertion to account for the visibly rendered
  small-caps label, and closed the populated picker with Escape after style
  assertions rather than reselecting the already-active Unit option. That
  re-selection cleared the amount in the test; no selection behavior was
  changed in this slice.
- Expanded publication E2E coverage to the 641px/640px breakpoint, 390px
  mobile, and the permanent Recipe Tin collection (Transfer before Add Recipe,
  with no Edit). Six focused Chromium tests passed. Inspected screenshots of
  the 641px publication row, 640px/390px mobile rows, mobile Amount Type menu,
  and private/public reader layouts.
- `npm run typecheck`, targeted Biome, and `git diff --check` passed. Biome
  reported 18 warnings on unchanged selectors and an unrelated test parameter.
  Markdown lint was unavailable locally. The first isolated build found
  `ajv` and `jsonc-parser` missing from `node_modules` though both are in the
  lockfile; restored the locked dependencies and the isolated production build
  passed. The build reconfigured `tsconfig.json` and `next-env.d.ts`; reverted
  those generated changes and removed `.next-dlc51-build`.
- Bumped app metadata from 1.22.2 to 1.22.3 with
  `npm version patch --no-git-tag-version --ignore-scripts`; no commit or tag
  was created. Updated the visual contract, slice brief, DLC README, and
  delivery roadmap to record implementation and version.
- Marked the four DLC 51 checklist items complete and updated the progress
  history and save point. Final `git diff --check` passed; `package.json` and
  the package-lock root both report version 1.22.3.
- Last recorded action: focused E2E, typecheck, Biome, build, and whitespace
  checks completed; responsive screenshots inspected.

## 2026-11-29 Ingredient-first typography follow-up — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Updated the reader E2E expectations first; the focused private/public tests
  failed against the existing 18px name and 0.90em Specifics styling.
- Applied an initial `1.05em` name / `0.85em` Specifics adjustment and
  inspected the mobile test screenshot. Small-caps names still appeared
  undersized, so refined the final values to `1.20em` / `0.75em`.
- Updated the shared visual contract, DLC 51 scope and acceptance values, and
  the reader E2E assertions for private/public desktop and mobile layouts and
  print. Final focused Chromium tests passed (2); `npm run typecheck` and
  `git diff --check` passed. Inspected desktop and mobile screenshots.
- Targeted Biome check reported formatting/style diagnostics in untouched
  regions of the two E2E files and existing selector warnings in the stylesheet;
  no unrelated formatting or lint cleanup was made.
- Last recorded action: focused reader tests and typecheck passed; final
  responsive screenshots inspected.

## 2026-11-29 Requested typography trial — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Updated the Ingredient-first name/Specifics values to the user's requested
  `1.10em` / `0.80em` and revised the visual contract, slice brief, and
  measurable E2E assertions.
- The focused Chromium private/public reader tests passed (2), covering
  desktop/mobile layouts and print sizing. `npm run typecheck` passed.
  Inspected the desktop and mobile screenshots; no overflow or layout
  regressions were reported by the tests.
- Last recorded action: focused tests, typecheck, and visual inspection
  completed.

## 2026-11-29 Amount Type lowercase correction — session e22127e3-c001-4d7e-a17d-7af1949f9898

- Changed the category trigger and portaled option list from all-small-caps
  glyphs to normal glyph forms with `text-transform: lowercase`. Updated the
  visual design, DLC 51 brief, roadmap summary, DLC index, and decision log;
  the decision log records that this supersedes the earlier small-caps choice.
- Updated the focused E2E assertions to require `font-variant-caps: normal`
  while retaining lowercase text transformation and semantic `Unit` names.
  The assertion failed first against the old CSS, then the focused Chromium
  edit test passed after the change.
- `npm run typecheck`, targeted Biome, and `git diff --check` passed. Biome
  reported 13 warnings in unchanged selectors and an unrelated test parameter.
  Inspected the mobile picker screenshot and confirmed lowercase rendering.
- The final E2E run also emitted `The destination stream errored while writing
  data`, although the test passed. A post-run HEAD request to port 3001 could
  not connect; [playwright.config.ts](../../../playwright.config.ts) shows
  Playwright manages `npm run dev:test` for the suite. The message's precise
  cause remains unverified; no retry was made.
- Last recorded action: focused edit E2E, typecheck, lint, and whitespace
  checks passed; mobile options screenshot inspected.
