# Sub-slice: Color Verdict and Enthusiasm values

**Admin Update:** `6b8a6580-856b-4dfd-8a4b-06055d930fc1`

**Status:** Implemented locally. Saved colors appear in recipe-editor
Verdict/Enthusiasm picklists and private explorer labels; focused E2E,
accessibility, typecheck, and changed-source lint checks pass.

## Confirmed follow-up scope

The first implementation added color controls to the Settings manager and
colored active opinion labels in private explorers, but left the Verdict and
Enthusiasm choices in the recipe editor as plain text. The requester clarified
that seeing the colors in the picklists is the point of the feature.

Apply each saved color to the corresponding Verdict and Enthusiasm option
labels in the recipe editor dropdowns and to the selected value in each
trigger. Keep the complete label, existing checkmark, selection state, and
keyboard/touch behavior; do not color State, Food Type, or other picklists.
Retain the private explorer coloring. No data or migration change is needed
because colors are already stored on the account-owned picklist entries.

Acceptance: verify colored option labels and selected trigger text for both
categories, keyboard and pointer selection, full text, contrast against
default/active/selected menu surfaces, unchanged colors for other picklists,
and retained private explorer coloring.

## Outcome and boundaries

Color **Verdict** and **Enthusiasm** values in their recipe-editor picklists and
active private-explorer labels with colors saved on their account-owned
picklist entries. The requester clarified that the original “potential feels”
wording means both fields. This is a per-entry color preference, not a numeric
gradient or a color stored on each recipe.

In Settings, add a color swatch to each Verdict and Enthusiasm row, next to
Merge and before the reorder handle. Activating a swatch opens a dedicated
4-by-4 opinion-color palette; reuse the Instruction Emphasis picker layout and
keyboard/focus behavior, but do not reuse its color choices. Selecting a color
saves that entry independently. Keep the palette within the Settings content
width on narrow screens. The manager currently allocates 132px for three 44px
row actions; allow the added swatch its own 44px target and verify the row and
palette do not overflow at narrow Settings widths. Keep the palette within the
visible viewport, flip it above the swatch when there is not enough room below,
and constrain and scroll it internally when neither side has room for the full
palette.

Render saved colors on the Verdict and Enthusiasm options and selected values
in the recipe editor, and on active Verdict/Enthusiasm labels in private Find
and publication recipe explorers wherever Opinion is shown, including the
desktop Grid tile Enthusiasm added by this effort. Color is supplementary:
keep the full text visible, preserve the existing hierarchy, and do not infer
meaning from color alone. State, Reason, Score, other picklists, public views,
print, and exports remain unchanged.

Do not add per-recipe color fields. Store the selected palette key on the
account's `recipe_picklist_values` row so rename and reorder retain the color.
Merging entries keeps the surviving target entry's color.
New custom Verdict/Enthusiasm entries start at **None** unless the owner assigns
a color.

## Opinion-color palette

Use these 15 named colors plus **None** for a 4-by-4 picker. These are new
opinion-specific colors, not additions to or changes in Instruction Emphasis.
Each color was checked against the app's light paper, card, publication, and
print surfaces; the lowest calculated contrast is 5.55:1, above the 4.5:1
normal-text threshold.

| Palette option | Hex |
| --- | --- |
| Rose | `#8F2D59` |
| Red | `#A52836` |
| Deep Red | `#7F1F2D` |
| Burnt Orange | `#984400` |
| Amber | `#805100` |
| Leaf Green | `#2C653D` |
| Moss | `#4B6023` |
| Teal | `#00665D` |
| Sea Green | `#23634F` |
| Blue | `#285D8A` |
| Indigo | `#3D4E85` |
| Violet | `#684482` |
| Plum | `#752C62` |
| Slate | `#555E68` |
| Charcoal | `#40464E` |
| None | No app-applied color |

## Presets for existing default entries

These are editable starting points, not universal emotional meanings. The
research supports broad tendencies, while several picklist labels describe
cadence or context rather than a basic feeling; those choices are design
judgment. The requester suggested **Burnt Orange** for **Once-a-year-rich**.

