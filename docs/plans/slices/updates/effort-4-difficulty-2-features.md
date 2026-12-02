# Effort: Current Difficulty-2 Admin Updates Features

**Status:** Implemented locally in v1.26.0; focused acceptance checks pass. The
requester accepted that effort may exceed the original Difficulty-2 estimates.
No Admin Updates entries were changed, and the migration has not been pushed
remotely.

## Selected current entries

A fresh read-only Admin Updates fetch on 2026-11-30 returned these four
incomplete, unarchived Feature entries that match Difficulty 2 in the
[effort assessment](../../admin-updates-effort-assessment.md):

- `5058d023-6bc8-4123-9470-c6e569b8c919` — “add a tile and list filter for
  "will not try". If we're not gonna try, we don't wanna see (normally)”
  (S–M; low–medium churn).
- `d34a8011-d8b2-458a-aabd-c2bd3c130020` — “in desktop tile, add enthusiasm
  right-aligned from state for Want to Try” (S–M; low–medium churn).
- `fe11867d-13b9-4f26-be37-6bfe5bbc312e` — “White fade with large red
  cross-out circle over "will not try" recipe main image” (S–M; medium churn).
- `6b8a6580-856b-4dfd-8a4b-06055d930fc1` — “Add color to potential feels?”
  (M; medium churn). The requester clarified this means both Verdict and
  Enthusiasm values, with a configurable swatch per picklist entry.

The current Feature entries rated 3 or 4 and the deferred History/Help entries
are excluded. The earlier completed DLC 52 work covered different Difficulty-1
entries; these four do not map to a current roadmap slice. Keep this as one
Admin Updates effort with focused briefs in `sub-slices/`; do not assign a new
DLC number or change the tracker.

## Outcome

Make recipe discovery easier to scan and refine without changing recipe state
data: provide a direct way to filter **Will not try** recipes, show Want to try
Enthusiasm on desktop recipe tiles, mark Will not try tile images, and color
the active Verdict or Enthusiasm value using its picklist entry's saved color.

## Evidence and existing behavior

- Find already supports a structured **State** filter in Query, and the
  search contract accepts `state` with `in`/`not_in`. Search mode currently
  offers immediate Star and Heart toggles but no quick State control.
- Find and publication recipe explorers share List/Grid patterns and the
  immediate URL-backed marker-filter control. The requester confirmed that the
  optional **Will not try** filter applies to both Find and publication-scoped
  recipe explorers.
- Grid cards currently show publication, State, and Total Time. They do not
  show Enthusiasm. Active opinion values are derived from State in
  `getRecipeExplorerColumnValues`, which is currently loaded for Details, not
  Grid.
- Recipe photos use the existing framed-media renderer in a 144px `contain`
  slot. No Will not try image overlay exists. State text already uses the
  tomato token in Details, and negative Rating is also red.
- Verdict and Enthusiasm values are account-managed and can be renamed,
  reordered, or extended. `recipe_picklist_values` stores no color today.
  Persisting one color per entry requires a schema migration, Settings controls,
  and updates to the private explorer value path; it does not require per-recipe
  color data.
- Product guidance says color is supplementary, state must remain clear
  without color, and images are content. The Find visual contract keeps the
  Grid/List result set consistent and requires overflow-free responsive
  layouts.
- The Settings page already has an accessible 4-by-4 color-picker interaction
  for Instruction Emphasis. The Recipe Picklist Manager rows already group
  Merge, Delete, and reorder controls; reuse those layout and interaction
  patterns, but create a separate emotion-oriented palette for Verdict and
  Enthusiasm.
- Research does not support a universal one-color-per-feeling mapping. A 2025
  systematic review found many-to-many color/emotion associations, including
  tendencies for yellow/orange with positive high-arousal emotions, blue/green
  with positive low-arousal emotions, pink with positive emotions, purple with
  empowering emotions, and gray/black with negative low/high-arousal emotions.
  A 30-nation study found broad shared patterns alongside local differences.
  Treat the presets as editable starting points, not fixed meanings.

