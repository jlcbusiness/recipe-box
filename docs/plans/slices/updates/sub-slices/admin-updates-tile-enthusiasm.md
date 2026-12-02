# Sub-slice: Show Want to try Enthusiasm on desktop tiles

**Admin Update:** `d34a8011-d8b2-458a-aabd-c2bd3c130020`

**Status:** Implemented locally; focused Chromium and Fold 6 E2E coverage passes.

## Outcome and boundaries

Show the active Enthusiasm for **Want to try** and Verdict for **Tried** on
private desktop Grid cards, with each opinion's saved color and accessible
category label. On publication Grid, place State and opinion together and
right-align positive time. On Find Search and Query Grid, place publication on
the first metadata line, then State and opinion on the second with time
right-aligned. On desktop and mobile Find cards, shift the publication line
upward by half its line height, centering it between the title and State row,
with or without a photo or active opinion; without a photo, the content block
stays at the top. Show
**Try** in italics for the Want to try State on private Find and publication
Grid cards; preserve the full State label in other views and keep **Tried** in
plain text. Preserve the card's recipe title, publication, State, Total Time,
and marker hierarchy. Do not show an opinion for other States.

This is private, read-only presentation. It does not edit the recipe, modify
picklist values, or add fields to public output, exports, or print.

## Existing pattern and implementation boundary

Grid opinions use the current result page's owner-scoped active-opinion
projection. Find Search and Query share one Grid renderer; reuse the
page-scoped projection for both without broadening public payloads or fetching
unbounded recipe data.

The value is user-managed and can be renamed or extended. Keep its text
available to assistive technology and avoid clipping or horizontal overflow.
The Find-only spacing and padding must not change publication cards or mobile
card content order.

## Acceptance mapped to tests

- E2E: Want to try tiles show active Enthusiasm and Tried tiles show active
  Verdict with saved colors and accessible labels; positive time is
  right-aligned.
- E2E: Find Search and Query put publication on the first metadata line and
  State/opinion on the second, with 13px single-spaced metadata and 8px bottom
  padding.
- E2E: Text-only Find cards receive the same desktop publication offset as
  image cards without reserving an image row; the title remains unobscured,
  publication text is not clipped vertically, and missing opinions do not
  alter the offset. Mobile applies the same 6.5px offset while keeping
  publication text clear of the title. Long publication names retain
  horizontal ellipsis.
- E2E: Find and publication Grid cards show the italicized **Try** label;
  **Tried** remains unitalicized, and the full State label remains in other
  views.
- E2E: Want to try with no Enthusiasm and recipes in other States do not show a
  stale or incorrect Enthusiasm.
- E2E: short values such as **Specific occasion** remain fully visible when the
  card has enough room; long/custom values truncate only when needed, remain
  available accessibly, and do not cause card or page overflow. Confirm the
  current desktop Grid layout and mobile behavior.
- Data-boundary test: the page projection remains owner-scoped and public
  recipe payloads remain unchanged.

See the [umbrella effort](../effort-4-difficulty-2-features.md) for shared
research, references, and confirmed scope.

## Approved publication Grid opinion/time follow-up

The requester approved and implemented extending the publication Grid to show
Verdict on Tried tiles in addition to the existing Want-to-try Enthusiasm. On
desktop publication cards only, place the applicable opinion after State as
`Try ~ Specific occasion` or `Tried ~ Favorite`, and right-align time. Preserve
saved opinion colors and accessible category labels. Missing opinions show no
opinion text; unknown and zero time both omit the duration while retaining
State and any active opinion. The `~` separates State from an active opinion
and is omitted when there is no opinion.

Keep the existing mobile opinion treatment. Find Search and Query now show
both applicable active opinions through the separate follow-up below; List,
Details, and public output remain unchanged. Resolve the active opinion and
color only for the current authorized publication result page; do not use the
broader Details projection.

Acceptance: failing-first E2E coverage verifies desktop order, Tried Verdict
and its color, missing opinions, unknown and zero time, alignment, accessible
category labels, mobile behavior, and publication behavior after the Find-only
layout was added. The publication-specific layout does not inherit Find-only
styles. The publication Grid visual contract reflects this behavior.

## Approved Find/Search Grid metadata follow-up

Apply the active-opinion/time order to the private Find Grid in both Search and
Query. Put the publication title (or `Recipe Tin`) on the first metadata line.
Put State and its active opinion (`Try ~ Specific occasion` or
`Tried ~ Favorite`) on the second line, with positive time right-aligned.
Preserve opinion colors and accessible category labels; omit `~` when no
opinion is active. Continue omitting null and zero time.

Use 13px text with a 1.0 line height and no extra gap between metadata lines.
Reduce Find Grid link bottom padding from 14px to 8px. Keep the existing mobile
behavior that visually hides opinion and its separator. Scope the styles to
Find so the approved publication Grid remains unchanged. On desktop, shift the
publication line up by half its 13px line height on every Find tile, whether
or not it has an image or active opinion. Apply the same offset on mobile to
center the publication between the title and State/opinion row. A missing image
removes only the image row, leaving the title/publication/State block
top-aligned; do not add a blank placeholder row.

Acceptance: failing-first E2E coverage verifies Search and Query, desktop and
mobile line order, Tried Verdict, saved colors, missing opinions, time
alignment/omission, no overflow, 721px/720px/390px behavior, and unchanged
publication Grid, List, Details, photos, and markers. Verify the publication
offset with and without a photo or active opinion, and confirm the text-only
title does not overlap. The visual contract scopes the two-line
presentation and spacing to Find Grid and preserves publication Grid's
separate layout.