| Verdict | Preset color | Rationale |
| --- | --- | --- |
| Favorite | Rose | Love and positive-emotion associations. |
| Delicious | Burnt Orange | Pleasure and positive high-arousal associations. |
| Staple | Leaf Green | Positive, lower-arousal cue; “familiar/reliable” is a design inference. |
| Practice | Blue | A calmer, lower-arousal cue; the label is not itself an emotion. |
| Try again | Sea Green | Renewal/encouragement; a design inference. |
| Occasionally | Indigo | A restrained cue for a cadence label, not a direct emotion match. |
| Specific occasion | Violet | Distinctive/salient cue; purple is associated with empowering emotions. |
| Once-a-year-rich | Burnt Orange | Indulgence/pleasure; requester-suggested preset. |
| So-so | Slate | Muted, low-arousal negative cue; gray is the closer research association. |
| No | Blue | A restrained rejection cue; a design inference. |
| Hell no | Deep Red | Strong rejection; red is associated with high-arousal emotions including anger. |
| MISTAKE | Charcoal | Negative high-arousal cue; a design inference. |

| Enthusiasm | Preset color | Rationale |
| --- | --- | --- |
| Absolutely | Amber | Joy and positive high-arousal associations. |
| Sounds good! | Leaf Green | Positive, lower-arousal association. |
| Try | Burnt Orange | Positive high-arousal cue; a design inference. |
| Specific occasion | Violet | Distinctive/salient cue. |
| Maybe | Teal | Low-intensity cue; uncertainty is a design inference. |
| Eh | Slate | Muted, low-intensity cue. |

Research supports broad tendencies, not an exact mapping for every custom
phrase. A 2025 systematic review of 132 peer-reviewed articles found many-to-many
associations: yellow/orange tended toward positive high-arousal emotions,
blue/green toward positive low-arousal emotions, pink toward positive emotions,
purple toward empowering emotions, gray toward negative low-arousal emotions,
and black toward negative high-arousal emotions. A 2020 study across 30 nations
found shared patterns as well as local differences. Several picklist entries
describe cadence or context rather than a basic feeling, so those assignments
are explicitly design judgment and should be reviewed as presets.

Sources: [Jonauskaite & Mohr (2025), systematic review](https://pmc.ncbi.nlm.nih.gov/articles/PMC12325498/);
[Jonauskaite et al. (2020), cross-national study](https://doi.org/10.1177/0956797620948810).

## Data, migration, and recovery boundaries

- Add a validated opinion-palette key to `recipe_picklist_values`; values
  outside Verdict and Enthusiasm remain uncolored. Apply presets to existing
  default entries without overwriting an owner's existing color choice.
- Account creation must seed the same presets for default entries. Renames and
  reorder preserve the selected color; merge retains the surviving target's
  color; deleting an entry removes its color with the row.
- Preserve the field in owner backup/import. Do not include it in public
  recipe payloads or public copies as a public display preference.
- Color update failures must use the existing picklist conflict/error behavior
  and must not present an unsaved color as persisted.

## Acceptance mapped to tests

- Unit/integration: validate accepted palette keys, category restrictions, and
  rejection of invalid colors; verify update calls use the existing
  account-scoped, revision-checked mutation.
- E2E: verify color swatches appear only for Verdict and Enthusiasm, open the
  shared palette, save independently, preserve focus, and survive reload,
  rename, and reorder. Verify the approved merge behavior and new-value
  default.
- E2E: verify presets on every current default entry for both categories and
  account isolation.
- E2E: verify saved colors appear on active Verdict and Enthusiasm labels in
  private explorer Details/List/Grid where displayed, including the Want to try
  desktop tile; ensure Reason, State, Score, other categories, and public
  surfaces are unchanged.
- Accessibility: preserve visible labels, keyboard selection/focus, and
  contrast against supported surfaces; meaning remains clear without color.
- Verify backup/import round-trip and that public projections/copies do not
  expose the color field.

See the [umbrella effort](../effort-4-difficulty-2-features.md) for shared
filter and image decisions, sources, and acceptance checks.