The closest references are [Find Recipes (Slice 17)](../build/17-find-recipes.md),
[DLC 49](dlc/dlc-49-made-counter.md), and the earlier
[DLC 52 follow-up](dlc/dlc-52-admin-update-features.md). DLC 52's
Will-not-try table text treatment is limited to Details and does not implement
these tile behaviors. The immediate Star/Heart toggle is a suitable interaction
precedent; reuse its URL-backed, keyboard-operable behavior rather than
introducing a new query mechanism.

## Approved and implemented scope

1. **Will not try visibility:** Add an immediate, accessible toggle to the
   recipe-explorer toolbar. It starts on with every State included; turning it
   off applies the existing `will_not_try` exclusion, while turning it on
   removes that exclusion. Preserve search text, other filters, sorting, view,
   and publication scope. Changes are immediate; Clear all and reload follow
   the explorer's existing URL and filter behavior. Show it in both Find and
   publication-scoped recipe explorers.
2. **Desktop tile opinions:** Show active Enthusiasm for Want to try and
   Verdict for Tried on private desktop Grid cards, using each saved color and
   accessible category label. Publication Grid puts State/opinion on the left
   and positive time on the right; Find Search and Query put publication on the
   first metadata line, then State/opinion with time right-aligned on the second.
   At desktop and mobile widths, shift the publication line upward by half its
   line height with or without a photo; text-only cards keep their content
   block at the top. Do not show an opinion for other states.
3. **Will not try image treatment:** Set the actual photo image to 55% opacity
   and layer a separate 45% white overlay over its frame on private Grid cards
   only. The image opacity blends the card's alternating white or pale-green
   surface through before the overlay is composed. Preserve transparent
   contain margins. Give the pot body an opaque white fill and the complete
   pot outline, including the lid, a white underlay beneath its dark outline
   and full-opacity red X. Leave other uses of the shared icon unchanged.
   Preserve the authored image, framing, alternative text, card link, and
   visible State text.
4. **Verdict and Enthusiasm colors:** Add a per-entry swatch control to Verdict
   and Enthusiasm rows in Settings, adjacent to Merge and before the drag
   handle. Open a dedicated emotion-oriented palette rather than reusing the
   Instruction Emphasis colors. Seed the current default entries with the
   research-informed presets in the
   [color sub-slice](sub-slices/admin-updates-verdict-and-enthusiasm-colors.md);
   let account owners change each entry independently. Store color on the
   account-owned picklist value, not on recipes. Render it on Verdict and
   Enthusiasm options and selected values in the recipe editor, and with active
   Verdict or Enthusiasm labels in private recipe explorers. Keep the text
   readable and meaningful without color; do not color Reason, Score, State, or
   other picklists. New custom entries start at **None**.

The filter is immediate, not staged: selecting it reruns results. It must not
change recipe data. The tile and image treatments are presentation-only. All
four changes remain private owner-facing explorer behavior; public projections,
exports, print, and recipe state persistence stay unchanged.

## Implemented icon follow-up: Reuse the Will not try pot-with-X

On 2026-12-01, the requester approved replacing the tile's separate circle-X
and the Will-not-try filter button's `Ban` icon with the existing
pot-with-red-X indicator used when Made is unavailable.

Extracted the artwork into a shared decorative icon used by the Made indicator,
private Grid photo overlay, and immediate exclusion toggle. Each placement
preserves its existing footprint and behavior: the white photo fade,
transparent margins, card link, visible State text, filter accessible
name/pressed state/URL behavior, and Made's disabled/count semantics. The icon
is hidden from assistive technology where the surrounding control already
provides its accessible name.

