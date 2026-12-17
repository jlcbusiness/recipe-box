# Recipe Box First-Draft Specification

> **Document authority:** The [comprehensive reference](comprehensive-reference.md)
> and its linked topic pages are the canonical product requirements. This spec
> is the high-level strategy summary and must always defer to that reference
> series. If they disagree, the canonical reference wins and this spec is
> corrected. Read this spec first, then open only the topic pages the current
> work needs.

| Topic | Planning document | Use it for |
| ----- | ----------------- | ---------- |
| Product behavior | [Comprehensive reference](comprehensive-reference.md) | Canonical requirements and detailed behavior |
| Data structure | [Data model](data-model.md) | Entities, relationships, and constraints |
| Design philosophy | [Design philosophy](design-philosophy.md) | Durable product character, visual language, and interaction principles |
| Visual design | [Visual design guide](visual-design.md) | Verified screen contracts, layout, interaction, and responsive direction |
| Decisions | [Decision log](decision-log.md) | Accepted choices and their rationale |
| Delivery | [Delivery roadmap](delivery-roadmap.md) | Slice order, scope, and progress |

## Product

Recipe Box is a private, relational recipe application with database-backed
links, configurable data, and Azure DevOps-style information density.
See [comprehensive-reference.md § 1](comprehensive-reference/00-foundations-and-delivery.md#1-product-vision-and-paradigm).

It is a TypeScript web application built with Next.js and React on Vercel.
Supabase Postgres provides relational data, authentication, and search.
Private Supabase Storage buckets hold covers and recipe images. The web app is
an installable progressive web app; native mobile clients are future work.

Desktop is keyboard-first and optimized for data entry, detail, and queries.
Mobile is touch-first and optimized for quick lookup, entry, scaling, and
cooking. The two experiences share data and rules but are not the same layout.

## Scope

The first release includes recipes, publications, the Recipe Tin, ingredients,
measurement conversion, settings-managed picklists, tags, queries, history,
sharing, printing, and ZIP-based backup and import.

The first release excludes OCR and URL import, ingredient aliases, diet and
allergen modeling, collaboration, cooking history, and native mobile clients.

## Terms

| Term | Meaning |
| ---- | ------- |
| Publication | A book, Magazine title, or website source that can own recipes. |
| Recipe Tin | The permanent home for recipes without a primary publication. |
| Reference | Supplemental source material attached to a recipe. |
| Specifics | An ingredient qualification such as `all-purpose`, `large`, or `unsalted`. |
| Preparation | Handling such as `diced`, `melted`, or `minced`. |

## Recipes

Each recipe has an internal ID and a random public-link ID. It has zero or one
primary publication. A recipe without one belongs in the Recipe Tin and may be
assigned a publication later.
See [comprehensive-reference.md § 2](comprehensive-reference/01-recipe-card-and-metadata.md#2-recipe-card-and-metadata).

Recipes include name, primary publication, publication location, an optional
online recipe URL, food type
(e.g., roast, pie, galette, casserole, pasta, soup, sauce, cake, cocktail),
multi-select meal type (e.g., breakfast, lunch, dinner, appetizer, side dish,
snack, dessert, drink, booze, sauce), multi-select cuisine (e.g., American,
Italian, Chinese, Mexican, French, Fusion), tags, equipment (e.g. small/medium/large
pan, bowl, baking sheet, skillet, spatula, whisk, peeler), an optional positive
integer Serves count, notes, and an ordered list of optional time entries.
Each entry has a Settings-managed Time Type and a whole-minute value; users may
add any number of entries and time types. The editor's Total Time is read-only
and always equals the sum of the entries.

Food type describes what is made. Meal type describes when or how it is used.
New recipes default to Want to try; State and its active response appear
immediately below Name, with Serves at the end of that row. Food Type, Meal Type,
and Cuisine occupy the next wrapping row; Equipment follows Serves on the State
row.
Multi-value picklists use compact checkmark dropdowns with a stable trigger width,
not checklists. Selected values use a checkmark and pale green, bold text.
Time values accept arithmetic expressions with parentheses and standard
operator precedence. On blur, each valid expression is replaced by its
nearest whole-minute result, with half-minute values rounded up; the equation
is not saved. Serves and time values display with comma grouping for thousands.

State is Want to try, Tried, or Will not try. State conditionally shows Enthusiasm,
Verdict, or Reason:

- Verdict (when Tried): concepts such as favorite, delicious, staple, practice,
  try again, occasionally, specific occasion, once-a-year-rich, so-so, no,
  hell no, MISTAKE. `Specific occasion`, `Once-a-year-rich`, and `So-so` appear
  consecutively in that order.
- Enthusiasm (when Want to try): concepts such as absolutely, sounds good!,
  try, specific occasion, maybe, eh.
- The empty Enthusiasm prompt is "What am I feeling?".
- Occasion detail: text field shown when Verdict or Enthusiasm is Specific occasion.
- Reason: single-line text explaining why the recipe will not be tried.

Changing State clears the Verdict, Enthusiasm, Occasion detail, and Reason
values that no longer apply. Recipes can also carry photos; the add-photo
mechanism is defined in the Images slice
(see [comprehensive-reference.md § 2.3](comprehensive-reference/01-recipe-card-and-metadata.md#23-recipe-photos)).

The private detail Made action records at most one mark per current device
local calendar day. A successful mark increments the recipe's Made count and
records the timestamp. It changes Want to try to Tried under the existing
conditional-value clearing rules, but is unavailable while State is Will not
try. A direct State change to Tried initializes a zero Made count to one
without incrementing a positive count. Existing Tried recipes have a count of
at least one; their timestamp may remain unknown when history cannot recover
it. Find Search and Query expose Made count and Last Made as structured
filters. Both are optional, filterable columns hidden by default in Find and
publication-specific recipe lists. Last Made uses explicit date comparisons,
not rolling relative windows, and its list column shows the local date only.
When State is Will not try, suppress both values in owner-facing detail, Find
Search/Query, and columns; Made matches no numeric comparison and Last Made is
empty, and sorting treats both as absent. Preserve the stored values so they
reappear if State returns to Tried.
The count and latest timestamp are private owner data; a full cooking journal
remains deferred.

### Ingredients

An ingredient and its measurements are one ordered row.
See [comprehensive-reference.md § 3](comprehensive-reference/02-ingredients-and-presentation.md#3-ingredient-rows-measurements-and-density).
The desktop edit table is:

| Ingredient | Specifics | Amount | Preparation | Divide | Alternative / note |
| ---------- | --------- | ------ | ----------- | ------ | ------------------- |
| Canonical ingredient | Optional text | Type plus category-specific controls | Addable single-value suggestion | Optional allocation | Optional free text |

The Main checkbox and a compact drag handle sit in a rail beside the table.
Desktop starts with one trailing empty row; activating a value opens a compact
cell editor. The left-aligned Amount header spans the compact Type picker and
the adjacent category controls. Mobile shows one ingredient column and opens a
compact row pane for Ingredient, Specifics, Amount, Preparation, Divide, and
Alternative / note when tapped. The Main checkbox is edit-only and is not a
table column.

The Main checkbox builds the searchable main-ingredient index. It does not need
to appear in read-only recipe views.

The amount picker exposes four fixed cooking-oriented categories: **Unit**,
**Count**, **Things**, and **Feel**. Unit maps to fixed volume and weight unit
catalogs and presents optional volume and weight fields together; either or
both can be entered. Count is a bare number with no unit (`2` eggs). Things is a
number with an account-managed non-standard unit such as bunch, sprig, or
clove; it scales but never converts. Feel is an approved phrase such as
`to taste`, `as needed`, or `for garnish`. The storage model retains Volume,
Weight, Informal, and Unmeasured records, but those names are not the editing
vocabulary. Packaging words such as can are not units, so a 14 oz can is
entered as 14 oz Weight.

A Unit row may show volume, weight, or both, rendering for example as
`1 cup / 120 g`. Specifics is free text and renders in lowercase beside the
ingredient in standard recipe reading; Preparation is a single-value suggestion
list that accepts new user-entered values.

Numeric values accept integers, ranges, decimals, fractions, and mixed numbers,
including comma-grouped whole-number parts such as `1,000` or `1,000-2,000`.
Store precise values. US customary volume and pound (`lb`) weight display use
common fractions with denominators 2, 3, 4, and 8 where practical. Ounce
(`oz`) and kilogram (`kg`) weight display use decimals rounded to at most two
places; gram (`g`) display uses decimals rounded to the nearest tenth. Metric
volume and weight display never use fractions. Display rounding does not
change saved values or derived precision; editable `oz`, `kg`, and `g` inputs
use exact decimal text. Displayed quantities group thousands. Things pluralize
above one; among fixed unit labels, only `cup`
pluralizes as `cups`.

Settings supports one trusted density per canonical ingredient, expressed with
the same volume and weight controls, for example `1 cup = 120 g`. An empty
convertible measurement auto-fills from trusted density. Derived amounts use a
tinted field and calculator icon, with an associated screen-reader status.
Editing a derived value makes it manual; clearing it and leaving the field
re-applies the density.

Recipes are base batches. Readers can select target servings, multiply, or
divide. Scaling changes numeric amounts but does not invent precision for
unmeasured values. Unit conversion works within volume or weight dimensions;
cross-dimension conversion requires trusted density. In the private reader,
an ingredient with a configured Count/Things measure equivalent can also switch
between that quantity and its explicit volume or weight equivalent. If trusted
density exists, it derives the other dimension from the saved equivalent
source; otherwise only explicitly saved dimensions are available. These
reader choices are transient and never rewrite the recipe.

Nutrition is User-entered; the app never imports nutrition automatically from
external sources. DLC 12 adds per-ingredient Settings profiles, explicit
Count-or-Things average-measure equivalents, recipe-specific field overrides,
and per-serving recipe estimates. Recipe-level manual values are stored as
whole-recipe totals. Public and print views may show recipe-level estimates,
but never expose the ingredient Settings profiles or equivalents. See the
[DLC 12 brief](slices/updates/dlc/dlc-12-recipe-nutrition.md).

Settings holds independent defaults for volume and weight. Each can be US
customary, Metric, or Recipe. Recipe keeps each measurement in its saved unit
system and allows same-system simplification without cross-system conversion.
While viewing a recipe, the reader can switch an individual ingredient to a
specific unit, such as teaspoons instead of tablespoons or ounces instead of
grams. Those recipe-level choices are not saved to the recipe.

### Instructions And Relationships

Instructions are ordered markdown blocks, and notes are markdown too.
See [comprehensive-reference.md § 5](comprehensive-reference/03-instructions-and-links.md#5-instructions-autocomplete-and-recipe-linking).
Typing `#` starts ingredient-link autocomplete. A bare `#` shows ingredients
already on the recipe; typing a query searches the account-wide ingredient
catalog, including when `#` is inserted directly before an existing word.
Selecting a catalog ingredient adds it to the recipe if needed; the user can
also create and link an unmatched name or press Escape to cancel. The editor
accepts lookup tokens such as `#all-purpose-flour` but renders readable text.
Structured references determine the default ingredient sort by first
instruction appearance. Only selected or newly created structured ingredient
references count; ordinary text does not.

Recipes support Pairs with entries as ordinary text or directional recipe links.
Typing `#` in Pairs with searches existing recipes and creates a link; a tooltip
explains this optional linking behavior. Once selected, the editor shows a
normalized token such as `#roast-chicken`; saved data and view mode retain the
readable recipe name, with the linked ID controlling navigation. Linked entries
show both outgoing and incoming relationships. A References section supports
links to another recipe, external URLs, and printed citations (labeled `Print`
in the editor). Legacy Publication references remain static text and are not
selectable.
References do not change the primary-publication rule.

### Views And Sorting

Ingredient presentation is a viewer preference, not recipe data.
See [comprehensive-reference.md § 4](comprehensive-reference/02-ingredients-and-presentation.md#4-ingredient-presentation-and-sorting).

- Standard lists each ingredient as Amount, Ingredient (with Specifics), then
  Preparation, beside the instructions.
- Ingredient-first displays Ingredient, Amount, and Preparation, with Specifics as
  an Ingredient subtitle.

Signed-in users can save a default. Print follows the active ingredient
presentation; until Slice 16 introduces reader view controls, print uses the
Standard presentation. Public pages use Ingredient-first by default. Sort
choices are first instruction appearance, alphabetical, size, and entered
order. Size has fixed groups: volume, weight, count and informal, then rows with
no usable amount. Ascending and descending only order within a group. A row
with both volume and weight sorts by its volume. Edit mode
has a left-edge drag handle for persistent manual reordering, with keyboard and
other non-drag controls providing the equivalent operation.

## Publications And Recipe Tin

Publication types are Book, Magazine, Site, and the reserved Recipe Tin
collection. Each account has one permanent Tin; it is not offered in normal
publication creation and cannot be edited or deleted by the User.
See [comprehensive-reference.md § 6](comprehensive-reference/04-publications-and-search.md#6-publications-magazine-handling-and-the-recipe-tin).
The Library supports List and Grid views, compact type and sort picklists, a
direct icon toggle for View, and sorting by Date Added and Date Changed. Mobile
List rows show a type icon and a single-line truncated title; mobile Grid cards
use compact covers and truncate long titles and authors. Desktop publication
titles expose a metadata tooltip instead of a preview pane, and Grid authors
appear on separate lines without a publication-type prefix.

- All publications have name, type, optional image, tags, and a recipe list.
- Books have author, optional edition, ISBN, and external lookup URL (e.g., Amazon, B&N, AbeBooks).
- A Magazine publication represents its title. Each recipe stores its issue,
  volume, edition/date, and optional page in its publication location.
- Sites have display name and site URL.

For a Magazine recipe, an optional online recipe URL is stored directly on the
recipe. It does not require a secondary Site publication. Keep this field
visible beside the Magazine location under Publication, including when it is
empty. Site publications also remain valid standalone primary sources for
recipes originating from websites, including sites with no print counterpart.
The searchable single-select
Publication picker includes Add new publication. Creating a recipe inside a
publication preselects it; app-level creation starts in the Recipe Tin. The
Recipe Tin is a real publication assignment, but its recipe location is empty.
Existing publications can be edited in place, preserving their recipes and
cover rather than requiring deletion and recreation (delivered in Slice 12.5).

A publication recipe list displays each recipe's state, meal type, food type,
applicable enthusiasm, verdict, or reason, and total time. A recipe may display
both its publication location and its online recipe URL. The list supports the
same recipe filters, sorting, and List/Grid views as the Recipe Explorer,
scoped to that publication; grid cards use each recipe's default photo when
available (Slice 17). Last-used explorer state retains the publication scope
(Slice 18); per-explorer List-column visibility and desktop widths arrive in
Slice 19.

The Recipe Tin is permanent and appears first among matching Library results
regardless of sort direction. Normal filters can exclude it. It uses the
sign-in illustration as its decorative cover artwork. Private recipe detail
identifies the Tin in its breadcrumb rather than repeating it in the
attribution; the path ends before the recipe title because the title already
appears as the H1. The existing
`/recipes` route redirects to its Library detail page. Recipe Tin recipes retain
the distinctive tin-and-paper treatment (hinged tin lid graphic, ragged/deckled
paper background for their recipe cards).
Ordinary publication and recipe cards remain restrained. Deleting a publication
prompts to delete recipes, move to Recipe Tin, or move to another publication.

## Queries And Settings

Recipes and publications support full-text search, straightforward
field-appropriate filters, sorting, and last-used state per explorer. Slice 19
adds per-explorer List-column visibility and desktop widths. Find's Query
supports optional Advanced Rules logic over numbered rules, staged through
an Add pane and executed by the main apply action. A visual nested-group
builder is excluded; named or pinned saved views remain deferred. Ordinary
all-rules-AND filters remain available for on-the-fly lookup. See
[comprehensive-reference.md § 7](comprehensive-reference/04-publications-and-search.md#7-queries-search-and-library-explorer).
Full-text search covers names, notes, ingredients, instructions, publications,
and authors.

Settings manages ingredients, tags, Preparation, food types, meal types,
cuisines, equipment, verdicts, enthusiasm, informal units, unmeasured phrases,
and other picklists. Preparation remains text on recipe ingredient rows while
its account-managed catalog supplies editor suggestions.
See [comprehensive-reference.md § 8](comprehensive-reference/05-settings-and-taxonomies.md#8-settings-taxonomies-and-picklists).
Values can be
added, modified, deleted, or merged. Deleting an in-use value requires choosing
a replacement; optional fields may instead be explicitly cleared, but
ingredients always need a replacement. Settings also holds personal
preferences: default ingredient presentation, unit systems, and ingredient
mention style.

## Sharing And Authentication

Recipes are private by default and have stable random URLs. Existing recipes
are private unless the User explicitly republishes them; their URLs remain
unchanged.
See [comprehensive-reference.md § 9](comprehensive-reference/06-sharing-and-accounts.md#9-sharing-privacy-urls-and-image-delivery)
and [comprehensive-reference.md § 10](comprehensive-reference/06-sharing-and-accounts.md#10-authentication-and-account-setup).
A Private toggle limits
viewing to the signed-in User whose account contains the recipe while
preserving the URL. Anyone accessing a public recipe link is a Guest for that
recipe, whether signed in or not. Guests can scale, convert units, and print,
but cannot navigate, open references, edit, or access publication links.
Attribution may appear but is not clickable.

Users manage their public attribution name on the standalone Username page,
linked from the Account menu. It is not part of Settings or the publication
workflow.

Public recipe images are served from private storage through an
application-controlled endpoint that checks the recipe's current public-link
access on every request. It must not expose a generally public image bucket or
return a signed Storage URL for public photos. Making a recipe private blocks
future photo requests, but cannot retract bytes already delivered or saved.

A private or trashed recipe URL returns a custom unavailable page with HTTP
`404` and `Cache-Control: no-store`. A permanently purged recipe returns HTTP
`410`. The public payload allow-list permits title, Serves, timings,
equipment, ingredients, instructions, and static publication attribution, while
strictly omitting personal fields (verdict, enthusiasm, reason, notes, gotchas)
and change history.

A signed-in User cannot save their own active public recipe as a duplicate.
The Save action explains why without creating a copy or linking to the private
recipe; other viewers can still save the public projection to their Recipe Tin.

Support password sign-in, password recovery, and Google sign-in. Each account
uses exactly one sign-in method, chosen when its invite is accepted.
In production, sign-up is invite-only: an Admin generates account-creation
links for Users, and the designated Owner is established from the configured
pre-created administrator invite. Admins use the App admin and Updates areas
of Settings. Admins can grant Admin access; only the Owner can demote or delete
Admin accounts or transfer Owner status. A transfer makes the recipient the
new Owner and leaves the former Owner as an Admin. Invites are emailed, and
accepting one verifies the email address. Account roles use `is_admin` and
`is_owner`, with exactly one Owner; see
[comprehensive-reference.md § 10.0](comprehensive-reference/06-sharing-and-accounts.md#100-role-terminology-and-current-implementation-boundary).
Development keeps sign-up open, with no verification, through a per-environment
switch.

Print follows the active ingredient presentation, selected scaling, and
selected units. Until Slice 16 introduces reader view controls, print uses the
Standard presentation.

## Import, Export, Lifecycle, And History

All recovery exports are ZIP bundles with a manifest, structured JSON, assets,
and checksums. History is excluded. These exports are the only backup
mechanism; Supabase backups are not used. The Account menu links to App data,
which shows the last export date and reminds the user when it is more than 30
days old.
See [comprehensive-reference.md § 11](comprehensive-reference/07-import-export-and-history.md#11-import-export-and-backup-bundles)
and [comprehensive-reference.md § 12](comprehensive-reference/07-import-export-and-history.md#12-change-history-and-forensic-audit).

- App data provides Export database and Import database.
- The Library provides Export publication and Import publication beside New
  publication.
- Recipe views provide Export recipe and Import recipe beside New recipe.

Imports never overwrite silently. Matching records offer Keep existing, Create
duplicate, or Replace. Recipe import can link to an existing publication or
create its bundled publication.

Deleting a recipe or publication moves it to the trash, and it is purged
permanently if not restored within 30 days. Deleting a publication offers
Delete its recipes, Move recipes to Recipe Tin, or Move recipes to another
publication. A restored recipe's own relationships and references return.

Recipes and publications record append-only forensic history on save, not each
keystroke. Entries capture creation, edits, trash and restore, and
changes to ingredients, instructions, references, tags, relationships, and
publication links. Each includes timestamp and account. Version restoration is
explicitly excluded from the first release.

## Accessibility

The first release includes semantic controls and labels, keyboard-first desktop
operation, visible focus, sufficient contrast, touch-sized mobile controls, and
no drag-and-drop-only workflows. Baseline accessibility is not deferred.
See [comprehensive-reference.md § 13](comprehensive-reference/08-interaction-and-accessibility.md#13-interaction-keyboard-first-design-and-accessibility).

## Testability and delivery

Every behavior must be designed for deterministic local automation and receive
focused automated tests before its production code. The test suite covers unit
logic, database and service boundaries, end-to-end user workflows, and
accessibility for each screen. A manual demonstration is evidence that a slice
works, not a substitute for automated acceptance coverage. See
[comprehensive-reference.md § 16](comprehensive-reference/00-foundations-and-delivery.md#16-testability-and-test-first-delivery).

## Deferred Work

See [comprehensive-reference.md § 15](comprehensive-reference/00-foundations-and-delivery.md#15-deferred-features-catalog).

- URL, text, photo, and OCR import.
- Ingredient aliases and normalization.
- Diet, allergen, and substitution features. User-entered nutrition estimates
  are defined by [DLC 12](slices/updates/dlc/dlc-12-recipe-nutrition.md); automatic
  external nutrition lookup remains excluded.
- Full cooking history, favorites, and per-cook notes; the Made count and
  latest timestamp do not create a date-by-date cooking journal.
- Collaboration and household sharing.
- Native mobile clients.
- Recipe-version restoration.
- Dark theme.
