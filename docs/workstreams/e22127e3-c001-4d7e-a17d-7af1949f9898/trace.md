# Purpose: Assess effort and churn for open Recipe Box updates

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
*** End of File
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