Acceptance checks: the tile shows the pot with red X instead of the circle-X,
and the filter control shows the same pot-with-X instead of `Ban`; no-photo and
other-State cards remain unchanged; the filter remains keyboard operable and
URL-backed; the Made control stays disabled and retains the same 36px icon
footprint. Focused E2E passed on Chromium and Fold 6 for the photo and filter,
and Chromium for the private detail control. Typecheck and production build
passed. The integrated browser showed its offline fallback, so screenshot-based
visual review was unavailable; Playwright verified bounds at desktop and mobile
sizes. No data, API, or migration changes were made.

## Implemented publication Grid opinion/time order

The requester approved placing the active Enthusiasm/Verdict immediately after
the `~` and right-aligning recipe time in publication tiles, including adding
Verdict to Tried tiles. The previous publication layout placed State and time
together on the left and aligned Want-to-try Enthusiasm at the right. The
publication Grid implementation and focused E2E coverage are complete.

Approved scope: on desktop publication Grid only, place State and its active
opinion together on the left (`Try ~ Specific occasion` or `Tried ~ Favorite`)
and align time on the right (`47 min`). Show Enthusiasm for Want to try and
Verdict for Tried only; other States and missing active opinions have no opinion
label. Keep the existing opinion color and accessible category label. For
unknown or zero time, omit the duration; retain State and any active opinion.
The `~` separates State from an active opinion, so omit it when there is no
opinion.

Keep the current mobile opinion treatment, where opinion text and its `~` are
visually hidden. Find Search and Query use the separate approved layout below.
List, Details, recipe state, title/photo/card-link behavior, public outputs, and
recipe data remain unchanged.

Data boundary: the publication page already loads the current result page's
Want-to-try Enthusiasm and color. Extend the private, owner-scoped Grid display
path to resolve only each current-page recipe's active Enthusiasm or Verdict
and its saved color from `enthusiasm_id`/`verdict_id`. Do not reuse the broader
Details projection, load recipes outside the result page, or change public
payloads.

Acceptance checks:

- Add a failing-first E2E assertion that a Tried publication tile with Verdict
  displays its category label and saved color, while a Tried tile without
  Verdict and other States do not show an opinion.
- Verify Want-to-try Enthusiasm and Tried Verdict follow State after `~`, and
  verify the right edge of positive time aligns on desktop.
- Verify unknown and zero time both omit the duration while retaining State and
  any active opinion; without an opinion, omit the `~`.
- Verify mobile behavior; List and Details stay unchanged; opinion category
  remains available to assistive technology; long labels do not overflow; color
  remains supplementary.
- Keep publication-only layout and padding separate from Find Grid styles.
  Reconcile the visual contract and sub-slice brief with verified behavior.

## Implemented Find/Search Grid metadata follow-up

The requester approved the active-opinion/time ordering on Find's Search and
Query Grid. Find cards also show the publication title, so the previous one-line
metadata layout crowded the publication, State, and opinion. At 721px, the live
Find card measured 233px tall with 14px link padding and a 19.5px metadata line;
the supplied screenshot showed the same crowded row.

Implemented scope: for private Find Grid in both Search (`tab=search`) and Query
(`tab=query`), place the publication title (or `Recipe Tin`) on the first
metadata line. On the second line, show State and its active opinion as
`Try ~ Specific occasion` or `Tried ~ Favorite`, with positive time
right-aligned. Show Enthusiasm only for Want to try and Verdict only for Tried.
When no opinion is present, show State without `~`; preserve the existing
behavior of omitting null and zero time. Retain the saved opinion color and
accessible category label. At desktop and mobile widths, shift the publication
line upward by half its 13px line height on every Find tile, whether or not it
has a photo or active opinion. A missing photo removes only the image row; the
text block remains at the top.

Use compact single spacing between the two lines: 13px text with a 1.0 line
height and no extra row gap. Reduce the Find Grid card link's bottom padding by
6px, from 14px to 8px. Apply a Find-only modifier so publication Grid retains
its approved layout and padding. Preserve existing mobile behavior: visually
hide the opinion and its `~`, leaving the publication line and the State/time
line visible. Keep photo, title, markers, links, search results, and recipe
data unchanged.

