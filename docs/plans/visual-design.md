# Recipe Box Visual Design Guide

## Table of Contents

- [Recipe Box Visual Design Guide](#recipe-box-visual-design-guide)
  - [Table of Contents](#table-of-contents)
  - [Quick Links](#quick-links)
  - [Purpose](#purpose)
  - [Recipe Metadata Entry (Slice 4)](#recipe-metadata-entry-slice-4)
    - [Guiding concepts](#guiding-concepts)
    - [Picklist behavior](#picklist-behavior)
  - [Recipe Relationships and References (Slice 11)](#recipe-relationships-and-references-slice-11)
    - [Serves and times](#serves-and-times)
    - [Recipe list, detail, and headings](#recipe-list-detail-and-headings)
    - [Private breadcrumbs (DLC 46)](#private-breadcrumbs-dlc-46)
    - [Account menu](#account-menu)
    - [App admin and Updates (DLC 28 / DLC 34 / DLC 40)](#app-admin-and-updates-dlc-28--dlc-34--dlc-40)
  - [Settings (Slice 14A)](#settings-slice-14a)
    - [Current implementation](#current-implementation)
  - [Settings (Slice 14B)](#settings-slice-14b)
    - [Current implementation](#current-implementation-1)
  - [Settings (Slice 14C)](#settings-slice-14c)
    - [Current implementation](#current-implementation-2)
  - [Settings (Slice 14D)](#settings-slice-14d)
    - [Design contract](#design-contract)
  - [Trusted Densities (Slice 15)](#trusted-densities-slice-15)
    - [Settings and editor behavior](#settings-and-editor-behavior)
  - [Nutrition (DLC 12)](#nutrition-dlc-12)
    - [Settings and recipe editor behavior](#settings-and-recipe-editor-behavior)
  - [App data: Export and Import (Slices 20 and 21B; DLC 34)](#app-data-export-and-import-slices-20-and-21b-dlc-34)
  - [Desktop](#desktop)
    - [Current implementation](#current-implementation-3)
    - [Product direction](#product-direction)
    - [Library Explorer (current implementation)](#library-explorer-current-implementation)
  - [Mobile](#mobile)
    - [Current implementation](#current-implementation-4)
    - [Planned direction](#planned-direction)
  - [Ingredient Presentation](#ingredient-presentation)
    - [Current implementation](#current-implementation-5)
    - [Current implementation (DLC 05)](#current-implementation-dlc-05)
    - [Trash and baseline print (Slice 8 current implementation)](#trash-and-baseline-print-slice-8-current-implementation)
  - [Public Recipe View (Slice 22 current implementation)](#public-recipe-view-slice-22-current-implementation)
  - [History (Slice 23 current implementation)](#history-slice-23-current-implementation)
  - [Install and Offline (Slice 24)](#install-and-offline-slice-24)
  - [Publication Editing](#publication-editing)
  - [Publication Cover Fallbacks](#publication-cover-fallbacks)
  - [Find Recipes (Slice 17)](#find-recipes-slice-17)
  - [Accessibility And Interaction](#accessibility-and-interaction)
  - [Required Future Detail](#required-future-detail)

## Quick Links

- [First-draft specification](first-draft-spec.md) for product scope and behavior.
- [Design philosophy](design-philosophy.md) for durable product and interaction
  direction.
- [Data model](data-model.md) for entities and relationships.
- [Decision log](decision-log.md) for accepted choices and rationale.
- [Delivery roadmap](delivery-roadmap.md) for slice order and progress.
- [Comprehensive reference](comprehensive-reference.md) for full requirements;
  relevant sections: [metadata](comprehensive-reference/01-recipe-card-and-metadata.md#24-recipe-metadata-entry-presentation),
  [ingredient presentation](comprehensive-reference/02-ingredients-and-presentation.md#4-ingredient-presentation-and-sorting),
  [recipe relationships](comprehensive-reference/03-instructions-and-links.md#52-recipe-to-recipe-links-pairs-with),
  [references](comprehensive-reference/03-instructions-and-links.md#53-references-section),
  [publications](comprehensive-reference/04-publications-and-search.md#6-publications-magazine-handling-and-the-recipe-tin),
  [queries](comprehensive-reference/04-publications-and-search.md#7-queries-search-and-library-explorer), and
  [accessibility](comprehensive-reference/08-interaction-and-accessibility.md#13-interaction-keyboard-first-design-and-accessibility).
- [Slice 17: Find recipes](slices/build/17-find-recipes.md) for search and explorer
  behavior.

## Purpose

This document records verified screen-specific visual and interaction contracts
as delivery slices ship. The [design philosophy](design-philosophy.md) is the
durable authority for product character, visual language, hierarchy,
interaction, and responsive composition. Design proceeds with each slice:
define the screen hierarchy and behavior, implement a testable first pass, then
refine it against the running desktop and mobile UI. Create a wireframe or
clickable prototype when the layout is not yet clear; it is not a separate phase
that blocks routine iteration.

When a requested interaction is unfamiliar or its expected behavior is
underspecified, investigate established patterns in comparable products before
choosing an interaction. Summarize relevant conventions and trade-offs briefly,
then follow the design philosophy and the user's explicit direction; precedent
informs a design but does not override either.

Each UI behavior and state must be automatable. Before production UI code is
written, define focused automated tests for its acceptance behavior, including
keyboard and assistive-technology-relevant semantics; screenshots and manual
review support those tests but do not replace them.

This guide records both implemented UI and future product direction. Sections
marked **Current implementation** describe behavior present in the app; sections
marked **Planned direction** are aspirational and are not claims about shipped
screens. Treat a slice as current after implementation and validation.

## Recipe Metadata Entry (Slice 4)

Recipe forms use content-sized controls and wrapping rows rather than a tiled
grid. Fields should be only as wide as their content requires, with longer
text fields capped to a readable line length. Keep about 4px vertical and 7px
horizontal control padding on desktop; do not add large gaps between compact
time fields.

The desktop ingredient editor table should size to its content, up to the
available editor width, rather than distributing unused viewport width among
columns. It must reserve enough width for Amount controls and keep Divide
compact, while allowing common unit-bearing portion pairs such as `¾ tsp`,
`1 TBSP`, and `0.03 cup` to stay on one line when they fit. Do not allocate so
much space to Divide that measurement values or their units are clipped. When
entered, the complete Divide input, unit, separator, and read-only remainder
stay left-aligned inside the Divide cell with 0.5mm internal gaps; remainder
text must not intrude into Alternative / note. At wide desktop widths, keep
the gaps on either side of Preparation balanced by allocating unused width to
Alternative / note rather than leaving it after the last Amount control.
Keep at least a 1mm gap between the desktop Type picker and the first Amount
field and keep the gap at no more than 9px, with the controls remaining on one
line at 901px. When Size controls are present, keep a 3mm gap between them and
the visible Preparation input. At desktop widths from 761px through 1199px,
give Divide enough additional width for common remainder pairs by modestly
reducing Preparation and Alternative / note, without crossing into adjacent
columns. Place Size controls below Preparation so its input remains usable; at
1200px and wider, keep the controls inline when they fit. Through 1299px,
reserve extra Divide width for common decimal remainders by modestly reducing
Alternative / note. When one ingredient set remains, hide its editor heading
and title-edit affordance without changing the stored label; show them again
for multiple sets.

Edit-form metadata and time controls keep compact row spacing as they wrap.
View-mode metadata uses consistent 11px vertical spacing between wrapped rows
and full-width metadata groups.

The recipe Author field uses the standard labeled text-input pattern. Show the
current publication-derived default or **Unknown author** as the actual field
value in a lighter style that remains distinct from an override (at least a
3:1 contrast ratio between the text colors) and retains at least 4.5:1 contrast
against the field background. Include a visible hint identifying the source. Recipe
Tin starts at **Unknown author** and offers an unchecked **By `<username>`**
checkbox only when the account has a public username; toggling it fills or
restores the default. For Site and Magazine recipes, place Author beside
Publication. For Site recipes above 640px, float the default hint beneath
Author so it does not increase the row height; align the URL row beneath
Publication and keep its top and bottom gaps equal. At 640px and below, return
the hint to the flow and stack the fields in reading order. Magazine Citation
and URL share the row below. Retain a 12px horizontal gap between fields sharing
a row. Clearing the Author field and leaving it restores the current default;
do not add a separate reset action. Keep the helper and field usable without
horizontal overflow on narrow screens.

### Guiding concepts

- **Text-fit, not equal-width:** Single-choice selects fit their longest option.
  Rating is not an edit-form selector; its private detail button uses a compact
  anchored choice menu. Metadata and time controls flow left to right and wrap
  when the viewport runs out of room.
- **A choice is not text selection:** Recipe multi-picklists use the dedicated
  `MultiPicklist` module and open a compact dropdown. Options are toggle buttons,
  not checkboxes or selectable text. One single- or multi-picklist menu is open
  at a time; Escape closes it and returns focus to the trigger.
- **State is explicit:** Name occupies the first row. State defaults to Want to
  try; Want to try shows Enthusiasm, Tried shows Verdict, Will not try shows
  Reason, and When needed has no response field. The active response or
  Occasion Details field shares the next row with State, followed by Serves and
  the paired Makes controls under one heading.
  Tried recipes show Verdict in the editor. Rating is changed only from its
  private detail toolbar control, immediately after Heart and before Share.
  Classification values are selected as typed tags in the Tags group rather
  than in separate metadata fields. Equipment follows Makes on the State row.
- **Time is deliberate:** Time entries use compact minute-expression inputs and
  the ingredient/preparation suggestion pattern for Time Type. Focus opens the
  full managed list; typing narrows suggestions, and an explicit Add suggestion
  creates a new type. Show one Minutes/Time Type header above the ordered rows,
  not repeated visible labels on each row. Each row has a leading drag grip for
  pointer/touch and Ctrl+Arrow keyboard reordering, plus a remove action. A
  Remove actions sit beside their Time Type fields at every viewport.
  Vertically center the minute and Time Type controls in each row.
  A minute field is no wider than three digits plus padding; Time Type fields are
  content-sized to the longest available type. The read-only Total label is
  left-aligned, and its grouped integer value shares the minute fields' column
  and width. The “Times (min)” heading supplies the unit, so the editor total
  shows `0` when no rows exist. A full-width italic “add time” row appends
  another entry. In the Time Type field, the first Enter selects the active
  suggestion; the next Enter commits a valid type, appends one blank row, and
  focuses its Minutes input. Tab and blur commit without adding a row.
- **Group view times:** Put Total Time first in the private and public time
  breakdowns, followed by non-zero entries in saved order. On mobile, give it a
  full-width row above the entries. On desktop, separate it from the entries
  with a fixed vertical rule. Keep the mobile subsection divider and 18px navy
  small-caps “Time Breakdown” title; entry labels remain muted.

### Picklist behavior

State, Verdict, and Enthusiasm controls use custom anchored dropdowns with the
same trigger height as multi-picklists. Menus open below and align to their own
trigger on desktop and mobile. Recipe Tags use one shared tag-selection
control for ordinary tags and the Food Type, Meal Type, and Cuisine sets.
Set-specific Add buttons use their set's faded fill and dashed border and open
an anchored, searchable, scrollable list. The overlay stays within the
viewport and nearest dialog; it opens on the side with more room and scrolls
its options when needed. Selected tags are hidden from that record's set
options until removed, and cannot be assigned a second time through another
picker. Publication create/edit forms use the same control in ordinary-tag
only mode: they omit the set-specific Add buttons and do not suggest typed-set
tags in generic search. Any existing typed assignments remain visible and
removable in the editor. Selecting an existing tag stages the assignment until
Save; adding a new catalog value is explicit and takes effect immediately.
Escape or closing the picker discards only the search query, not staged
assignments.
Equipment uses the recipe-specific `MultiPicklist` module and a narrow trigger
whose width is reserved for the longest option including its checkmark, so
selecting or clearing an option cannot resize it. Standard triggers and menus
fit the longest entry plus 1mm, then add only required indicator and
border/padding space. Shared menu portals stay within the nearest dialog or
`main` landmark, falling back to `body` only when neither exists. The popup
lists options vertically in configured order.
A selected option shows a checkmark and bold text on a pale green background;
color is supplementary to the checkmark, never the only selection signal.
Verdict and Enthusiasm options use their account-owned opinion color for the
label in both the menu and selected trigger, while retaining the checkmark and
selection background. The picker does not display native checkboxes or blue
text-selection highlighting. Multi-select groups use fieldset/legend
semantics and options expose their pressed state.
Settings palettes for Verdict and Enthusiasm swatches stay within the visible
viewport: open above the row when there is not enough room below, and constrain
and scroll internally when neither side can fit the full palette.
The tag picker filters its available options as a person types. A set value
must be added through its set control; a same-name tag in another category
cannot be silently reassigned, and the picker explains the conflict. Creating
a catalog value and assigning a tag are separate actions: the new catalog
value persists immediately, while recipe or publication assignments remain
draft-only until Save.
Single- and multi-picklist labels share the same 13px bold typography. Trigger
text stays regular-weight whether selected or not, so neither control type
looks heavier by default.

Recipe metadata inputs, single- and multi-picklist triggers, Serves, both Makes
controls, Reason, and Occasion Details remain 36px high on desktop and mobile,
matching Name and Publication. Multi-picklist options have a 30px minimum on desktop and 36px on
mobile. Keep time-entry controls compact; larger hit areas belong to distinct
actions, not these recipe-entry controls.

The visible single-choice prompt for Enthusiasm is “What am I feeling?” while
the field label remains “Enthusiasm.” Verdict order places Specific occasion
immediately before Once-a-year-rich and So-so. Reason is a single-line field.

## Recipe Relationships and References (Slice 11)

- In private recipe detail, stack Notes, Used in, Pairs With, and References
  together in that order. When Nutrition Per Serving is present, place it in a
  left column up to 340px wide and the supporting stack in the flexible right
  column on desktop (761px+). Without Nutrition, the supporting stack uses the
  full width. On mobile, keep Notes, Used in, and Pairs With before Nutrition,
  then place References last. When Nutrition is absent, References remains last
  in the supporting stack. Keep the visible and screen-reader reading order
  aligned. Omit optional relationship sections when empty.
- On desktop edit, the Recipe Name field remains 3 inches wide while its text
  fits, then grows with the text and keeps about 4px of trailing space. Retain
  the full-row Name field on mobile.
- A selected Pairs With recipe appears in edit mode as a normalized `#slug`
  token, such as `#roast-chicken`. The saved display text and view-mode link
  label remain the readable recipe name.
- The desktop Pairs With input has a 3-inch minimum and a 50% row maximum. The
  desktop Reference field has a 3-inch minimum and a 50% row maximum; its Type
  column fits the picker. External URL references stack the required URL and
  optional manual label in the Reference field, with a short hint explaining
  that a blank label uses the page title or URL fallback.
- On mobile, the Reference Type column fits the picker instead of reserving a
  wider empty track. The field begins after the normal grid gap.

### Serves and times

Serves is one optional positive integer. The Makes group has one heading over a
positive numeric quantity and free-text thing input; its values are either both
present or both blank. Equipment follows Makes on the State row. Center the
numeric text and label text for Serves, Makes quantity, and time fields. Serves
and Makes controls are 36px high on desktop and mobile, matching the recipe
picklist triggers. Keep the Makes quantity and thing inputs on one line at every
viewport: size quantity for two digits and let the thing input fill the remaining
width under the shared heading.
Times are grouped under “Times (min)” in full-width, compact rows. Show one
Minutes/Time Type header above the entries. Each entry has a leading drag grip,
minute expression, searchable Time Type suggestions, and remove action beside
the Time Type field at every viewport; vertically center both fields within
each row.
Focusing the type opens its full list; typing filters predictions, and selecting
an explicit Add suggestion creates a managed type. Keep minute fields no wider
than three digits plus padding and size Time Type fields to the longest available
type. Align the read-only Total label to the left and its value with the minute
column at the same width. Dragging reorders rows smoothly; Ctrl+ArrowUp/Down
supports keyboard reordering. A full-width italic “add time” row appends an
entry. Total is read-only and shows the derived sum. Keep one right-aligned Save
action immediately after Instructions and before the Time section; do not repeat
the action in the Total row.
Serves and time values use comma grouping for thousands; time expressions use
exact arithmetic before normalizing to a whole-minute value on blur. Formula-
enabled numeric fields use text entry and the standard mobile text keyboard,
without app-provided operator controls. Show invalid expressions in place and
block the affected save or apply action. Hide numeric spinner controls; values
are entered by typing. The
single-line Reason input remains 36px high, matching
adjacent recipe fields.

### Recipe list, detail, and headings

Recipe explorer columns are configurable. Food Type, Meal Type, and Cuisine
are assigned tags, not separate metadata columns; they can be shown through
the Tags column. Mobile follows the existing responsive explorer behavior.
Private recipe and publication Details tables render the Tags column as chips,
not comma-separated text. Simple List rows also show assigned tag chips. In
every visible assigned-tag list, typed tags appear in Cuisine, Food Type, Meal
Type order, omitting unset types, followed by ordinary tags; preserve the
existing relative order within each type. All tag chips are pill-shaped;
ordinary chips are borderless, while typed tags retain their set colors and
dashed, dotted, or solid border patterns.
Food Type is dashed, Meal Type is dotted, and Cuisine is solid. Typed-tag chip
borders are 2px wide so the set distinctions remain visible against the pastel
fills. Public views omit those private tags. Rating and active custom marker
stamps are available through the
existing list-column preferences. The Star
and Heart columns are visible by default in each recipe-list explorer, but
owners can independently hide or show them; saved visibility choices override
the default for that account and explorer context. Active stamps align at the
right of List rows; inactive markers leave the cell empty. Grid cards place
active custom stamps and an available numeric Rating in one opaque, card-colored
pill at the top-right, with the Rating below the stamps. The complete marker and
Rating stack is vertically centered in a card-colored pill sized to its contents:
a single Rating or marker forms a 32px circle, and additional signals extend the
pill vertically with equal visual spacing between signals. On mobile, the list
shows Name and Opinion with compact
Rating and active marker indicators. In mobile Details views, active Star and
Heart stamps share the recipe-title row at the right; Search and Query also
show the numeric Rating beside those stamps without a visible label. Center the
Rating and stamps vertically on the title, with equal visual spacing between
the Rating and Star and between Star and Heart, optically raising the marker
glyphs as needed; the remaining metadata continues below. Negative numeric
Ratings use red as a supplementary cue wherever they appear in private
detail, List, and Grid views.
On private Find and publication Grid cards, show **Try** in italics for the
Want to try State. This shorter label gives the metadata more room and
distinguishes it from the plain **Tried** label; other views retain the full
State text. On publication Grid, show the active opinion after State on the
left and right-align positive total time. On private Find Search and Query
Grid cards, place the publication name on the first metadata line, then State
and its active opinion on the second line with positive time right-aligned.
At desktop and mobile widths, shift the publication line upward by half its
13px line height on all Find cards, centering it between the title and
State/opinion row with or without a photo or active opinion. A text-only card
keeps its content block at the top; do not reserve an empty image row. Keep
publication text fully visible vertically while retaining horizontal ellipsis
for long names.
Show Enthusiasm only for Want to try and Verdict only for Tried; retain saved
opinion colors and accessible category labels, and omit the `~` when there is
no opinion. Keep opinions and their `~` visually hidden on mobile while
leaving State and time visible. Find metadata uses 13px text, 1.0 line height,
and no gap between its lines; Find cards have 8px bottom padding. Keep these
Find-only layout changes from affecting publication Grid, List, or Details.
On private Find and publication Grid cards, set a Will not try recipe's photo
image to 55% opacity so it blends with the card's white or pale-green
background, then place a separate 45% white overlay over the framed image.
Show the shared tomato pot-with-red-X icon above it. Give the pot body an
opaque white fill and draw a full white underlay across the complete pot
outline, including the lid, before its dark outline and full-opacity red X. Use
the same icon artwork as the Made-unavailable indicator and the Will not try
exclusion toggle. Preserve the image alpha so transparent contain margins
remain transparent around portrait, landscape, and cropped photos. Keep the
marker decorative and non-interactive; the visible State metadata remains the
text-based cue. Do not render the treatment for other States or cards without
photos.
When the recipe editor's Verdict and Enthusiasm picklists or a private explorer
Opinion label displays a value, apply its optional account-owned picklist color
as a supplementary cue. Keep the complete text visible and do not color State,
Reason, or Score.
Rating remains numeric in list and grid displays. Long titles truncate
with an ellipsis before the stamps, with at least 8px of trailing space after
the rightmost stamp. In simple List rows, show a Rating as its number only while
retaining a visually hidden “Rating” label for assistive technology. Keep the
title link shrinkable and truncate it before the non-shrinking score and marker
group, without horizontal page overflow. In mobile Details, show Rating only
beside the title-side markers; do not duplicate it in a metadata cell.
On narrow desktop recipe details, let the featured image shrink only as needed
to keep the action bar within the available heading width.
Private recipe details show the resolved Author as a muted `By {author}` line
directly beneath the title. In both private and public bylines, render the
fallback as `By unknown author`; keep **Unknown author** in the editable field
and default data. On desktop, keep the action bar to the right of the
title when the title and toolbar fit in the available heading width; determine
fit from their rendered widths rather than a fixed title-length assumption.
Place breadcrumbs above and tags below the title. Stack the actions below the
title/byline when they do not fit, and place **Last made** below all toolbar
controls in that stacked layout. Keep the existing narrow-screen action layout.
Recipe detail uses a distinct view order and omits Verdict, Enthusiasm, Reason,
and Occasion Details, except that a **Will not try** recipe shows State and
Reason together. Food Type, Meal Type, and Cuisine are tags, shown with other
private tags rather than as metadata fields. Keep all other fields in their
existing order. Its Tried-only Rating toolbar control replaces
the standalone on-screen value; eligible private print retains the numeric
Rating. With **Include private-only details** enabled, private Print and
standalone HTML retain State and its applicable response (Enthusiasm, Verdict,
or Reason), plus Occasion Details when present; preserve the existing
preference gating. Offline detail snapshots match private detail, including
the **Will not try** exception. Public detail, print, and standalone HTML
continue to omit private tags through their allow-listed payloads.
This reduced-metadata detail composition is an interim posture; DLC 49 will
shift the private detail experience by adding the Made control, count, and
last-made information.
When saved `prep_ahead_markdown` is non-empty, show a compact **Pre-recipe Prep**
indicator beside the title and a bordered callout at the top of the instruction
column, before numbered steps. Give the callout a visible **Pre-recipe Prep**
heading and decorative icon in the tomato-red color; it must not rely on color
alone. In the editor, put Pre-recipe Prep in its own red-labeled section above
Instructions and reuse the standard compact, auto-growing instruction row
without its step number or reorder controls.
Support ingredient references and marked duration emphasis; duration markers
do not contribute to Total Time. Keep it separate from Notes, do not interpret
photo or temperature markers, and let the callout wrap within the reader column
on mobile.
Display Equipment labels in lowercase in private and public recipe reading,
print, and standalone recipe output without changing shared catalog or editor
labels.
Total Time leads the separate time breakdown instead of appearing in metadata.
Center the fixed vertical rule in the gap between Total Time and the first time
entry; omit it when there are no time entries.
The Makes heading labels its value, so show only the quantity and authored thing
in the value. The public title has no separate
Makes heading and retains the inline label. Private recipe detail places alphabetized tag chips beneath the heading,
with a compact action toolbar below. The toolbar orders immediate Star and
Heart stamp toggles, the Tried-only Rating action, then the Made action before
share and privacy controls, **Page Settings**,
**Print & Download**, Export, Duplicate, and Edit. Page Settings uses the
filled treatment of Print & Download; Duplicate uses the outlined treatment of
Edit. Star and Heart are independent of State. Duplicate sits immediately
before Edit.
Made uses a stew-pot glyph with the exact count centered over the pot body, not
the full glyph, in a 36px-tall action frame that widens as needed to fit every
digit. On desktop, it follows Rating when present and precedes Share. On mobile,
it follows Heart and precedes Rating when present; keep a 48px hit area as the
frame widens.
Align the visible bottom edge of the pot with the bottom edge of the Heart
control's outer border; shift the Made visuals together without moving its
trigger or reducing the 48px hit area.
Use the Star/Heart outline treatment with the jaunty lid open when the recipe
has not been marked Made that local day. After the first successful mark,
close the lid, fill the pot brown, show the count in white for contrast, and
disable the action for the rest of that day; automatically return it to the
outlined, open-lid, enabled state at the next local day boundary, even if the
detail page stays open. Keep the count visible in both available daily states.
When State is **Will not try**, cross the pot out with a red `✘` glyph no larger
than the pot, aligned to the full pot icon bounds with a 3px downward offset,
and show no count or latest date/time.
This is a state cue, not an available action; preserve the accessible
disabled-state and Reason information, and do not rely on color alone. Do not
clear the stored Made values; show them again if State returns to Tried.
While State is **Want to try** or **When needed**, show a count of zero and no
Last Made date, regardless of preserved values. Keep those values until the
first successful Made tap, which changes State to Tried and resets the count
to one and the timestamp to now. If State returns to Tried before that tap,
show the preserved values again.
Otherwise, show the latest date and time in the current device timezone as
visible, unobtrusive italic text right-aligned immediately above the action
toolbar; do not make a tooltip the only source. Reserve its space so the toolbar
does not shift when the first mark adds the date. Place the Made action status
message below the toolbar with the same gap as the Last Made line above it. On
mobile, right-align it across the toolbar width and leave enough space before
the recipe photos to prevent overlap.
Keep Made unavailable while State is Will not try and expose that restriction
to assistive technology.
Changing State to Tried in the editor initializes a zero Made count to one;
it does not increment a positive count. Existing Tried recipes always show a
count of at least one. When an older recipe has no recoverable last-made date,
show that the date is unknown rather than implying it was never made.
At desktop widths, keep the title alongside the action toolbar only when the
title can retain at least as much width as the toolbar; otherwise wrap the
toolbar below the title. Keep visible gaps 16px edge-to-edge between adjacent
Star, Heart, optional Rating, and Made glyphs. From Made to Share, measure
16px from the pot outline to the Share button's outer border. Preserve the
existing control frames, including Made's ability to widen for a multi-digit
count, and retain the existing mobile spacing.
The custom stamp itself is the immediate, keyboard-operable toggle. On desktop,
keep it visually unraised: its off state is a clearly discernible muted outline,
and its on state uses its warm-gold or rose fill inside the outline without a
tinted button background. On mobile, give each toggle a marker-color outline so
it reads as a button; active toggles use the same faint accent fill and filled
icon as the marker filters. Hover uses a paler fill; after activation, suppress
hover until the pointer leaves so the on/off state remains visible. Use a
darker contrast-safe outline; gold alone is not sufficiently contrasting on
either paper surface. Accessible names and pressed states describe the action
and state, with visible focus and no reliance on color alone. Neither marker is
shown on public recipe pages.
Keep the desktop actions compact rather than pushing them to the far edge. On
mobile, use even 4px gaps between the six first-row actions and keep Can Link
60px wide, with equal spacing around its label and switch. Put Page Settings
before Edit in the first row. On the second row, order the controls Star, Heart,
Made when available, then Rating when available. Keep Duplicate in the far-right
column, aligned with Edit. Retain the toolbar when the recipe has no tags.
The Duplicate dialog gives Name and Publication bold labels above full-width
controls, each within its own bordered field area with clear spacing.
Give the line vertical margins matching the action spacing. Show marker error
feedback below the action row, but do not show pending or success notices.
Marker stamps have no visible word labels or word-based tooltips.
At 640px and below, the output trigger uses a Download icon and the accessible
name and tooltip `Download`; it continues to open the same Print, HTML, PNG,
and PDF menu. Wider layouts retain the printer icon and `Print & Download`
name.
Private recipe Export and Print & Download use one shared feedback area beneath
the action toolbar; public recipe output uses the same area beneath its
controls. Output progress is nonblocking and dismissible; clicking outside
hides its notice without stopping generation. Success and cancellation notices
auto-dismiss after five seconds, while recoverable errors remain until
dismissed. Public Print automatically opens the print dialog when its document
is ready, matching private Print. The shared area stays within the viewport at
narrow mobile widths.
Recipe Export keeps its existing retryable status behavior.
Icon buttons are 36px square; on mobile, their hit areas expand to 48px without
changing their visible size. On mobile, keep the privacy switch 72px wide in
both Linkable and Private states. Show the two-line label `Can` / `Link` when
Linkable and keep the `Private` label visible when private. Wrap the toolbar
without horizontal overflow at narrow viewports. Publication identity belongs
in the private recipe-detail breadcrumb, not duplicated in the attribution.
The Recipe Tin is a Library entry, not a separate navigation destination.
On mobile recipe detail, Download and Page Settings menus open centered below
the action toolbar and remain within the viewport.
Recipe titles and major detail section headings use 16pt (about 21.33px). The
mobile Times subsection title is 18px navy small caps. The desktop Recipe Tin
list content is up to about 1172px wide. The private photo/metadata summary
and Ingredients/Instructions share the full main-content width and its outer
gutters; do not add another centered inset to the summary or reader. On desktop,
place the title and attribution beside the actions in the column beside the
gallery, with tags below that row when present. Keep the metadata divider 8px
below the title/action/tag group. On mobile, keep the title group before the
gallery, then details and reading content.

### Private breadcrumbs (DLC 46)

Show a breadcrumb on a private page only when its parent is not directly
reachable from navigation. Start at the nearest direct navigation destination
and link each ancestor to its actual route. Omit the final path item when it
duplicates the page title; otherwise identify the current page without linking
it to itself. Use a labeled navigation landmark and ordered list; hide
decorative separators from assistive technology. Keep the path left-aligned
with the page title, with roughly one line of visual spacing between them.
Keep it visible on keyboard focus and wrapping without page-level horizontal
overflow. Separate each leg with `>` in the same color as the ancestor links.
Mobile ancestor links have at least 48px hit areas.
On Add Recipe, replace the
generic collection eyebrow with the breadcrumb, align it with the page title,
and keep it slightly closer to the heading. The adjacent heading already names
the current page.
On private recipe detail, align the bottom of the action controls with the
bottom of the title text when the rendered title and controls fit; otherwise,
stack the controls after the heading content without shrinking or wrapping the
title beside them.
Keep inline Last made out of layout flow so it cannot separate the title from
the byline; keep the byline close beneath the title rather than letting the
inline controls' row height create extra space. When stacked, place Last made
below all controls. Put the byline and source URL on full-width rows beneath the
title/action row so the URL can use the full header width. In photo layouts,
place Recipe details in a full-width row below the photo and heading, aligned
to the same left edge as the recipe reader.

Do not show breadcrumbs on public pages, direct destinations (Library, Find,
Trash, Help, Settings, or Account-menu pages), or Settings tab changes. A
publication detail page is directly below Library and needs no breadcrumb;
its history page can show `Library → Publication → History`. Recipe detail,
edit, and history use the assigned publication and recipe ancestry. Contextual
Add Recipe retains the publication it was opened from; the unscoped route uses
Recipe Tin as its publication context.

### Account menu

Account preferences are managed from Settings, not from a persistent navigation
shortcut. The Account menu keeps the account email and Sign out action and adds
**Username** and **App data** links to their own authenticated pages. Do not
embed either workflow in the dropdown. Admins do not get an Administration
link there.

Settings retains the existing Preferences and Recipe data tabs for all
signed-in users. The former Account & data tab is removed. Admins additionally
see **App admin** and **Updates** tabs; non-admins see neither tab nor its
content. Each tab retains full-width, unframed sections rather than a compact
menu panel or card. Follow [DLC 34](slices/updates/dlc/dlc-34-account-and-admin-settings.md)
for section assignment, URL state, and access behavior. Preserve the existing
tab keyboard interaction, visible focus, and direct section divider. All four
labels must fit on mobile without horizontal overflow, and tab hit areas remain
at least 48px high. Do not add empty placeholder sections or duplicate
preference forms.

The Personal preferences section contains labeled Volume, Weight, Temperature,
and View controls using the shared portal `Picklist`, with stable,
content-sized triggers and the existing save action and status. A mobile-only
Hand control reverses compact navigation order for Right. Keep the mobile
spacing between preference groups and between the Hand label and buttons at
16px, matching the unit-row rhythm; preserve the first group's existing offset.
The private navigation keeps Settings, Trash, Help, and Account. On desktop,
place Settings after Trash and before Account in the pinned sidebar; Help
follows Search in the main navigation. On mobile, show icon-only navigation
controls. Keep Help at the far left regardless of hand preference, using a
question-mark glyph inside its existing circular hit target. The remaining
controls follow the selected hand preference. Keep all navigation icons within
the viewport, with a navigation strip using the active theme's `--leaf` color
at 50% opacity over the page and white circular icon controls.
Give each icon control a descriptive accessible name and tooltip.

Internal private-shell destinations use client-side navigation. Keep the shared
shell available while route content changes, and provide a centered, muted
`Loading…` status in a busy main landmark while supported route segments load.
Delay its fade-in to avoid flashing on fast transitions and disable animation
when reduced motion is requested.

The Library icon on mobile and label on desktop stay leaf green as a distinct
destination. On mobile, keep the Library circle on the theme's pale wash surface
and fill the book faces with a darker mix of that surface and the theme ink.
Give every current mobile navigation destination a stronger circle outline;
Library also retains its desktop underline. Keep `aria-current` and the gold
keyboard-focus outline. The authenticated `/app` entry opens Library while `/`
remains sign-in.

The account menu uses the same options everywhere. On desktop, show the account
email at the bottom of the pinned left navigation, after the Trash and Settings
utility links. On mobile, show a 48px circular initials button at the right of
the navigation. Both controls open the same account menu with the email,
Username, App data, and Sign out actions. Admin-only destinations appear in
Settings, not in this menu. Account pages and admin Settings tabs retain
independent server-side authentication and authorization. The open account
pane overlays the page without clipping at the sidebar edge or making the
navigation scroll to reveal the pane; keep it above page menus.
Keep the email and menu links compact: Username and App data use consecutive
32px rows, with 8px between App data and Sign out. These menu links are an
intentional exception to the 48px mobile touch-target guidance.

### Account pages (DLC 34)

The Username page has the page and section heading **Username**, with a
programmatically labelled **Username** field, the existing attribution
explanation, and the same save, validation, uniqueness, success, and error
behavior.

The **App data** page contains the former Data management section: last export
date/reminder, database export, database import, and account reset. Center the
Export and Import actions, followed by the centered reset action at the bottom
of the page content, with 12px before the version footer. Use normal document
flow, not a fixed or sticky action. At representative mobile and desktop
viewports, the App data page fits without scrolling when its content fits.
Preserve the reset dialog behavior and accessible focus. The route and page
title are distinct from Settings.

The app version appears once in a muted, right-aligned document footer after the
page content on every route. It is not fixed or sticky and reads from the
application package version. The document is at least as tall as the visual
viewport: when content is shorter than the window, the footer sits at the
window bottom; when content is longer, the footer follows the content at the
bottom of the page and scrolls normally. Desktop private navigation fills the
viewport but is fixed outside document flow. On mobile, the navigation remains
sticky at the top. App data fills the available viewport so its final action
can sit just above the normal-flow footer without adding a scroll.

On mobile, rows wrap without horizontal page overflow. Visible input boxes stay
compact, while labeled rows, picklist triggers, popup options, standalone
actions, and compact inline action hit areas retain touch targets of at least
48px.

### App admin and Updates (DLC 28 / DLC 34 / DLC 40)

The admin-only Settings tab **App admin** contains the existing invitation and
account-management workflows. **Updates** is its own Settings tab and contains
the existing Updates tracker. The Settings tabs announce selection and support
Arrow Left/Right and Home/End navigation. The legacy `/admin` route redirects
Admins to App admin and non-admins to `/recipes`; all server actions continue
to authorize independently.

The Updates panel, tracker, and list span the available Settings content track
at desktop and mobile widths, without page-level horizontal overflow.

The Updates tab uses a compact list with **Done** and **Type** headings. A
persistent blank Markdown field sits at the top for adding entries. Each row
has a compact leading rail with the completion control and reorder handle
together, a directly editable text field in the center, and the required type
pill on the right. Keep the visible inset from the list edge to the checkbox
about 12 CSS pixels, with about 12 CSS pixels between checkbox and grip and
between grip and text. Keep the 64px rail and first-row text position unchanged.
When text stays on the first row, extend the drag hit area over the blank lane
around the grip and through the grip-to-text gap, spanning the full row height
without covering the checkbox or text field. When text reflows below the
controls, limit the drag hit area to the first controls row so it cannot cover
the text field.
Measure the textarea's usable text width excluding its horizontal padding. At
192 CSS pixels or more, keep the text on the first row; below 192 CSS pixels,
move it to a second row with its visible text start aligned to the checkbox's
left edge, extending to the row's trailing edge. Completion, reorder,
classification, and row actions stay on the first row. Reflow follows the
available text width, not a viewport breakpoint.
Completed entries show their version in a small, borderless 8pt label centered
in the Done column and cannot be reordered. **Fix** uses a high-contrast olive
treatment, **Change** a high-contrast plum treatment, **Feature** a
high-contrast light-blue treatment, and **Later** a warm amber treatment with
a `#fff0c2` fill and `#624600` text.

Clicking a text field edits it in place. Leaving the row saves a valid draft;
Escape discards the draft. The top field promotes entered text into an update
row, and each saved row retains an empty field above it for the next update.
The required type picker is a compact **+ Add tag** pill until Fix, Change,
Feature, or Later is chosen; it can also change the type of a saved entry.
Choosing a type while the top draft contains text creates the entry
immediately; with no text, the type remains staged in the draft.
In the top new-entry field, Enter inserts a newline and continues Markdown
lists; Shift+Enter submits a typed draft. With text but no type, submit
preserves the draft and reports the existing validation error. IME composition
does not submit, and saved-row editing remains unchanged. No add, edit,
archive, or restore action buttons or explanatory helper text are shown. A
small eye/eye-off control hides or reveals completed entries; its icon reflects
current visibility (crossed eye when hidden, open eye when visible), and
incomplete entries are always visible. Each saved entry ends with an icon-only
X that opens a confirmation before permanently deleting the entry and its
audit history. Previously archived database entries appear as ordinary rows,
without an Archived label or archive control. The authoring field uses plain
Markdown and does not interpret recipe-specific autocomplete or tokens.
Incomplete entries keep a persistent manual order, and newly created or
reopened entries start at the top. Completed entries follow the incomplete
entries and sort by completion time, newest first. The reorder handle supports
pointer/touch dragging, Ctrl+ArrowUp/Down, Escape cancellation, and polite move
announcements. Use the same compact dotted grip symbol as the instruction
editor, without a persistent pointer-focus outline after a successful drop.
Keep the dragged row attached to the pointer as neighboring rows make room;
animate those rows promptly and honor reduced-motion settings.
On mobile, update text uses 14px type with a 1.4 line height. Rows have a
minimum height set by the 48px controls and vertical padding, then grow to show
all wrapped text lines. Recalculate textarea height when the list width changes;
do not clip or truncate at fractional lines.

Completing an entry opens a titled native dialog. It accepts only a standard
`major.minor.patch` version, preserves invalid input beside a red textual
error, and lets an existing completion be corrected or explicitly reopened.
The dialogs and editor support Escape cancellation, move focus into the active
control, and return focus to their trigger when canceled; completion and delete
dialogs are centered in the visual viewport. Mobile rows preserve
the compact left-center-right layout without page-level horizontal scrolling.
Touch targets for tabs, checkboxes, type selection, the visibility control, and
the delete action are at least 48px while their visible controls remain
compact. The Fix, Change, Feature, and Later text/fill pairs exceed the 4.5:1
WCAG AA contrast threshold. Change uses a `#eee7f4` fill and `#41325f` text;
Later uses a `#fff0c2` fill and `#624600` text.

## Settings (Slice 14A)

### Current implementation

Settings appears in the private navigation on Library, Find Recipes, and
Administration routes. The page uses a wide, unframed Personal preferences
section within the Preferences tab, with labeled Volume, Weight, and View
controls from the shared portal
`Picklist`, without a Units subsection. Volume and Weight independently offer
US customary, Metric, and Recipe; Recipe preserves each saved unit system and
permits same-system simplification. The controls remain content-sized and
36px high; their mobile tap areas expand to 48px without changing their visible
height. A centered Hand control is visible only on mobile; Right reverses the
compact navigation order and Left preserves it. No compact panel, duplicate
preference form, or Units shortcut appears in the private navigation. Add later
Settings domains as working sections when their slices ship, not as empty
placeholders.

Changing a Picklist saves that account preference immediately and announces the
save status. A failed save restores the last saved value. Picklist, ingredient,
catalog, tag, and density remain Settings domains.

The standalone Username page uses a labeled, content-sized Username field with
the current plain-language attribution explanation, a visible border, an
adjacent Save action, and an inline accessible status or validation message.
The field is editable so Users can change the public byline without exposing
their sign-in email or creating a public profile.

## Settings (Slice 14B)

### Current implementation

Recipe picklist management is collapsed by default behind an `Edit picklists`
toggle. Expanding it reveals a category selector, A-Z sort action, ordered
value list, and trailing category-labeled add input. Drag and keyboard reorder
preserve explicit ordering. Activating a value name edits it inline; Enter
saves, while Escape, outside click, or browser Back cancels. Merge and Delete
actions appear on row hover or focus and remain available on touch devices.

Merge combines one source with one selected counterpart. `Keep as` offers the
two values as exclusive choices; selecting or changing the counterpart clears
the keep choice, so Merge requires a deliberate selection. Delete reports
affected references and shows replacement or clearing controls when applicable.
On mobile, Merge and Delete panes are positioned above or below their row,
whichever has more room, and remain within the viewport. Merge uses a warm
autumn-orange accent for its controls.

## Settings (Slice 14C)

### Current implementation

The Ingredient catalog is a separate full-width, unframed section after Recipe
picklists. Both sections are collapsed by default. Their chevrons point right
when closed and down when expanded; only the label is underlined, with a
persistent underline on touch devices.

The catalog uses a left-aligned live search and an adjacent clear control. Its
names are normalized to title case and always shown alphabetically; there is no
manual sort or reorder action. The trailing Add ingredient affordance remains
available while filtering. With matching rows or no search, a labeled Add
ingredient field uses a compact icon-only submit button, not a duplicate text
button. When a search has no match, it offers to add the searched text with
trailing whitespace removed. Successful changes show a right-aligned status.

Ingredient names support inline rename and compact Nutrition, Measure
equivalent (measuring-cup icon), Merge, and Delete actions.
The Merge pane follows the recipe picklist pane's warm autumn-orange design.
It requires a counterpart and an explicit `Keep as` choice for either
ingredient; changing the counterpart clears that choice. Before a counterpart
is selected, the second keep button reads `ingredient`. Mobile panes remain
viewport-bounded and appear above or below their affected row, whichever has
more room.

## Settings (Slice 14D)

### Design contract

Instruction emphasis has three independent Settings rows for ingredient,
temperature, and duration colors. The labels share a column; the 44px color
squares share a column at the end of the longest label. Activating any square
opens one shared 4-by-4 swatch palette in-page, vertically centered beside the
three rows on desktop and below them on narrow screens. Its position does not
change with the selected category. Match the tag color pane's single left rule,
inset spacing, visible legend, and unframed treatment. Keep it hidden until a
square is activated. Show **None** as a black square with Navy immediately
after it. Then pair each standard color directly with its darker counterpart,
including Pink and Dark Pink. All colored swatches maintain at
least 4.5:1 text contrast on the light green, light yellow, and
white print backgrounds, following
[WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).
The palette stays within the Settings content width, supports keyboard
selection and Escape dismissal, and saves each choice independently. **None**
removes app-applied color and emphasis styling for that category while keeping
the text readable. A **Turn off all emphasis** checkbox sits below the
color rows; checking it sets all three categories to None, and unchecking it
restores their default blue, red, and orange colors. The print-only omission
choices are grouped under **Print options** in a column beside Instruction
emphasis on desktop, with both headings aligned at the top, and stack below it
on narrower screens. Both are off by default and leave the private on-screen
reader unchanged.

Tags use a separate full-width, unframed Settings section after Ingredient
catalog. It is collapsed by default, uses the same left-side disclosure chevron
as Ingredient catalog and Recipe picklists, and lists trimmed, case-preserving
names alphabetically. Food Type, Meal Type, and Cuisine appear above ordinary
tags as collapsed-by-default groups. Each expanded group has a set-colored
border that defines its contents; its rounded pills share the set color and use
dashed, dotted, and solid borders respectively. Keep the border pattern as a
non-color cue. Set values have explicit order controls and a named,
keyboard-scrollable value region. On narrow screens, place set-value actions on
a second row rather than squeezing the pill and controls together. The ordinary
tag list remains alphabetical and shows up to eight tags before scrolling.

Reuse the Ingredient catalog's search, add, and spacing treatment for ordinary
tags: place the search icon at the field's trailing edge and keep its clear `x`
outside the field. When a search has no match, offer an italicized `add {tag}`
action that creates the trimmed query by click or Enter; Escape cancels that
pending add. Do not add a separate `+ Add tag` action. Inline rename sits with
the list. Merge and Delete use the established accessible row panes. Ordinary
tag color editing uses the same pane pattern with a 4-by-4 grid of 16
translucent pastel swatches. A typed set has one editable shared color; changing
it updates every tag in that set, and individual recoloring is unavailable.
Adding an existing ordinary tag to a set requires confirmation that names its
current recipe and publication assignment counts. Removing a tag from a set
keeps its identity and assignments as an ordinary tag; deleting follows the
existing replacement rules. Cross-set merges are blocked. Ordinary tags retain
their individual colors, and there is no hierarchy beyond the three fixed sets.

Recipe and publication create/edit forms expose a labeled searchable
multi-select. Suggestions rank prefix matches before substring matches, with
case-insensitive alphabetical order within each group. The compact italic
`add tag` affordance opens an approximately one-inch input; it grows only enough
to fit entered text and wraps on the same line as selected chips. A typed name
can be created or reused inline. Selected chips include a local remove control;
removing one edits only the entity draft. A newly created catalog tag is saved
immediately, while its assignment is committed with the entity's explicit
Save. Private detail views place alphabetized chips beneath the entity heading,
using translucent pastel fills and borders with readable text. Chips are text,
not links. Publication detail omits its tag line when no tags are assigned;
recipe detail retains its tag/action line for Print/Edit controls after the chips.
Private desktop simple recipe Lists in Find and publication explorers also show
assigned alphabetized tag chips in the title row, right-aligned immediately
before any rating, Star, or Heart signals. Keep each chip no taller than the
recipe title text, with the text visually centered inside each chip. Balance
the visible top and bottom space around tagged rows; omit the chips when no tags
are assigned and hide them at 720px and below. Public recipe views, mobile
Lists, Details, and Grid do not show these List chips. On mobile, the Settings
palette stays within its content width and remains operable without horizontal
overflow.

## Trusted Densities (Slice 15)

### Settings and editor behavior

Trusted densities is a separate full-width Settings disclosure after Ingredients and before Tags,
collapsed by default, with matching disclosure spacing and no divider.
Configured densities appear in a searchable, alphabetized
table with understated alternating rows and a scroll limit of about eight
entries. Each row shows the canonical ingredient and a serif equivalency such as
`1 cup / 242 g - 1.023 g/mL`. Clicking either the ingredient or the expression
opens its Volume and Weight controls inline; the expression is a
keyboard-accessible button without a measurement tooltip or color/underline
change on pointer hover. Hovering or focusing it highlights only the ingredient
name; keyboard focus retains a visible focus ring. The normalized density
preview updates as either amount or unit changes. On mobile, ingredient names
truncate within their column rather than overlapping the density or action
buttons.
The existing-row editor centers its separators and density preview with the
amount/unit controls. Keep the preview directly after the final dash and the
Save/Cancel actions at the row's far edge.

Search filters configured rows and offers `Add density for [ingredient]` for
the top matching catalog ingredient that does not yet have a density. The italic
`Add density` action below the table opens an inline ingredient search limited
to the existing catalog. Enter advances from Volume amount to Weight amount and
saves from the final amount; Tab keeps its normal focus order, Escape cancels,
and clicking away saves a valid draft. Removal remains a separate confirmed
action. Density changes do not rewrite saved recipe amounts.

In the recipe editor, a valid amount for a canonical ingredient can derive its
missing Volume or Weight counterpart. The derived amount keeps the selected
target unit and exact numeric value for save, even when its visible formatted
quantity is rounded. Its amount field receives a restrained leaf tint and a
compact calculator icon; an associated screen-reader status announces `Derived
from density`. Editing the counterpart makes it manual; clearing it and leaving
the field derives it again. Source amount and unit changes update only a
session-derived counterpart, invalid sources clear only that derived value, and
ingredient changes replace an old derived value using the newly selected
ingredient's density. Saving persists ordinary measurements; reopening treats
them as manual values.

Desktop retains the aligned one-line Volume/Weight controls. Derived amount
inputs grow with their content, including ten-digit values, while staying within
the amount group and clear of the unit picker. Mobile density rows stack the
ingredient and equation; inline amount/unit groups reflow without page-level
horizontal overflow. The mobile recipe row popover uses the same derivation
behavior and accessible status.

## Nutrition (DLC 12)

### Settings and recipe editor behavior

The Ingredient catalog keeps its existing searchable list and row actions.
Each ingredient adds a compact Nutrition icon action and a separately named
Measure equivalents action. The existing inline Settings manager pattern is a
good precedent for search, staged drafts, focus return, and recoverable errors;
nutrition uses one shared, viewport-bounded pane rather than expanding into a
field wall on the catalog page.

The shared Nutrition pane is titled with the Nutrition icon and the
ingredient or recipe name on one truncating line. Its body reads like a US
Nutrition Facts label: a bold **Nutrition Facts** heading, serving size, a
thick rule, large Calories, macronutrients with indented sub-items and bold
primary rows, another thick rule, and vitamins/minerals. Each row is label
left, compact right-aligned input and unit right. It uses fixed labels and
units, no arbitrary field names, one app picklist of serving units grouped
by Volume and Weight, and an **Add vitamin/mineral** app picklist. Added
optional nutrients have a hover `x` right-aligned in the label area (always
shown on touch devices). A secondary **Zero Empty Fields** button sits in the
footer beside **Clear** and fills visible blank nutrients with user-entered
zeroes; it is disabled when nothing is blank. On narrow screens the footer
wraps to Clear and Zero Empty Fields above right-aligned Cancel and Save.
Native selects are not used. Save, Cancel, and Clear have distinct meanings
and labels. Escape, outside click, and the top-right
close action cancel staged edits. A Settings Save commits immediately; a
recipe-ingredient Save stages field overrides in the recipe draft until Save
recipe. A recipe-level Save likewise stages whole-recipe overrides.
The recipe-level pane shows values per serving, requires positive Serves, and
scales manual edits back to whole-recipe totals when saved.

Auto-populated (Settings-derived or calculated) values are subtly tinted,
show the leaf calculator icon at the left inside the field (as density-derived
amounts do); nutrient fields fit three digits 3px from the icon and widen as
the value grows, and have an accessible
“from ingredient Settings” name; a legend explains the tint. User overrides are uncolored. When the
Settings serving-size basis changes, affected manual recipe-ingredient values
are stale: show a pale red field, a “serving changed” tag, and an explanatory recipe-level
status. Saving unchanged stale values opens a **Serving changed** modal
confirmation over the pane, using the shared confirmation dialog, with
**Cancel**, filled **Keep stale**, and filled **Update as-is** buttons.
Escape, backdrop click, or Cancel returns to the pane. Neither choice silently changes
the user-entered amount. Editing a stale field uses the current Settings basis.

Ingredient rows show the same Nutrition action in desktop and mobile editing.
On desktop it occupies its own narrow column between Specifics and Amount, with
1mm side padding, the button centered, and the Nutrition icon as the column
header (labeled "Nutrition" for assistive technology). Tab order follows the
visual order: Specifics, Nutrition, then the Amount controls.
Its status is green only when the row has a calculable serving basis and a
value (including 0) for every standard label nutrient, red when nutrition data
exists but any standard field is blank or the basis cannot be matched, and
unlit when no profile exists. On desktop, green and red icons stay visible;
unlit icons appear on row hover or focus. Always pair color with accessible
text. The recipe Nutrition section sits below Ingredients, uses the same
italic sans-serif single-string presentation as the detail view, and has a
Nutrition-icon **Edit** action.

In the recipe-level Nutrition pane, each calculated nutrient's calculator
control reveals a compact ingredient breakdown on hover or keyboard focus.
Use aligned Ingredient, Listed, Multiplier, and Total columns; Escape closes
the breakdown without closing the pane.

In private and public detail, **Nutrition Per Serving** appears only when
positive Serves and nutrition values are available. In private detail, it
shares the desktop row (761px and wider) with the full Notes, Used in, Pairs
With, and References stack: Nutrition takes a left column up to 340px wide and
the supporting content takes the flexible right column. Without Nutrition,
that supporting stack uses the full width. On mobile, Notes, Used in, and Pairs
With precede Nutrition, with References after Nutrition. If Nutrition is absent,
References remains last in the supporting stack. Keep the visible and
screen-reader reading order aligned. Public detail keeps its existing
Notes/Nutrition row. Without Notes, Nutrition stands alone at the same width.
Text is italic sans-serif in the
DM Sans body font (never the serif heading face), and is one compact string in label order: `|` between major
sections, `~` between minor groups, `-` between items in a group, and no
space between amounts and units. On screen, detail replaces the string with
a Nutrition Facts-style list at every width: Calories large and bold
between heavy rules, a right-aligned `% Daily Value` header, each nutrient on
its own thin-ruled row with its label followed by its amount and its %DV
right-aligned, label indentation and bold for macronutrients, and a heavy rule
before vitamins/minerals. The recipe editor's Nutrition section keeps the
string on desktop and uses the list at 640px or narrower. Print and downloads
always use the compact string. An estimate label explains
that these are owner-entered/calculated estimates. Public output receives only
the recipe-level result. Print places the same section after Notes and keeps it
with the instruction content during pagination; offline snapshots preserve the
same read-only presentation.

The pane is horizontally centered, at least 4mm below the viewport top, at
most 480px wide, and scrolls internally with a sticky title and action bar.
The Measure equivalent pane uses the same placement at most 460px wide. Its
title is the measuring-cup icon plus the ingredient name (truncated, not
wrapped), with an italic muted "Average measures" subtitle on the next line
(no extra gap). Title icons in both panes are sized in em so browser text scaling keeps
them proportional to the title. On mobile, the Nutrition pane's "Serving size"
is a heading on its own line, with the amount and unit together below it.
Serving fields are left-aligned (on desktop, directly after the "Serving
size" label). Its unit and measurement choices use the app Picklist, sized to
the longest option plus 1mm, and its amount fields are three digits wide.
Initial focus goes to the Recipe measurement picklist. Both panes use a thin
internal scrollbar.
When a trusted density exists, the Measure equivalent pane treats one
manually entered dimension as the source and displays the density-derived
counterpart as read-only with the usual green tint and calculator icon. The
icon's tooltip explains that the value is derived from density on hover,
keyboard focus, and touch; an accessible status also identifies the source.
Clearing the source clears the derived value so the other dimension can be
entered. Without density, both dimensions are editable. A legacy mapping with
both dimensions requires a source choice when edited; until then Weight is
used as the compatibility source and both stored values remain unchanged.
Pane width is measured from the visible viewport, excluding any classic page
scrollbar. On mobile it uses that width less a small margin, inputs narrow so
no field leaves the screen, nutrient labels wrap only between words (the
`required` hint drops below the label when needed), footer actions retain 48px touch targets, and the
pane remains within the visual viewport. In mobile ingredient lists, section
headings take the space they need on one line and truncate with an ellipsis
before the move and delete controls. Verify keyboard focus containment/return, Escape and outside
dismissal, stale confirmation, visible status, and non-overflow at representative
widths.

## App data: Export and Import (Slices 20 and 21B; DLC 34)

The standalone App data page contains a full-width, unframed data-management
section. It shows the last completed full database export date, or `No database
export yet`, and an explicit reminder when no export exists or the saved date
is more than 30 days old.

The Export database action starts immediately. While preparing, only that
action is disabled and a live status announces progress; success starts the
download and announces completion. Errors remain visible and retryable without
leaving Settings. The action has a 48px minimum hit area and a visible focus
state. Publication Export is offered in the shared publication transfer menu, while
recipe Export remains in the detail action toolbar; Library cards have no
export action. Publication toolbar actions use 40px square controls on mobile;
recipe detail actions use 36px square controls with 48px mobile hit areas.
On standard recipe detail, Print & Download and Export use the filled leaf
treatment with a pale green edge, while Page Settings and Edit use light
backgrounds with green borders. The Recipe Tin uses these same application
action colors; its recipe-card texture remains a separate content treatment.
Export actions use the supplied square-arrow-out icon.
On mobile publication detail, View, Sort, direction, and List columns form one
connected 40px group, with a visible divider between the View-and-sort group
and List columns. Keep the group separated from the publication actions; the
disconnected controls have equal 8px gaps above 340px and compact uniformly to
4px at 340px.
and below, without horizontal overflow.

On desktop and mobile, one 40px transfer-menu button offers `Export publication`,
the ZIP-based `Import recipe`, and an `Import JSON` submenu. The submenu contains
the JSON file import, a commented JSONC template download, and standard and
strict JSON Schema downloads. Place Transfer before Edit and Add Recipe;
collections omit Edit. Keep Edit and Add Recipe as compact, icon-only actions so
the publication title and source link retain priority.
Use the same export-arrow icon as recipe Export, not a sort-direction icon, and
keep the publication actions 40px square.
ArrowRight opens the JSON submenu; ArrowLeft or Escape closes it and returns
focus to the submenu trigger. Escape from the top-level menu returns focus to
the transfer-menu trigger. On App data, export feedback overlays below the Export and Import
actions, above Wipe all account data, without moving or covering those
controls. Other export feedback stays beneath its action without moving the
action row or following content. Settings keeps its 48px mobile target while
scoped actions retain their compact dimensions. All three actions share the
same progress, completion, retry, and visible-focus behavior. No confirmation
modal or new card layout is introduced.

Import database remains in App data. Import publication sits beside Add
publication in the Library; on mobile it uses a 48px square Upload control with
an accessible name and tooltip. Import recipe is an item in the shared
publication-detail transfer menu on desktop and mobile.
Selecting a ZIP starts upload and comparison automatically. The compact
preview keeps the archive filename and record/media counts together; it omits
private/public recipe counts and the `Import preview` heading. After selection,
`Choose another ZIP` restarts the flow and removes the prior temporary archive
before uploading its replacement. Recipe-scoped conflicts offer Replace or
Duplicate, with no Ignore action; publication imports retain per-recipe Ignore.
Source publication resolution is automatic, and new or duplicate recipes can
select an active destination publication; Replace retains the matched recipe's
current publication. Dialog actions retain visible keyboard focus, and the
mobile action rows fit without page-level horizontal overflow.
JSON import accepts `.json` or `.jsonc`, previews add-only conflicts, and
places committed recipes in the publication whose transfer menu opened it.

### Account content reset (DLC 24)

Place Wipe all account data at the left of the existing unframed Data
management action row, with Export database and Import database grouped and
right-aligned. On narrow screens, place the transfer actions above Wipe all
account data, keeping them grouped and right-aligned. Use the existing
destructive button treatment
and shared native confirmation dialog, centered at up to 28rem wide with an
internal scrollbar when its content exceeds the viewport. Keep its
confirmation copy, provider re-authentication, exact-phrase input, and
completion/error status in that dialog; disable the destructive submit until
the exact phrase is entered. Emphasize the provider re-authentication
instruction in bold leaf-green text. Primary and cancel actions retain visible
focus and 48px hit areas. Distinguish wiped account records from pending
Storage cleanup or failed local-cache clearing. Explain that queued Storage
deletions retry daily, that the displayed counts are a snapshot, and provide a
status check to refresh them. Verify the dialog and action row fit desktop and
narrow mobile viewports without horizontal page overflow.
The application version remains in the shared document footer; it is not an
App data section or card.
The Help page's **Backups and account reset** section explains that ZIP
backups exclude recipe and publication history, what reset removes and
preserves, the effect on public links and downloaded files, offline-device
timing, and delayed managed-file cleanup.
The **Things amounts** section explains the explicit `a` choice versus numeric
`1`, how scaling affects its display, Standard and Ingredients-First wording,
and how to add a Things unit. Verify the Help page at desktop and narrow mobile
widths without horizontal overflow.

## Desktop

### Current implementation

The Recipe Tin list is a compact table with configurable columns. Food Type,
Meal Type, and Cuisine are assigned tags, not separate metadata columns; they
can be shown through the Tags column. Recipe details show metadata, the
ordered ingredient list, and notes. The desktop ingredient editor uses a
keyboard-operable table with a trailing blank row, compact cell editors, and a
separate control rail. Its visible order is Ingredient, Specifics, Amount,
Preparation, Divide, and Alternative / note. The recipe form can use up to 1200px on desktop so
these columns have room without compressing the existing amount controls. The
shared column widths must remain stable when an inline editor opens, including
for long cell values; editing one row must not shift other rows.
The Amount heading spans a compact Type control and its matching amount controls;
it does not introduce database-shaped subheaders.
The Unit, Count, Things, and Feel category labels appear in lowercase in both
the Type trigger and its options without changing their accessible names.

Ingredient rows open compact cell editors. Ingredient and Preparation open
their full picklists on activation; typing filters options and offers an
add-new suggestion when there is no exact match. Ingredient matches that begin
with the normalized query appear first; prefix and substring matches are each
sorted alphabetically after case and whitespace normalization. The Main checkbox
and 12px drag handle sit outside the table. A compact Main rail heading and visible help
explain its main-ingredient search purpose; each checkbox also has an accessible
description. Empty Preparation editors retain a usable content-fit width based
on their suggestions rather than collapsing to an empty character. On mobile,
the Preparation input fits its widest suggestion or draft plus padding instead
of filling the row. Recipe-edit
Cancel and Delete actions align to the left below the form. Keep an 18px gap
above the footer divider, separate from its 18px padding below, so Add reference
does not sit directly on the divider.
Dragging reorders rows; keyboard users press
`Ctrl+ArrowUp` or `Ctrl+ArrowDown`. A compact delete `x` appears on populated
rows when hovered or keyboard-focused; on mobile it remains visible with a
48px hit area.
For Ingredient and Preparation picklists, Enter selects the active option and a
second Enter commits; Tab accepts and commits the active suggestion, moving
from Ingredient to same-row Specifics and from Preparation to the next row's
Ingredient. Enter commits Specifics text directly.
Measurement picklists follow the same first-Enter selection and next-Enter row
commit behavior. ArrowUp/ArrowDown opens a closed listbox and moves its active
option; typing a matching printable character on a closed volume or weight unit
trigger selects the next matching unit without opening the list. While open,
type-ahead refines the prefix and repeated characters cycle matching options
without selecting. Tab accepts an active option before advancing. Enter in an
amount or Specifics input commits the row when no suggestion is open.
Non-submit Enter does not submit the recipe form. The visible Save recipe
button keeps its current redirect; `Ctrl+Alt+Shift+S`
(`Cmd+Option+Shift+S` on macOS) saves and stays in the editor. Do not intercept
the browser's native `Ctrl+S`/`Cmd+S` behavior. Neither app save path
introduces autosave. Show the successful-save
status in the gap between the edit heading and first form section without
changing the form's vertical layout. Committing focuses the trailing Add
ingredient row cell on desktop and submits the row popover on mobile. Escape
closes a listbox or cancels the active edit/popover.

Divide is edited in its own cell, independently from Preparation. Its
first-portion input is always visible: blank means not divided, entering an
amount stages the division, and clearing the amount removes it. Show the current
measurement unit and read-only remainder only when an amount is entered. For
dual volume/weight rows, focusing an underlined unit
control selects that dimension only if its amount is populated. If just one
amount exists, use it regardless of focus; an empty dimension cannot override
it, and clearing the remembered dimension falls back to the remaining amount.
The chosen dimension is not persisted; Save stores one ratio that applies to
both dimensions. Selecting `cubed`, `diced`, or `sliced` reveals a separate
Size input and underlined `in`/`cm` toggle in the Preparation cell. On mobile,
the existing row pane presents Preparation and Divide as separate fields.
Inches accept decimal, simple-fraction, and mixed-fraction Size input; keep
slash entry available on the mobile keyboard. Centimeters remain decimal-only.

The desktop Amount interaction has one fixed category picker—**Unit**, **Count**,
**Things**, or **Feel**—and a single adjacent Amount area. The picker is only
as wide as its longest visible label plus a small breathing margin; its column
does not expand to consume the table. Unit keeps optional volume and weight
amount/unit pairs on one line with a slash between them. Count shows a single
quantity, Things places a quantity beside its account-managed unit, and Feel
shows its phrase picker. Quantity fields begin at two characters, grow only for
entered content, and center their text. Units and category values use compact
custom listboxes; US and Metric groups are visibly underlined in unit menus.
Things uses the same searchable, addable suggestion pattern as other recipe
picklists. Focusing its selected unit selects the text for replacement, and the
input fits the current value; adding a unit updates the account picklist
immediately, while assigning it to the recipe remains an unsaved draft.

### Product direction

Recipe detail places the ingredient list beside instructions, with related
recipes (Pairs with) and notes below. The Library uses List and Grid views with
a compact Type picklist, a direct icon View toggle, a Sort by menu, and a
separate Sort direction button. The View icon represents the current mode and
its accessible name identifies the destination mode. The Type button stays
wide enough for “Magazines” and reflects its active filter with an icon; icon
buttons have accessible names.

### Library Explorer (current implementation)

Desktop List uses scan-friendly metadata columns with centered recipe counts and
publication-title tooltips that put each field on its own line. Mobile List
shows only a type icon and one truncated title per row. Grid cards show author
names without a type prefix and do not repeat Book, Magazine, or Site as a
badge; the Recipe Tin name itself identifies its type.
Desktop puts each author on its own line, while mobile truncates titles and
authors on one line. Grid covers are 72px wide on desktop and 48px wide on
mobile. Date Added and Date Changed remain sort choices, not visible List
columns. Configurable columns remain future work.

### Publication Type Themes (DLC 47)

Keep Recipe Tin and unrelated routes on the existing app palette. For Book,
Magazine, and Site publication workflows, map the current green wash, line,
and control roles to the existing type-accent hue while preserving each role's
saturation and lightness. Book uses blue-gray, Magazine gold, and Site plum
tints; the Book page surface is white with its existing slightly gray
navigation, while Magazine and Site retain their subtly tinted page surfaces
and lighter navigation. Do not darken the page by mixing in the accent. Keep
body text at `#242820`. The new/edit recipe form follows its selected non-Tin
publication.

Recipe breadcrumbs show the publication name without an extra Book,
Magazine, or Site badge. The mixed-type Library remains on its default palette
with per-type icons and accessible names, but no visible type-name badges.
Preserve the Recipe Tin's documented recipe texture and normal Book, Magazine,
and Site cover treatments. Preserve the focus treatment and verify readable
contrast on themed surfaces.

## Mobile

### Current implementation

The mobile Recipe Tin list shows Name and Opinion. Recipe details show the
recipe title, metadata, ordered time entries in their own subsection, ingredients,
and notes. Ingredient editing uses a one-column list with the Main checkbox and
a pale 24px drag grip in a slim rail. Tapping a row opens a compact popover for Ingredient, Specifics, Amount,
Preparation, Divide, and Alternative / note in that order. The Amount
section keeps its category, quantity, and unit controls in a compact wrapping
line; paired Unit dimensions remain together when space permits. Its pane is
wide enough for fractional paired values at the supported mobile width, with
short quantity padding and deliberate amount-to-unit spacing. Picklists,
overlay placement, and the 48px Submit hit area adapt to the viewport so the
complete editor fits in one pane without internal scrolling. The 48px Close
button shares the Ingredient heading row, dismisses without submitting, and
returns focus to the row trigger; the page does not scroll horizontally.
The Amount section keeps its category, quantity, and unit controls. Divide is
a separate field in the row pane, with an always-visible first-portion input:
blank means not divided, and clearing the value removes the staged division.
Preparation no longer controls whether an ingredient is divided. Selecting
`cubed`, `diced`, or `sliced` reveals Size and its underlined `in`/`cm` toggle
in the Preparation field. Both Divide and Size controls remain usable without
page-level horizontal overflow. In recipe readers and print, display the
preparation before its formatted Size value.
Classification values use the unified Tags group and typed-set controls
described above; they are no longer separate recipe fields. Equipment remains
an editable multi-picklist. Keep each menu within the viewport and prevent
horizontal page overflow; confirmed tag assignments update the selected draft
without saving the recipe.

### Planned direction

Mobile is not a shrunken desktop view. It should prioritize lookup, cooking,
quantities, scaling, and short-form entry. Recipe reading should lead with the
title, scaling, ingredient list, and steps; secondary metadata should stay
compact or be progressively disclosed.

Cooking mode is implemented; see [Ingredient Presentation](#ingredient-presentation)
for its current behavior. Future kitchen-facing features should prioritize
interruption tolerance, legibility, and one-handed operation.

## Ingredient Presentation

### Current implementation

Recipe detail offers Standard and Ingredient-first presentations. Standard
keeps ingredient rows in saved order and renders Amount, lowercase Specifics,
ingredient name, any Feel phrase, Preparation, Size, and Divide. A non-empty
Alternative / note follows the other row content in parentheses. Keep
canonical catalog names title-cased;
recipe views display all multiword ingredient names in lowercase without
changing saved values. Recipe readers and print attach `"` to US customary
Size values (for example, `1 ¼"`); metric Size retains `cm`. Both presentations keep Ingredients
beside Instructions on desktop. Size the Ingredients track to the larger of the
widest Standard ingredient row plus 1mm or the natural width of the Ingredients
heading and toolbar plus 4mm; Instructions uses the remaining space.
On mobile Standard view, keep the amount, specifics, and ingredient name
left-aligned, and keep the full entry on that line whenever it fits. If it
doesn't, keep Preparation and Size with the primary text when they fit; put
Divide and Alternative / note together on a compact, right-aligned line. If
they don't fit, move Preparation, Size, Divide, and Alternative / note
together to a compact, right-aligned continuation. Don't add paragraph
spacing, and keep the divided label and portion pair unbroken. Keep
the continuation's first line about one-quarter of the text size below the
preceding line, with the same line-to-line spacing after it. Use a compact 1.05
row line-height and a 1.0 continuation line-height. Keep the existing desktop
presentation.
Ingredient-first uses a semantic table with Ingredient, Volume, Weight, and
Preparation columns, and its natural table width is the row-width basis for
the same sizing rule. Count, informal, and unmeasured values appear in Volume
when no dimensional measurement is present; Volume and Weight remain separate.
In private recipe detail, derive the missing Volume or Weight value from the
current trusted density when only one dimension is saved. Show the derived
value without a visible or screen-reader derivation cue. Preserve its
display-only marker so standalone output can omit the transient value; a saved
pair remains an explicit override. Public and printed output continue to use
saved measurements only.
Show a non-empty Alternative / note on its own line below Specifics, or
directly below the ingredient name when Specifics is empty.
Render Ingredient-first ingredient names in small caps on desktop and mobile.
Render ingredient names at 1.10em of the ingredient cell's text size and
Specifics at 0.80em. Keep Specifics at normal weight and use the shared scale
across private, public, and print readers, including mobile layouts.
On desktop, add a Divide column only when a row has a division. Keep its
“divided” column header accessible but visually hidden, and put “divided” on
the first line of each divided cell above the formatted portion pair. Omit
units and size the column to the widest pair, including `8 8/8 : 8 8/8`. For
dual measures, choose the displayed portion pair by counting whole-number
formatted amounts; ties use the smaller sum of displayed amounts, then Volume.
This display-only choice is recomputed after scaling or unit changes. For
ratios `1 : 1`, `1 : 2`, `1 : 3`, `1 : 4`, `2 : 3`, and `3 : 4`, show the
reduced ratio instead of the portion pair only when the selected displayed
portion pair uses metric units. Determine eligibility from the unit after
scaling and conversion. For dual Volume/Weight rows, use the existing readable
pair selection. Apply this rule in both Standard and Ingredient-first views;
customary, count, informal, unmeasured, and other ratios keep their formatted
portion pair. Print follows the active reader presentation and inherits its
display. This shorthand does not change portion calculations or instruction
mention popups.
At 760px and below, use Ingredient, Amount, and Prep columns. Stack Volume and
Weight in Amount when both exist, and keep the existing Prep header. A divided
row shows its preparation first, followed by a comma when present, then
`divide a : b` in the same cell without repeated units, a new column, or a
subheading. Center the desktop Divide column and the mobile Divide note while
keeping Preparation left-aligned. When no divisions exist, do not add any
Divide column or content.
Hide Amount or Prep when empty across the recipe. Keep at least 8px between
mobile column content and use the available width to wrap long ingredient names,
Specifics, amounts, Preparation, and Divide content. Keep the table full-width
with flush outer edges; do not use a min-content-width table or horizontal
scroll region. Collapse unused desktop-only tracks without shifting the visible
Ingredient, Amount, and Prep columns. Center mobile Preparation text like the
divided note. Leave at least 3px between stacked Volume and Weight values. In
Standard view and print, label the separate value “divided” to distinguish it
from Preparation.
Ingredient-first rows alternate a light-tin shade for readability; the other
rows and ingredient-set dividers remain unshaded in private and public reader
views. Tinted rows keep neutral 1px rules above and below; private and public
views use the same cell padding and text line-height. Printed ingredient-first
output retains the light-tin shading, gives the first ingredient after each
set divider the same neutral top rule as the other ingredient rows, and leaves
the dividers unshaded. Standard view and print label Divide separately from
Preparation.
The first ingredient group starts at the same vertical offset below the shared
heading in both presentations.
Specifics display indented and fully lowercase beneath the ingredient name.
Cells are left-aligned with no more than 3mm between columns on desktop and at
least 8px between mobile column content, with no wrapping within a row. At 760px and below, Ingredients and
Instructions stack vertically
and the table fills the Ingredients section. On narrower desktop widths,
constrain the Ingredients track to the available reader width and keep any
table overflow local rather than allowing page-level horizontal overflow.
Mobile Ingredient-first uses Ingredient, Amount, and Prep columns, with Volume
and Weight stacked in Amount when both exist. In a divided row, show
`divide a : b` below Preparation in the same Prep cell, without another
column, heading, or repeated units. Desktop uses a conditional Divide column;
when both measures exist, choose the formatted portion pair with the most
whole-number amounts, then the smaller sum, then Volume. Recompute that
display-only choice after scaling or unit changes. Standard view and print
label the value “divided” separately from Preparation. The desktop reader initializes from
the saved account default, while mobile starts Ingredient-first. A reader's
explicit change is transient.

Ingredient sets are visually quiet: a one-set recipe retains its current list
without a set label. Multiple non-empty sets stay in set order and use a thin
horizontal rule interrupted by the set label. The label is a level-three
heading; empty sets do not render, and no set is presented as a card or panel.

Compact Presentation, Sort, Scale, and device wake-lock icon buttons match the
Add reference and Add pairing controls: 36px high, with their existing widths
retained. The toolbar shares the first heading line with Ingredients and orders
the controls as sort direction, Sort, Presentation, Scale, and Screen Lock. The
control group stays right-aligned with the Ingredients heading row, independent
of the summary text width. The sort-direction button keeps its slot when hidden
and disabled on wider layouts; the slot collapses on mobile so visible controls
align with the heading. The Screen Lock control follows Scale at the standard
mobile toolbar gap. The lowercase, normal-size italic summary sits directly
below the heading row and reflects the current presentation and sort, for
example `first, alphabetical`. Its text does not determine the heading row's
width. At 760px and below, always place the toolbar on its own row below the
summary, right-aligned with the heading row. When the screen wake lock is
active, the summary adds `screen lock on`.
Wake-lock failure and release warnings appear in a popup anchored to the Screen
Lock control, without adding a line to the page.
Each click cycles to the next presentation or
sort mode and updates the icon; accessible names and tooltips announce the
current and next modes. The ascending/descending button has a reserved slot to
the left of Sort. Sort cycles through instruction mention,
alphabetically, by size, and entered order. Alphabetical and size comparisons
support ascending and descending direction; sorting never changes saved
ingredient positions. By Size uses a number-sign icon, keeps measurement
groups in their defined order, and uses Volume when a row has both Volume and
Weight.

Cook mode is an icon-only switch with a device-and-lock glyph, temporary
ingredient check-off, and a screen wake-lock request when supported. Check-off
remains available if the request is unavailable or rejected; the polite status
reports the actual wake-lock state and its warning can be dismissed. In
Ingredient-first, active cook mode adds an unlabeled checkbox column before the
Ingredient column. Exiting mode or changing recipes clears check-off, and
system-released locks can be reacquired when the document becomes visible.
Unit labels, including single-letter abbreviations such as `g`, remain
underlined at rest on desktop and mobile, without depending on hover. In
Ingredient-first, unit controls retain 48px hit areas on mobile and stay
compact on desktop in both private and shared readers. In desktop and mobile
Ingredient-first cook mode, the table stays aligned to the section's left edge
when the checkbox rail is present. Place the checkbox
input 3px from the table edge and 6px from the ingredient text while keeping
its hit area 48px tall on mobile. On desktop, keep the target compact so Cook
mode does not expand short ingredient rows. Vertically center Ingredient-first
table cells in both private and shared readers. In mobile Cook mode, keep short
ingredient rows close to the 48px controls by omitting vertical padding from
the checkbox and unit-control cells; wrapped content may grow the row.
In the private reader's automatic same-system display, fractions at or above
`1/4` stay in their current unit unless they equal exactly one smaller unit or
the immediate smaller unit expresses the amount as a fraction from `1/4` up to
but not including one. Amounts below `1/4` step down until they reach at least
`1/4`; if that value remains below one, continue down while the next smaller
unit also remains below one. Keep each measurement in one unit, and preserve
stored units on public pages.
Time summaries use the heading “Time
Breakdown” and display durations below an hour in minutes, then in hours with
any remaining minutes. A scalar US customary teaspoon amount closer to `1/16`
than to `0` or `1/8 tsp` displays as `pinch`; ranges and other units stay
numeric. Narrow cook-mode layouts preserve the 48px checkbox target and avoid
horizontal overflow, reclaiming only the ingredient-side spacing needed by the
checkbox rail.

Unit can display volume, weight, or both with `/` separating the dimensions.
Things pluralize from their maximum range value; `cup` becomes `cups` above one
while abbreviated fixed units remain unchanged. Standard-view Things wording
inserts “of” between the unit and ingredient only when the saved unit does not
already include it. Ingredients-First shows the ingredient in its own column,
so its amount omits a trailing “of” (for example, `a bunch`), including when
the saved unit label ends in “of”. Instruction-reference amount tooltips also
omit “of” (for example, `1 dash`). A marked scalar Things amount displays as `a` only when its
effective scaled amount is exactly one; numeric `1` is never rewritten, and
equivalent Volume or Weight displays stay numeric. US customary volume and
pound (`lb`) weight quantities use Unicode glyphs for familiar fractions when
close to halves, thirds, quarters, or eighths; ounce (`oz`) weights use
decimals with at most two places. Metric volume and kilogram (`kg`) weights
use decimals with at most two places; gram (`g`) weights round to the nearest
tenth for display. Display rounding does not change saved or derived
precision. Quantity editors accept leading decimals such as `.5`; `lb`
preserves exact supported fractions as fraction text, while `oz`, `kg`, and
`g` inputs use shortest round-trip decimal text without rounding. The same
fraction glyphs are accepted as input where fraction entry applies. Display
glyphs are slightly larger and vertically centered with optical corrections
where font metrics require them. Structured instruction
mentions remain readable inline buttons. Hover and keyboard focus reveal the
current scaled and converted amount in one square popup above the mention,
clamped to the visual viewport, with a strong background and small pointer
tail; click or tap pins it, and Escape or outside interaction dismisses it.
For a divided ingredient, portion mentions show the actual portion amount and
unit, while the `whole` mention shows the full amount and unit; neither uses
the reader's metric-only reduced-ratio shorthand.
The popup contains no nested tooltip and does not print. Scaling
controls retain the active scale and unit choices for print. Serves and Makes
stay in recipe metadata and update only after scale submission; Makes scales
its quantity without changing the authored thing text. The Scale icon is in
the Ingredients toolbar and opens a compact pane with Scale, To, Reset when the
value differs from its base, a filled Submit button, and a top-right close
control. The integer field is centered and has no spinner arrows. Escape or
close cancels unsubmitted changes; Scale uses the standard anchored picklist
keyboard behavior. Reset restores base servings and account-default units by
clearing all transient ingredient overrides. Volume and weight units stay
inline in natural recipe prose and open their own anchored picklist. Unit
tokens underline on hover on desktop and remain underlined on mobile. Print
follows the active presentation and hides reader controls and check-off state.
When both Count/Things equivalents are available, the stored Count/Things
quantity initially opens an anchored text picklist with a `Units` option;
selecting it shows both equivalent dimensions. Each physical unit picklist
offers Count/Things as an independent choice. Collapse back to the single
Count/Things display only after both dimensions are switched back. When only
one dimension is available and its preference is not Recipe, show the
equivalent initially and add Count/Things to that dimension's normal unit
picklist. Under Recipe preference, keep the saved Count/Things value initially
and expose the equivalent through the anchored Count/Things text picklist's
`Units` option. Keep the text controls visibly underlined,
keyboard-operable, and usable on mobile without hover or repeated icons.
Use concise `Count` or `Things` labels without `Recipe measurement` wording.
Do not add a separate `Recipe default` item to unit lists; the saved unit
remains selectable and restores that dimension's default display. Accessible
names identify the ingredient and current quantity. Switching is transient,
follows recipe scaling, and prints the active private-reader choices; public
readers do not expose the private Settings equivalents or density.
The saved presentation is an account preference, not recipe data.
Ingredient-first remains the required default for public share in Slice 22.

### Current implementation (DLC 05)

Settings provides Volume, Weight, and Temperature unit choices, with
Fahrenheit as the temperature default. Private instruction display converts
marked numeric temperatures to the selected unit and rounds them to the nearest
5 degrees. Public display retains authored units and rounds to the nearest
5 degrees in that unit. Unitless stove labels marked like `!medium low!` display
without delimiters; punctuation after the closing delimiter remains visible, so
`!medium high!!` displays as `medium high!`. Settings also provides independent,
named swatches for ingredient mentions, temperatures, and durations. Defaults
are blue, red, and orange respectively. **None** removes app-applied color and
emphasis while preserving readable content. Presets use dark colors selected
for contrast against the paper surface. Ingredient mentions use bold weight
and hover/focus underline when emphasis is enabled.

Authors mark durations by wrapping their text in equals signs, such as
`=10 minutes=`. The delimiters remain visible while editing and are omitted
from reader text; ordinary unmarked times stay unclassified. `F!400` and
`C!200` convert to the account's selected unit in private reader and print
output, rounded to the nearest 5 degrees. Fahrenheit is the default. The
authored token remains unchanged; public pages and print retain its authored
unit and round to the nearest 5 degrees in that unit. `!medium low!` displays
as `medium low` in private and public output without unit conversion. Reader
text keeps its authored meaning without clock or thermometer icons. Private
print follows account emphasis and includes inline instruction photos by
default. Separate print-only Settings controls can omit emphasis or inline
photos; neither changes the on-screen reader.

Typing `+p` opens a four-column thumbnail pane for the recipe's ready gallery
photos, anchored at the caret. It overlays the editor and opens above or below
the step according to available viewport space; there is no separate picker
button. Each thumbnail has a small, lower-right two-digit identifier that
remains stable when the gallery is reordered. Selecting one replaces `+p` at
the caret with `+photoNN` and returns focus to the editor with the collapsed
caret immediately after the token. Escape closes the pane without removing
`+p` and restores the caret after the trigger. Typing a valid `+photoNN`
directly also references that photo. Appending `-w<width>` sets its display width in pixels, with a
200px default; `-left` aligns it left instead of the default right. Explicit
widths are bounded by available content space, not a separate thumbnail cap.
If the requested width would leave less than 240px for text, render a bounded
block instead of a float. Modifiers
can appear in either order. Existing saved numeric widths remain readable,
but new input uses `-w<width>`. In reader and print content, the image is
aligned at the exact inline reference. Text before the reference uses the full
line where it fits. A photo marker at the beginning of a new authored line
starts on the following rendered line; inline markers retain the existing
wrapping behavior. Text after an inline photo and later photo-free instructions
wrap beside the float. Narrow screens use left-aligned blocks. Maintain at least
1mm vertical separation below every photo. `-topspace` adds one
instruction-text line-height of outer spacing above the photo; existing bottom
margin and inter-step spacing remain unchanged. The modifier preserves
horizontal spacing, float, and text wrapping. A later instruction containing
another photo clears below the existing float before placing its own image.
Floats end with the instruction list. The reference is supplemental, uses empty
alternative text, and has no caption or description. Removal confirms once and
atomically removes the photo and all references. Private and public readers
resolve the image only after their respective recipe authorization checks.

Clicking an instruction photo opens that image in the shared modal viewer at
intrinsic size, constrained to the available viewport without enlarging a
smaller image. The top-right close action, Escape, and clicking outside the
image dismiss it. The viewer displays one image; it does not provide gallery
navigation.

Indented instruction lists retain semantic nesting, sibling order, and mixed
ordered/unordered child lists in private/public readers and standalone output.

On screen, effective outer recipe-content gutters never exceed 96 CSS pixels
(one CSS inch) per side, measured from the available main-content area excluding
navigation. Overview, reading, Nutrition Per Serving, Notes, and other section
groups share their outer edges. Internal columns and nutrient indentation remain
intentional; print and paginated downloads retain their own page margins.

### Trash and baseline print (Slice 8 current implementation)

- Recipe detail places Print and Edit immediately after the tags, not beside
  the title or pushed to the far edge. The action-bearing line remains when no
  tags are assigned;
  both controls retain 48px mobile hit areas around their 36px visible buttons.
  In edit mode, a standard 48px icon-only `x` with a 24px icon in the header
  returns to view. Delete remains a separate text action below it and is not
  placed beside the detail actions or on recipe-list rows.
- Delete opens a native confirmation dialog that names the recipe and explains
  the 30-day restore window. Its confirm button has a trash icon and the concise
  **Trash** label, with 8px between the copy and action row to match the
  inter-button gap. Cancel and Escape leave the recipe unchanged. At mobile
  widths, center the dialog in the visual viewport, keep it within the viewport
  bounds, and reflow the buttons to fit its content width.
  At mobile widths, keep the dialog and both action buttons within the visual viewport;
  reflow the buttons to fit the dialog's content width.
- Trash is a dense responsive working list with deleted and purge dates and an
  explicit Restore action. Its empty state links back to the active Recipe Tin.
- Print uses the active detail content and a light paper layout. Ingredients
  use the same Standard-view formatter and ordering as recipe detail; app chrome
  and editing controls are omitted. Amounts remain unscaled and unconverted.

DLC 08 keeps recipe galleries visible on screen but omits gallery photos and an
open image viewer from print. Private print applies the two account-wide
print-only preferences; public print follows the current transient page
controls. Metadata becomes a compact wrapping summary, and the title, metadata,
ingredients, and instructions share a 1/4-inch print-page margin, following
the later DLC 09 margin contract. Screen gutters add no print padding. The reading
area keeps its active presentation and available-width layout, and `@page`
requests landscape while allowing a browser print-dialog override.

DLC 09 supersedes this baseline for **Print & Download → Print**: it prints the
same paginated landscape pages as the PNG and PDF exports, with 1/4-inch
margins, continuous instruction numbering, and page numbers. The shared
paginated header combines timing and equipment into a compact wrapping
metadata summary, separated from attribution by 8px. Labels and values keep
consistent alignment and breathing room. Instruction photos use balanced
12px vertical margins, and their list numbering continues across page breaks.
When ingredient pagination ends before the instructions, remaining
instruction-only pages use the full content width.
Ingredient-set headings remain visually distinct from ingredient names, with
preparation specifics on a separate indented line. Standalone HTML stays
responsive and unpaginated, with a larger label/value scale and the same
metadata and attribution spacing.

### History (Slice 23 current implementation)

Recipe and publication detail place a labeled History link after the record's
content. The history page is an unframed, newest-first ordered list with a
separate heading, timestamp and actor for each event. Changed fields use a
definition list with readable before/after values; long values wrap within the
content width, and the two-column field layout becomes one column on narrow
screens. A visible Back link returns to the active record. Empty history uses a
compact message; public recipe pages have no history link or event content.

## Install and offline (Slice 24)

The installable app uses the browser's native installation affordance; it does
not add an in-app install prompt. When offline, the root page lists at most 10
recently viewed active recipes as native links. An offline detail is a
read-only snapshot with the app's responsive recipe styling and a visible
status notice. It omits photos, scripts, forms, and server-dependent controls.
An online private-recipe navigation that renders not-found invalidates its
offline snapshot, including streamed HTML responses that retain HTTP 200 and
carry `noindex`. Uncached routes show a generic offline message. Sign out
clears private snapshots before ending the server session; if cleanup fails,
the Account menu keeps the session active and offers retry. Physical-device
installation steps remain part of Slice 25.

## Public Recipe View (Slice 22 current implementation)

The guest recipe page has 24px horizontal gutters and a centered content width.
Below the title, label the account `In <username>'s recipes`. When a
publication is present, prefix its name with **From** followed by a space to
distinguish the recipe source from the public-link account. Preserve the
existing publication styling and location suffix.
For an active linkable recipe, render the allow-listed Pre-recipe Prep field in the
same bordered callout before ordered steps. Resolve its ingredient references
against the public ingredient rows and render marked durations as emphasis.
Include it in public print and downloads; keep personal Notes and all other
non-allow-listed fields absent.
Use text-labeled **No emphasis** and **No instruction photos** toggles; both
start unpressed, change only the current page, and reset on reload. They affect
the visible public recipe and its print output, preserve authored Markdown
formatting, and do not read or change account preferences. On narrow screens,
keep the icon-only Print action at the far-right edge of the title actions at
every width, with a 48px touch target, accessible name, tooltip, and visible
focus. Put the text toggles before Print on desktop and below the title on
narrow screens. When the recipe has a serving count, append
`- serves n` to its title, separated by a space, in regular 16px text. Do not
repeat Serves in the separate metadata summary. Show Makes beside Serves in the
public title; scale only its quantity and preserve its authored thing. Standalone
output retains both values beside the recipe name.

Public photos use the shared featured-image gallery: show one selected,
framed feature image and, when there is more than one photo, compact selectable
thumbnails. Select the primary photo by default, falling back to the first
photo in display order; do not show every photo as a large image. Limit the
feature image to 420px wide and `min(280px, 60vh)` high. At widths above 760px,
position the gallery beside the Times and Equipment summary; at 760px and
below, stack the summary after the gallery. Keep Ingredients below this
overview. Selecting a thumbnail changes the feature image; clicking the feature
image opens it in the modal viewer at intrinsic size, constrained to the
viewport without enlarging a smaller image. The top-right close action, Escape,
and clicking outside the image dismiss it. The viewer does not provide gallery
navigation.
Print omits gallery photos and controls, reflects the visible inline-photo and
emphasis states, and requests landscape. Public metadata and reading content
use the available width with outer gutters capped at 96 CSS pixels per side
and aligned section-group edges. See [Slice 22](slices/build/22-public-links-and-privacy.md)
for the public data and interaction contract and [DLC 08](slices/updates/dlc/dlc-08-recipe-public-and-print-layout.md)
for the print and responsive-width contract. On desktop, public recipe actions
form a compact grid: Save to Recipe Tin, Download, and Print occupy the first
row in that order; Page Settings sits below Print at the right edge. Print is
immediate, while Download opens the HTML, PNG, and PDF choices. The public
output and Save icons use the filled leaf treatment. At 640px and below, keep
the combined Print & Download menu to the right of Save, with Page Settings
directly below that menu. Keep each mobile icon visually 36px square with a
48px hit area. Private recipe output controls retain their existing Print &
Download menu.

Public pages show the resolved recipe Author as a plain-text `By {author}`
byline directly beneath the title. It is not a profile link and appears only
on an active, linkable recipe. If the Author matches the sharing account's
public username, omit the redundant `In <username>'s recipes` context;
otherwise retain that context, including for **Unknown author**. The public
projection does not include account identifiers or login email.
Public photo URLs use the application-controlled photo endpoint, which checks
visibility for each request and returns non-cacheable image bytes rather than
a signed Storage URL.

DLC 31 shows **Save to Recipe Tin** only after a signed-in User session is
verified. Present it as a clearly named Save icon beside the public output
controls, using the desktop and mobile action-grid layouts above. Keep the
title and byline on the left, opposing the controls on the right in the same
header row. Keep the Save icon in its original grid position after success,
showing a disabled saved indicator so the remaining controls do not shift.
Place success and recoverable error feedback left of Page settings, right-aligned
to that control with an 8px gap and vertically centered on its icon. Keep the
feedback out of layout flow so it does not add a row or shift the header; it
must not constrain the title or overlap it. On narrow screens, use compact
visible success and failure labels while preserving the full status and error
announcements and saved-copy link for assistive technology. Keep the saved-copy
link underlined when idle so its link affordance is clear.
Let the public header reflow rather than compressing the title or creating an
oversized action row.
Show nonblocking progress and a success link to the private copy. A repeated
save after reload opens a confirmation dialog with **Open saved copy** and
**Cancel**; cancel leaves the User on the public recipe. A matching copy in
Trash is not active: saving creates a fresh copy and leaves the trashed recipe
untouched. Visitors without a verified session retain public reading and
output but see no save or sign-in action. Keep the action and status usable
without horizontal overflow at mobile widths.

When a signed-in User opens their own active public recipe, keep Save visible.
Submitting it shows `You already have this recipe. Use "copy" if you wish a
duplicate.` in the existing accessible feedback area. Do not add a private-copy
link or shift the public header; preserve the current compact mobile feedback
and full screen-reader announcement.

## Publication Editing

Publication detail shows the cover without an edit trigger. Its action row
places the square `Edit publication` pencil at the left and the compact Add
Recipe link at the right. The pencil has a 48px hit area, page-paper background,
leaf-green border matching Add Recipe, and visible focus. It
opens a native modal dialog, focuses the Name field, displays the fixed
publication type, and shows only the fields for that type. The edit pane places
the interactive cover image and its pencil beside Name. Name keeps the same
visible label and bordered input treatment as the other fields; allow 17px
between the cover button and field so the pencil's 5px overhang leaves 12px of
visible space. Other fields retain the established content-sized form layout.

Save and Delete remain visible text actions. Delete opens the publication
deletion confirmation; it replaces Cancel in the edit pane. Delete is
left-aligned and Save is right-aligned, with equal rendered widths on desktop
and mobile. At mobile widths both buttons retain 48px height and use 10px of
padding on every side. The top-right close control and Escape discard the draft
and return focus to the edit action; invalid data and version conflicts keep
the dialog open with an announced error and the draft preserved. The form
scrolls within the viewport without horizontal page overflow. Cover management
remains a separate interaction in the edit pane, bound to the same publication.

## Publication Cover Fallbacks

When a Book has no cover image, show a light-blue book-shaped rectangle with a
dark-blue border and italic title text sized to fit. When a Magazine has no
cover image, show a white magazine-shaped rectangle with a black border and
normal title text sized to fit. A saved cover replaces the fallback in the
publication detail and Explorer.

The Recipe Tin uses the sign-in illustration at
`src/app/images/logo_detail.png` as decorative cover artwork; the adjacent
publication name supplies its accessible name. This changes only the Tin
artwork, not Book, Magazine, or Site covers or their saved framing.

Uploaded covers show the whole image within their reserved frame by default,
preserving its aspect ratio without automatic cropping, including in the compact
mobile Grid. When an owner saves framing, use that reversible crop consistently
in every cover display.

Publication covers are managed from the cover itself: in edit mode, the image
is a quiet clickable target with a lower-right pencil affordance and a
desktop-only hover border. Its management pane stages selection or removal
until the person submits; Cancel discards those pending changes. Device image
selection is available on desktop and mobile, while a separate camera action
is shown on mobile. The image, camera, and remove icons share a toolbar row
with Cancel and Submit right-aligned. Canceling the system picker leaves the
management pane open.

Recipe creation reuses the compact photo-manager trigger at the right edge of
the Name row: show the first staged photo with a corner pencil, or a camera icon
when empty. Keep file selection and paste controls inside the **Manage recipe
photos** pane, not inline with the form. The pane stages photo selection and
removal until Done, while Cancel restores the photo draft from when it opened.
Offer device selection and a camera action on mobile, plus a labeled paste area
for Ctrl+V/Command+V; on mobile, tap and hold the area and choose Paste. Do not
add a separate clipboard-paste button.

Publication creation places a cover-shaped control at the upper right of the
Publication type row; activating it opens the **Manage publication cover**
pane. That pane offers device selection and a labeled paste area that accepts
Ctrl+V or Command+V; on mobile, tap and hold the area and choose Paste. Do not
add a separate clipboard-paste button. Keep both panes free of horizontal
overflow on narrow mobile. Done stages the selected image or photos in the
creation form until Save; Cancel restores the previous draft. Clipboard
validation errors do not replace a valid selection, and paste outside an open
pane is not intercepted.

Show the same optional, labeled Author field for Book, Magazine, and Site in
publication creation and editing. Reuse its content-sized field styling and let
it wrap with the other type-specific fields on narrow screens.

Recipe detail presents the primary photo centered before recipe content,
preserving the source or saved-crop aspect ratio and capped at 280px high on
desktop, 240px on tablet, and 144px on narrow mobile. Apply saved framing to the
featured photo and its viewer without stretching the crop; with no saved crop,
preserve the complete image. Square thumbnail
buttons for all photos, including the featured photo, sit below it; keep the
buttons square while each image border follows its rendered proportions.
Selecting one temporarily changes the featured photo without changing primary
status or stored order. The numbered controls
expose selected state and work with keyboard activation; images remain
decorative with empty alternative text. In edit mode, the action beside the
recipe name shows the primary photo contained in a compact thumbnail with a
corner pencil, or a camera icon when no photo exists, and opens photo
management. Keep letterboxed areas around a photo transparent so the page
surface shows through. Put the border directly on the rendered image so it
follows the image's proportions, with the pencil attached to its lower-right
corner; retain the white camera-only control. The pane has a
three-column mobile grid, immediate remove and reorder behavior, a
rounded muted-orange default outline and attached `Default` tab, two-dimensional
dragging, and Ctrl+Arrow keyboard reordering. Images are decorative and have
empty alternative text; do not add descriptions or captions. A dashed Add photo
tile shares the image-slot dimensions. At a 352px viewport, the management pane
is 328px wide. Each image slot is about 84px; the 19px column and 21px row gaps
make room for the overlaid 21px remove and framing controls without horizontal or vertical
scrolling. The sizing is `(328 - 2 × 12 - 2 - 11 - 2 × 19) ÷ 3 ≈ 84px`,
accounting for the pane border, padding, and remove-control overhang.

On desktop, the pane heading and action status share a row, with status
right-aligned. Below, paste guidance sits left and the photo count right. On
mobile, action status is right-aligned opposite the left-aligned photo count.
Paste guidance is non-interactive text on desktop; on mobile it is a touchable
paste target explaining tap-and-hold. It is excluded from Tab navigation but
remains touch-focusable. The camera action shares the Name row and aligns right
on desktop; on mobile, it matches the Name field's height. The Add photo tile
and overlaid remove controls are the photo-management actions. Each photo also
has an explicit framing action that opens the crop editor; it does not change
primary status or photo order. On mobile, Add photo and Done share the bottom
row, with Add photo left and Done right.

The crop editor shows the uncropped source inside a bounded viewport, with its
canvas fitted to and rotated with the source image. It offers Free, Original,
Square, 4:3, 3:2, and 16:9 choices in the shared mobile-safe Picklist. Common
ratio labels follow the active crop frame, so portrait crops show 3:4, 2:3, and
9:16; Original follows the rotated source image.
Desktop wheel zoom, touch pinch zoom, image dragging within the frame, one
counterclockwise 90-degree rotation action, Reset, Cancel, and Apply remain
available at mobile widths. Keep the pane free of visible control headings
while preserving accessible control names. The compact ratio picker omits its
selection checkmark; rotation is icon-only with no numeric degree readout. At
narrow mobile widths, keep the ratio, rotation, Reset, Cancel, and Apply
controls on one row when space permits. The photo framing action is a compact
corner icon opposite Remove, with a larger invisible touch target.
Recipe Apply saves immediately; publication-cover Apply stages the framing
until Submit. Cancel discards the current framing draft. Outside the editor,
the complete source is shown with Fit/contain unless framing was explicitly
saved. Saving framing generates versioned official display files while
retaining the source for further edits and reset. The existing image viewer
shows saved framing and retains its single-image close behavior without
gallery navigation.

## Find Recipes (Slice 17)

### Current implementation

The global recipe search and publication-scoped recipe results share the same
List and Grid presentation with fields appropriate to each explorer. Slice 19
added per-context List-column visibility and desktop widths. On desktop,
headers are 16px, sentence case, left-aligned, and aligned with their values,
except Rating, Star, and Heart headers and cells, which are centered
horizontally and vertically. The Rating header reads “Rtg”; chooser and filter
menus use “Rating.” The header has no zebra fill. Publication data rows alternate a subtle leaf tint against
the neutral table surface, starting with a tinted first recipe row; the fill
spans the full row. Desktop row separators run continuously across column gaps.
Recipe links stay regular weight and underline on desktop hover or keyboard
focus. On mobile, the table header is hidden, the recipe name occupies its own
first line, and the remaining labeled fields wrap without horizontal page
scrolling.

Find Grid appends recipes in bounded batches as the user scrolls near the end
of the loaded cards, without removing earlier cards. Keep the matching count
visible and provide a keyboard-accessible **Load more** control; preserve
loaded cards and offer **Retry** if a later request fails. Show loading and
completion status without moving focus. Find List and Details and publication
explorers retain their existing pagination. See
[Effort 9](slices/updates/effort-9-screen-worth-in-tile-mode.md).

Vertically center all Details header contents and body values, including
optional columns and headers with filter or sort controls. No body columns are
top-aligned by default. This does not change horizontal alignment.

In Details tables, render the **Will not try** State text in tomato red; leave
other states and List/Grid metadata unchanged. In a publication's Details view,
keep the recipe title linked to its reader and add a separate pencil-icon Edit
link in the Name cell that opens the recipe editor. Keep its accessible name
and title specific to the recipe, keyboard focus visible, and the 44px target
available in the responsive Details layout without causing horizontal page
overflow.

Find's Search mode and each publication's recipe list include immediate Star
and Heart filter controls beside their explorer controls. Query has no quick
marker filters; it provides staged Starred and Hearted fields instead. Reuse
the shared custom marker artwork instead of emoji; active and hovered controls
use the corresponding gold or heart-red accent over a faint, paper-mixed
background. Match button size and shape to neighboring toolbar controls.
Accessible names describe each marker-only filter, and enabling both requires
both markers. Search filters remain separate URL-backed criteria; publication
filters also remain scoped to their publication. On mobile, place Search
filters to the left of the view controls on the same row, and keep publication
filters below the view and column controls. Keep Choose columns attached to the
view controls and publication actions beside them, without overlap. Visually
order the marker filters Will not try, Heart, Star on desktop; retain Star,
Heart, Will not try on mobile. Keep each control's accessible name and pressed
state unchanged. Keep the Will not try filter's pot unfilled in both states;
set its X to ink while off and retain tomato while on. Other uses of the shared
icon stay unchanged.
In publication recipe explorers, place the staged Tag Type control after the
marker filters. On mobile, keep the marker-filter group left-aligned; the Tag
Type control follows it rather than shifting the existing controls right.
Add an optional, immediate **Will not try** toggle to the same Search-mode
filter group in Find and publication recipe explorers. It starts on and
includes that State; turning it off excludes only that State. Give it the
persistent accessible name **Include Will not try recipes** and an accurate
pressed state, and preserve the other URL-backed criteria. Use the same
decorative pot-with-red-X icon as the Made-unavailable indicator. Query
continues to use its staged State filter.
Marker-column headers use the same artwork with screen-reader labels.
On mobile Details in Find, replace the horizontal per-column filter bar with a
field picker and Filter button. Offer only filterable columns that are
currently visible; every visible recipe column is filterable, and changing
column visibility updates the picker immediately. Show **Clear all** at the
opposite end of the mobile Details column-filter row; in mobile List/Grid and
all desktop Find views, right-align it in the shared result-controls toolbar.
Show it whenever any filter is active. This result-toolbar **Clear all**
applies immediately. Use a consistent 40px height for every Clear all
control.
Clearing removes Query, main-ingredient, marker, and
column-value filters while preserving the Search text, current mode, sort, and
view; reset pagination. Use a pale-green hover treatment and retain the visible
gold keyboard-focus outline. In Details view, match the Clear all border color
to the column picklist border. On desktop Details, do not show a filter icon in a column header. An ordinary
click on its sort link sorts the column; right-click, touch long-press (cancel
on pointer movement or cancellation), and the Context Menu key or Shift+F10
while the sort link is focused open that column's staged filter menu. Keep the
sort indicator beside its label. Every visible Details header remains
sortable; a new sort starts ascending and repeated clicks alternate direction.
In publication Details, show a desktop **Clear columns** action in the shared
result-controls toolbar whenever column filters are active. It clears only
column-value selections and column-comparison filters, preserves publication
scope and other filters, and resets pagination. At 720px and below, keep the
same action in the mobile column-filter row and do not duplicate it in the
toolbar. Keep Find's **Clear all filters** global behavior unchanged.
Tags facets list individual assigned tag names, not combinations; selecting a
tag matches recipes assigned that tag even when they have additional tags.
In the staged Tags column filter, place **All Tags Types** and **Result**
selectors side by side at equal widths on one row within the existing pane.
Scope narrows the checklist; **Any** matches any selected tag and remains the
default, while **All** requires every selected tag. Blank matches untagged
recipes in Any and is exclusive in All; when switching Any to All with Blank
and tags selected, use a labeled, described choice dialog with Keep selected
tags, Keep Blank, and Cancel actions. Keep the dialog keyboard-operable with
focus entry and return, and expose disabled Blank/tag choices semantically.
Changes remain staged until Apply, and the controls and dialog must fit
desktop and mobile viewports without clipping or page overflow.
Keep Details column gutters compact: use a 0.75mm table gutter and 3px
horizontal header insets. Default recipe column widths fit the label and sort
indicator plus compact insets, while explicit saved widths remain unchanged.
Keep the 18px resize hit target clear of the indicator; ordinary columns may
shrink to 40px, while Rating stays at least 64px and Star/Heart at least 56px.
Allow header labels to wrap at spaces, never within a word; let the table scroll
horizontally rather than force a word break or page overflow. Keep the mobile
List-columns chooser within an 8px viewport inset and its options vertically
scrollable.
In the mobile column-value popover, keep the values
independently scrollable and place Select all/Deselect all beside Apply in a
shared footer so both actions fit on short screens.

The shared View-and-sort control group puts View first, then Sort and direction,
in its visual and keyboard order. Give View the group's left border and outer
left corners; Details contains only View. Keep Choose List columns attached to
the group's right edge. In Find's mobile Search and Query, this is the Left-hand
order. Right hand mirrors the complete group to Choose columns, direction,
Sort, View and aligns it right. Swap DOM order as well as visual placement,
retain attached borders and outer corners, and keep menus within the viewport.
Do not flip text or directional icons. Other explorers and desktop retain
their established order.

Find's Query mode includes **Starred** and **Hearted** boolean fields. Each uses
single-value **Is**/**Isn't** operators with **Yes** and **No** choices, and
query criteria remain visible and editable after submission.
Query rules stay staged while their values are edited, removed, or cleared.
Multi-select Value buttons list every selected value, comma-separated. In the
compact mobile row, keep the trigger on one line and truncate overflowing text;
retain the full selection in its accessible name, without a checkmark in the
closed trigger. Keep selected-option checks in the open menu. Expanded rows show
the full selection and wrap it within the available width; keep the remove
control after Value at the end of the row, wrapping Value content as needed to
keep them together.
An empty multi-select Value button says **Select**. Number Query rows in a
compact leading rail. On mobile,
keep the number, Field, Operator, Value, and the
half-size remove button on one row. Give numeric filters a three-character
Operator and a Value sized for four digits; give text filters a four-character
Operator. Abbreviate the selected Operator label to fit, while retaining the
full label in the option menu and title. Let Field and Value use the remaining
space,
leave 1mm between adjacent controls, and keep the remove button vertically
centered with 1mm clearance after Value. For **Between**, place Through on its
own row below; numeric Through values also fit four digits. Bound multi-select
menus to the viewport and scroll long option lists inside the menu.
On mobile, show each rule number beside a right-pointing caret; tap it to rotate
the caret downward and let the row controls size to their labels/current values
and wrap as needed.
Keep at least 1mm of internal horizontal padding on each side of the Operator.
Tap again to restore the compact single-line row. Keep 1mm between the number
and caret control and Field.
Switching between Search and Query clears the criteria from the mode being left
and refreshes the results without those criteria. The right-aligned **apply**
button uses italic serif type, submits complete criteria, and is disabled while
any rule is incomplete. Vertically center **Add rule** with the **Clear all**
and **apply** buttons on desktop and mobile; keep **Don't auto-select columns**
on its own row below them. **Clear all** is a matching outlined button with
inverted colors and clears only the staged rules. Enter in a complete rule
applies the same query, and applying an empty rule set clears the current query
refinements.

The **Advanced Rules** link is left-aligned below the query action row on
desktop. Only in Details, show the auto-column checkbox opposite it and apply the query's
matching List columns when available. List and Grid neither auto-select
columns nor show the checkbox. On mobile, abbreviate the Details checkbox to
**Don't add cols.** The pane uses the paper surface, a numbered read-only
rule list, and a labeled expression field; Add stages its expression, Clear
empties only the pane draft, and Cancel, X, Escape, or outside-click discard
pane edits. Keep initial input focus, cyclic keyboard focus, and focus return
to the link. Bound the pane to the visual viewport, including keyboard-driven
resizing and scrolling.

Show the entered logic in italics to the right of the Advanced Rules link on
the same row on desktop, with matching font size. Align both text bottoms with
the **Don't auto-select columns** label, and vertically center the expression's
remove X and checkbox with their respective text. On mobile, right-align the
link on the same row as the expression above the rule rows. If
the expression does not fit beside the link, place it below and wrap it as
needed. Use the full row width for a wrapped expression, right-align its text
against the remove X, and align the X with the ordinary rule remove controls.
In Details, keep the shortened **Don't add cols.** checkbox opposite Advanced
Rules on the mobile row.
When the link and expression share a mobile row, vertically center the link
text, expression text, and remove X together without shrinking their touch
targets. Keep its remove X 2mm after the expression. Removing it clears staged logic
without removing rules or changing results; return focus to the link.
After the first Query submission, use a pale yellow background to identify
changed field controls and highlight only changed expression text. Attach
visually hidden “changed, not yet applied” descriptions to changed controls and
the expression group. Keep the entered expression unchanged while edits are
staged. Keep rule numbers stable; place **Rule deleted** in the deleted rule's
numbered slot in both the builder and Advanced Rules pane. New rules append
after the highest slot. Include a visually hidden description that the deletion
is pending and references may need repair. After the first Query submission,
highlight the deletion and retain it after an empty query as well. Clear staged
indicators and compact active rule numbers only when the main Query is applied.
On mobile, preserve the ordinary rule-number column and row height for deleted
slots, and vertically center **Rule deleted** in the reserved slot.
List unused active rule numbers explicitly in validation errors, reject
references to deleted slots, and update surviving expression references by
stable rule ID on apply. Show “Remove or replace the deleted rule.” beneath
the Advanced Rules link and immediately in the pane. On mobile, center the
message and keep it at next-line spacing. Use one size smaller than the link,
regular weight, and do not repeat the rule number. Color each deleted number
token red in both the builder summary and editable expression until it is
corrected.
Disable query apply while logic is invalid, preserving the draft for repair.
Clear all clears both staged rules and staged logic.

Below the Search field, a left-aligned **Main ingredients only** checkbox
(18px leaf-accented box, 14px regular label, 44px tap target on mobile) limits
the text query to recipes whose `Main` ingredient names match it. When the
search field has text, toggling it reruns the search immediately; otherwise it
applies on the next search. The option is URL-backed (`main=1`) and carried
through sort, view, pagination, marker, and column filters, but it is not part
of remembered explorer state and clears when switching to Query. Query offers a
matching **Main Ingredient** multi-select field after **Ingredient**, with the
same **Is**, **Isn't**, **Has**, **Has Any**, and **Doesn't Have** operators.
It also offers numeric fields for Calories and the other fourteen standard
label nutrients through Potassium. Filters and sort choices use the rounded
per-serving estimate; a nutrient becomes a sort choice when its column is
visible. Optional vitamins and minerals are excluded. The fifteen values are
optional List columns, hidden by default.

Find Search and Query also offer **Made** as a numeric field and **Last Made**
as a date field. Made supports numeric comparisons; Last Made supports
explicit-date comparisons and empty/not-empty checks. The values are structured
filters, not free-text search terms. Add Made and Last Made as optional,
filterable columns in Find and each publication recipe list, hidden by default.
Use numeric operators for the Made column and date operators for Last Made
rather than faceting every distinct timestamp. Last Made uses an explicit
cutoff date; rolling relative windows are deferred. When an applied Query
matches either field, Find Details auto-selects the corresponding column under
the existing behavior unless the user opts out. Before then, both columns
remain hidden. While State is **Will not try**, treat Made as absent (blank
column and no numeric-filter matches) and Last Made as empty in detail, Find,
and publication lists, without clearing stored values. Sort both as absent
too. If State returns to Tried, show the preserved values. While State is
**Want to try** or **When needed**, Made is zero and Last Made is empty in
filters and sorting, even when prior values remain stored. The first successful
Made tap resets them to one and now; returning to Tried before that tap restores
prior values.
For Tried recipes, show the local date only in the Last Made column; keep the
local date and time visible on private detail.
Publication-list filters remain scoped to their publication.

In Details, applying Query automatically shows matching List columns when
available, unless the user checks **Don't auto-select columns** for that
application. List and Grid do not auto-select columns and do not show the
checkbox. Keep the Details checkbox below the shared **Clear all** and **apply**
button row.
Header clicks in Details sort the corresponding column, starting a new sort
ascending and alternating direction on subsequent clicks; the separate Sort
and Sort Order controls are omitted in Details. Center Rating, Star, and Heart
headers horizontally within their visible columns while keeping all headers
vertically centered.

On desktop, when Rating is shown, the private recipe-detail toolbar places Star
and Heart before Rating, with Rating immediately before Share. When it is
absent, do not reserve its slot; shift Star and Heart right into the freed
space. The remaining actions are privacy, settings, print, export, duplicate,
and edit. When Rating is shown on desktop, center the Star and Heart icons
vertically on the midpoint between the thumbs-up palm's top and bottom lines.
Move only their icons; keep their 36px button frames aligned with the toolbar.
Leave the marker alignment unchanged when Rating is absent or on mobile.
Rating uses a 36px
vector-hand glyph in its matching action frame, not an emoji glyph; match the
Export glyph's line weight and center the complete signed value, including its
minus sign, in the palm. Zero uses the filled palm-down hand; the unrated
recipe action uses an unfilled yellow thumbs-up with `?` centered in the palm.
For the clear state, move the thumbs-up hand and `?` down 1px together without
moving the action frame.
For negative scores, move the thumbs-down hand and signed score together 12px
down within the unchanged action frame. For positive scores, move the
thumbs-up hand and in-palm score together 1px down; center the score 2px to
the right within the visible palm, without moving the action frame.
At mobile widths, move the complete Rating hand and in-palm mark 1px farther
down together, leaving the 36px trigger fixed.
Keep the picker's Clear action text-only and reduce its horizontal padding to
5px per side. The glyph is supplementary. The picker offers the DLC 43
score/label pairs from 5 at the top to -5 at the bottom, with a separate Clear
action after them.
Page Settings uses the filled treatment of Print & Download; Duplicate uses
the outlined treatment of Edit. Duplicate sits immediately before Edit. On
mobile, use even 4px gaps between the six first-row actions, keep Can Link at a
compact 60px width with equal spacing around its label and switch, and put
Page Settings before Edit in the first row. Put Star, Heart, Made when
available, and optional Rating in that order on the second row. Keep Duplicate
in the far-right column, aligned with Edit. Vertically center Rating with the
marker buttons in the second row. Center the complete Rating hand-and-palm
artwork horizontally on the Print & Download button above it; move only the
artwork, leaving its 36px trigger and enlarged mobile hit area fixed.
When Rating is present, keep the visible gaps from the Heart control's outer
edge to the Made pot and from the pot to Rating artwork equal within 1px; move
only the Made glyph, leaving its trigger and 48px hit area fixed.
At mobile widths, keep the visible bottom edge of the Made pot aligned with
the bottom edge of the Heart control's outer border.
Move the complete Rating hand and in-palm mark 1px farther down at mobile
widths, without moving its trigger.
Right-align Rating feedback 4px
beneath the action controls in the shared action-feedback region without
shifting page content. Dismiss success feedback after five seconds; keep
pending feedback visible while saving and errors visible until the next action.
When Last Made is below a stacked toolbar, reserve space between the controls
and Last Made for Rating feedback, including a wrapped error.
On mobile, keep the photo gallery just below the feedback text, or below Last
Made when it appears after Rating feedback in a stacked toolbar, and leave the
feedback background transparent.
In the Rating picker, tint positive and negative score values and labels with
slightly darker shades of their associated hand line colors. Right-align only
the integers, keep labels centered, and center Clear with the other labels.
Give the desktop picker 10px of left margin and keep it centered on narrow
screens. Shift only the `Needs work` label slightly right so it balances the
gaps to `-1` and its checkmark. Use stronger-yellow text for zero and Clear,
and keep the picker fitted to its compact content with 5px of horizontal space
on each side.
Column resize handles retain their existing hit area and show one centered line.

Grid uses responsive 220px minimum columns with 12px gaps; five columns fit
when the grid has at least 1,148px of usable width. Desktop cards are 234px
high, while mobile cards size to their content. Use a true checkerboard:
alternate card colors across each visual row and flip the starting color on
the next row. Keep this pattern correct as responsive columns reflow, with a
shared restrained shadow. Show the actual default recipe photo with Fit/contain
unless it has saved framing; keep its 144px image area transparent and the recipe
title visible directly below. Keep the image slot consistent across cards. Center
each complete image frame in that slot, but do not attempt to auto-center its
subject: source composition and intentionally offset saved framing can place the
visible subject left or right within an otherwise centered frame.
In publication Grid, keep the image, title, and metadata in separate layout
spaces. On desktop, place State and its active opinion together on the left
(`Try ~ Specific occasion` or `Tried ~ Favorite`) and right-align positive
total time. Show Enthusiasm only for Want to try and Verdict only for Tried.
When opinion is absent, show State without `~`; when total time is null or zero,
omit the duration. Preserve the existing mobile opinion treatment. Find Search
and Query use their separate two-line metadata layout described above. In
publication Details, leave the zero Total Time cell blank and retain `—` for
null. Preserve the same result data between List and Grid. On desktop, card
titles underline on hover or keyboard focus.

## Explorer Columns And Widths (Slice 19)

Find, Library, and publication recipe explorers expose a small settings icon
button for List-column visibility. Give it the accessible name and tooltip
“Choose List columns.” Preserve each explorer's current default columns and
keep Name visible. Visibility changes apply immediately and persist per account
and exact explorer context; they do not depend on the active search URL or
change its filters. The chooser remains available when switching to Grid, but
only affects List presentation.
On mobile, keep the chooser within the viewport and allow its options to scroll
vertically when they exceed the available height.
On desktop, clamp the chooser to the viewport when it opens or resizes; page
scrolling moves it with its trigger without changing its horizontal position.
When viewport clamping makes the open chooser overlap fixed navigation, keep
the chooser above the navigation; an open account menu remains above it.
When the chooser is omitted in List or Grid, keep the View group’s outer
right border and radius; when it is rendered, retain the divider between View
and Choose List columns while keeping both groups connected.

On recipe Details tables, drag a visible column divider to resize. Center
Rating, Star, and Heart values and headers in both axes, accounting for the
visible divider spacing; retain 64px as Rating's minimum and 56px for each
marker column. Use each recipe column's configured minimum and maximum widths:
in Find, ordinary columns including Name can shrink to 40px. In publication
Details, keep Name at least 120px so its wrapped title and 44px Edit target fit
with their 4px gap and at least 72px for a title word. Constrain the desktop
title row to its available link width and clip any single word wider than that
slot without breaking the word. Other ordinary columns can shrink to 40px.
Non-Name text columns, including State, URL, and Occasion Details, share a 320px
maximum; retain narrower configured maxima for structured numeric and date
columns, and cap Name at 720px. Keep the 18px resize hit target clear of the header label and
sort indicator, with equal 3px horizontal insets. The measured header minimum
must fit its label and sort indicator without breaking words. When the recipe
table exceeds its viewport, scroll horizontally within the table instead of
compressing headers or values, and show a small italic hint above the table
explaining that Shift+scroll or a sideways trackpad swipe reveals more columns.
Hide the hint when the table fits, and keep the page itself from scrolling
horizontally. On desktop, table row separators span the full row across column
gaps instead of breaking at each cell.

Double-clicking a visible column divider fits that column to the widest content
among body rows intersecting the viewport, including the header label and sort
indicator as a minimum. Clamp the result to that column's configured bounds and
do not fetch more rows. Show a divider on the left edge of Name; double-clicking
it fits all visible columns by the same rule. Persist fitted widths through the
existing explorer preferences.

Keep the Details header row at the top of the desktop viewport while recipe
rows continue scrolling beneath it; synchronize it with horizontal table
scrolling. The visual sticky copy is hidden from the accessibility tree and its
controls are removed from sequential Tab order; keep the original header
keyboard-accessible. At 720px and below, do not show the sticky copy or resize
handles; preserve the responsive rows with hidden table headers and no
page-level horizontal scrolling.

Show the column-resize cursor at the divider and support mouse, pen, and touch
pointer input. Use a touch hit area centered on the visible divider. Width
changes apply during the drag and persist when the pointer is released.
Resizing and auto-fit are pointer/touch-only and have no keyboard equivalent;
the chooser, search, filters, sort, view, and other explorer controls remain
keyboard-operable. A failed preference save leaves the current layout usable
and announces that the change was not saved.

## Accessibility And Interaction

Use semantic controls, visible focus, readable contrast ($\ge 4.5:1$),
keyboard-operable controls, and touch-sized mobile targets. Do not depend only
on color: density-derived values use a tinted amount field and visible
calculator icon, with an associated screen-reader status that announces
`Derived from density`. Provide clear empty, loading, error, confirmation, and
destructive-action states in every implemented UI slice.

## Required Future Detail

Before building a UI slice, document the screen's information hierarchy,
responsive behavior, key states, destructive confirmations, component anatomy,
acceptance screenshots, the object's action entry point, whether changes are
staged or immediate, keyboard and touch paths, system-picker cancellation,
and mobile geometry including overlaid controls. The current visual foundation
is a working direction, not a locked design system: DM Sans Variable, a light
paper surface with a subtle ruled texture, dark ink, navy, leaf green, tomato
red, and muted gold.
Refine typography, color, icon usage, and spacing as screens are designed; do
not treat these initial choices as final tokens.
