# Slice: Show tags in private desktop recipe Lists

Status: Implemented locally. Focused Chromium and Fold 6 E2E checks pass.

## Outcome

Show assigned recipe tags in every private desktop recipe **List** view. Keep tags private and do not expose them in
public/shared recipe data.

## Scope and existing pattern

The current recipe List modes are:

- The simple List in a publication's recipe explorer at `/publications/[id]`.
- The simple List in Find Recipes at `/recipes/find`.

The Library's List is a list of publications, not recipes. Details tables, Grid views, mobile List layouts, and public
recipe pages are not included. Both recipe simple Lists currently place the recipe link opposite rating/star/heart
signals. Use the existing alphabetized tag-chip styling and preserve the marker signals.

The current explorer-column data helper loads recipe tag assignments, but its callers use it for Details views. Reuse an
owner-scoped tag-data path for both List views without loading unrelated Details values.

## Display and responsive behavior

- Show tag names as compact text chips in the primary desktop row, right-aligned
  immediately before any rating, Star, or Heart signals. Keep the recipe link at
  the left; each chip must be no taller than the title text. The chip group may
  wrap when needed, with the text visually centered inside each chip and equal
  visible padding above and below tagged rows.
- Use the existing shared tag color treatment; text remains readable and color is decorative, not the only distinction.
- Omit the tag line when a recipe has no assigned tags.
- Show chips only at desktop widths of 721px and above. Keep the existing mobile List rows unchanged at 720px and below;
  the app's explorer styles use the 720px/721px responsive boundary.
- Check both sides of that boundary (720px and 721px), plus a wider desktop width where multiple chips can wrap.
- Preserve semantic links, row ordering, keyboard navigation, focus, and pointer behavior. Tags are not new links or controls.

## Data, privacy, and failure behavior

- Read only tags assigned to the current account's recipes, using the existing authenticated owner boundary and
  account-scoped tag relations.
- A query failure must follow the repository's normal explicit error path; do not silently render a successful-looking
  empty tag list.
- Keep tags out of the public recipe projection, public pages, print/download output, and saved public-copy payload.
- No tag assignment changes are made from List view; edits continue through existing recipe editor save behavior.

## Automated acceptance tests

- In each private desktop List mode, show the assigned alphabetized tag text and
  existing rating/star/heart signals. Verify tags are right-aligned directly
  before the signals, each chip is no taller than the recipe title text, and
  the text is visually centered inside each chip with balanced visible padding
  around tagged rows.
- Show no tag row for untagged recipes; preserve current name order and navigation.
- Confirm List data uses the signed-in account's assignments and does not show another account's tags.
- Confirm tags remain absent from public/shared output, Details/Grid behavior is unchanged, and mobile List rows remain unchanged.
- Check layout at 720px, 721px, and a wider desktop width, including long names/multiple chips, no horizontal overflow,
  keyboard links, and axe results.

## References and follow-up

- [Tag and assignment contract](../../build/14d-tags-and-assignment.md)
- [Publication recipe explorer](../../../../../src/app/publications/%5Bid%5D/recipe-explorer.tsx)
- [Find Recipes page](../../../../../src/app/recipes/find/page.tsx)
- [Recipe explorer data](../../../../../src/lib/recipes/data.ts)
- [Visual design guide](../../../visual-design.md), private tag chips and public tag exclusion
- [Recipe metadata reference](../../../comprehensive-reference/01-recipe-card-and-metadata.md)
- The visual guide and comprehensive reference now document the verified behavior.

## Verification

- The focused E2E test passed in Chromium and Fold 6 for Find and publication
  recipe Lists. It verifies tag text, untagged rows, the 720px/721px boundary,
  12px spacing before marker signals, chip height no greater than the title,
  wrapping at 900px, no horizontal overflow, public exclusion, and axe results.
- The live desktop publication List was visually inspected: chips sit on the
  title row and remain smaller than the recipe title. The 900px E2E layout
  checks multi-row wrapping without horizontal overflow.
- Targeted Biome checks on the changed tag source files passed. The broader
  selected check still reports a pre-existing formatting diagnostic at
  `tests/e2e/tags.spec.ts:511` and existing CSS warnings in
  `src/app/styles/publication-detail.css`.