Data boundary: reuse the current-page, owner-scoped active-opinion lookup.
Search and Query already share the Find Grid renderer. Do not broaden public
payloads, add recipe writes, or change List/Details.

Acceptance checks:

- Add failing-first E2E coverage in both Search and Query for line order, active
  Enthusiasm/Verdict and colors, missing opinions, and positive time alignment.
- Verify null/zero time omission, category labels for assistive technology,
  mobile opinion/separator visibility, and no card/page overflow.
- Check the 721px desktop, 720px breakpoint, and a narrow mobile viewport.
  Measure the requested 13px line height and 8px bottom padding.
- Confirm publication Grid, List, Details, card photo/title/markers, and search
  results remain unchanged.

## Dependencies, data, and failure boundaries

- The filter can reuse existing owner-scoped State filtering; no new state
  value, table, write path, RPC permission, or migration is expected.
- Picklist colors are account-owned display preferences. Add an allow-listed
  palette key for Verdict and Enthusiasm entries, validate it through the
  existing Settings mutation boundary, and keep it out of recipe rows and
  public recipe projections. Preserve it through owner backup/import; renames
  and reordering retain the entry's color. A merge keeps the surviving target
  entry's color.
- Display values must be loaded only for the current authorized result page.
  Do not broaden public recipe payloads or load an unbounded recipe graph.
- Search/filter failures must keep the requested URL criteria and use the
  existing visible recoverable error state, not a success-shaped empty result.
- The visual changes must not cover meaningful image content completely,
  intercept the recipe link, or make color the only indication of State or
  Enthusiasm.

## Acceptance checks

- Add focused browser tests before production code for each approved behavior.
- Verify filter on/off, URL and reload behavior, client navigation without a
  full document reload, other filters/search retention, Clear all, no-match/
  error recovery, and account/publication scope. Include all four states so
  **When needed** is not accidentally treated as **Will not try**.
- Verify Want to try Enthusiasm and Tried Verdict appear only for their active
  States, retain their saved colors and accessible labels, and do not overflow.
  Verify the publication and Find Grid metadata layouts separately.
- Verify the overlay appears only for Will not try recipes with a photo; the
  55%-opacity image and 45% white overlay compose against both card
  backgrounds, preserve transparent contain margins, and do not alter image
  source/crop, text State, accessible name, or card navigation. Verify the
  complete white icon underlay and full-opacity red X. Recipes without photos
  remain unchanged.
- Verify per-entry color selection, persistence, the migration's default
  presets, category/account isolation, and the chosen behavior for new entries
  and merges.
- Verify saved Verdict/Enthusiasm colors on recipe-editor options and selected
  values, with full labels, unchanged checkmarks and keyboard selection, and no
  color applied to unrelated picklists.
- Verify every opinion-palette foreground color maintains at least 4.5:1
  contrast against the app's supported light surfaces.
- Verify active Verdict and Enthusiasm colors wherever Opinion appears in
  private explorer views, including desktop Grid; other opinion types and
  public/print/export surfaces remain unchanged. Run contrast and non-color
  cue checks.
- Inspect the complete Find/publication journey at desktop and mobile sizes,
  around the 720px reflow boundary and an intermediate width. Run focused E2E,
  type, lint, and build checks after implementation.

## Confirmed decisions and deferred scope

- **Confirmed filter behavior:** Include all States by default; offer the
  optional filter in Find and publication-scoped explorers.
- **Confirmed image scope:** Private Grid-card images only.
- **Color scope:** The requester clarified that both Verdict and Enthusiasm
  values are in scope and approved the per-entry color proposal, dedicated
  palette, and default presets. New custom values start at **None**, as
  confirmed. The requester accepts that implementation may exceed the original
  Difficulty-2 estimate; no scope reduction is required for estimate reasons.
- **Image rendering:** Use 55% opacity on the image and a separate 45% white
  overlay within the framed image. The implemented treatment preserves
  transparent contain margins and gives the pot and lid a complete white
  underlay; no white rectangle covers the surrounding card surface.
- **Deferred image scope:** Recipe-detail hero images, public pages,
  print/download output, and editor previews remain outside this effort.

## Sub-slice briefs

1. [Will not try discovery filter](sub-slices/admin-updates-will-not-try-filter.md)
2. [Desktop tile Enthusiasm](sub-slices/admin-updates-tile-enthusiasm.md)
3. [Will not try tile image treatment](sub-slices/admin-updates-will-not-try-image-treatment.md)
4. [Verdict and Enthusiasm colors](sub-slices/admin-updates-verdict-and-enthusiasm-colors.md)

## Verification

- The Will not try filter, desktop Grid Enthusiasm, image treatment, and
  opinion-color Settings, editor-picklist, and explorer flows pass focused
  Chromium and Fold 6 E2E coverage.
- Find Search and Query Grid opinions pass focused Chromium and Fold 6 E2E
  coverage, including the responsive boundary, mobile behavior, alignment,
  spacing, padding, and overflow assertions. Related Find/publication search
  and filter E2E checks pass on Chromium.
- Opinion colors persist through database export, RPC import, and the
  accessible database-import UI; the UI import and export E2E checks pass on
  Chromium and Fold 6.
- Focused opinion-color, picklist, import, and export unit tests pass (87 tests
  across five files). `npm run typecheck` and the production build pass.
- The Query Starred/Hearted E2E now verifies that result-toolbar **Clear all**
  immediately removes applied Query filters, matching the visual guide. The
  focused test passes on Chromium and Fold 6; the other 18 cases from the
  original focused selection also passed.
- `npm run test:unit` passes: all eight bootstrap tests and all 783 Vitest
  tests across 78 files pass. The five prior failures were stale RPC-name
  expectations in `recipe-save-time-entries.test.tsx`; the test now asserts
  the `save_recipe_with_author` wrapper used by the action, which delegates
  time-entry persistence to `save_recipe_with_time_entries`.
- Biome passes for the changed implementation and test files. The full-repository
  lint still reports diagnostics outside this effort; see the workstream save
  point for the current result.
- Targeted Markdownlint passes on all seven effort, reference, and design
  documents checked after the audit, with no findings.
- The production build was not rerun during this final audit; it passed during
  implementation.
- Local migration, responsive layout, and palette contrast were verified during
  implementation. Hosted migration and physical-device acceptance remain
  outside this local change.

## References

- [First-draft specification](../../first-draft-spec.md)
- [Admin Updates effort assessment](../../admin-updates-effort-assessment.md)
- [Delivery roadmap](../../delivery-roadmap.md), preparation and completion rules
- [Comprehensive reference, recipe metadata](../../comprehensive-reference/01-recipe-card-and-metadata.md)
- [Comprehensive reference, search and filters](../../comprehensive-reference/04-publications-and-search.md)
- [Data model](../../data-model.md)
- [Design philosophy](../../design-philosophy.md)
- [Visual design guide](../../visual-design.md), Find Recipes
- [Decision log](../../decision-log.md)
- [Jonauskaite & Mohr (2025), systematic review of color-emotion research](https://pmc.ncbi.nlm.nih.gov/articles/PMC12325498/)
- [Jonauskaite et al. (2020), cross-national color-emotion study](https://doi.org/10.1177/0956797620948810)
- [Find Recipes implementation](../../../../src/app/recipes/find/page.tsx)
- [Recipe search filter control](../../../../src/app/recipes/recipe-marker-filters.tsx)
- [Recipe explorer data](../../../../src/lib/recipes/data.ts)
- [Recipe search E2E tests](../../../../tests/e2e/recipe-search.spec.ts)
