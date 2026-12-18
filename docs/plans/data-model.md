# Recipe Box Data Model Boundary

> **Reference Note:** For exhaustive field-by-field definitions, measurement
> structures, picklist taxonomies, and relationship behaviors, see
> [comprehensive reference](comprehensive-reference.md), specifically:
>
> - [comprehensive-reference.md § 2 (Recipe Metadata)](comprehensive-reference/01-recipe-card-and-metadata.md#2-recipe-card-and-metadata)
> - [comprehensive-reference.md § 3 (Ingredients & Measurements)](comprehensive-reference/02-ingredients-and-presentation.md#3-ingredient-rows-measurements-and-density)
> - [comprehensive-reference.md § 6 (Publications & Recipe Tin)](comprehensive-reference/04-publications-and-search.md#6-publications-magazine-handling-and-the-recipe-tin)
> - [comprehensive-reference.md § 8 (Settings & Taxonomies)](comprehensive-reference/05-settings-and-taxonomies.md#8-settings-taxonomies-and-picklists)

## Purpose

This document names the domain entities and non-negotiable relationship rules.
It is not a SQL schema or migration plan. The specific table definitions,
constraints, indexes, and row-level security policies must be designed and
verified in the slice brief before implementation.

Every data rule and access boundary must also be observable through deterministic
automated tests. Define test fixtures, controllable time and identity inputs,
and assertions for constraints, migrations, row-level security, and public-data
exposure before implementing the schema or access code.

## Ownership

A User's account owns its recipes, publications, configuration, media, explorer
preferences, and history. All private data access is scoped to that User's
account. Public recipe access is limited to the recipe's public-link route and
permitted media.

The product roles are Guest (a public-recipe access context, regardless of
sign-in), User (a person with an account), Admin (a User with App admin and
Updates access who manages User accounts), and Owner (the single application-owning
Admin who can demote/delete Admin accounts and transfer Owner status). A
signed-in User may be a Guest while accessing another User's public recipe.
Admins can grant Admin access; only the Owner can demote or delete Admin
accounts or transfer Owner status. See
[comprehensive-reference.md § 10.0](comprehensive-reference/06-sharing-and-accounts.md#100-role-terminology-and-current-implementation-boundary).

Slice 1 first implements this boundary with the minimal Account record linked
to the authenticated user's identity. It is intentionally the only
account-owned product record in that slice: it establishes and tests row-level
security without prematurely creating recipe or other domain tables.

Application updates are global internal records, not account-owned data. Only
authenticated Admins can read them through row-level security; server actions
independently verify the Admin and call
authorization-checking RPCs through the session client. Each mutation appends
an immutable audit event in the same transaction. Deleting an actor account
sets its history actor reference to null without deleting the shared update or
event. Updates and events are excluded from account reset and database bundles.
The REST API adds a separate bearer-key-authorized, read-only path to update
entries only; it does not expose audit events or grant mutation access. Its
credential lifecycle is defined in
[DLC 41](slices/updates/dlc/dlc-41-admin-updates-api.md).

## Core Entities

| Entity | Responsibility |
| ------ | -------------- |
| Recipe | The recipe's metadata, one of `want_to_try`, `when_needed`, `tried`, or `will_not_try` state, nullable Author override; without one, the value follows the linked publication's Author, except Recipe Tin always defaults to **Unknown author** and missing publication Authors also default to **Unknown author**. It also has optional tried-only signed Score, independent private Star and Heart markers, Made count and nullable last-made timestamp, optional integer Serves count and paired positive numeric Makes quantity/free text, derived total time, separate Notes and `prep_ahead_markdown` fields, primary publication and location, optional online recipe URL, privacy, public-link ID, and optional `saved_from_public_id` direct-save marker. Tried state requires a Made count of at least one; a legacy date may be unknown. Pre-recipe Prep is unnumbered pre-work content, distinct from Notes and ordered Recipe steps; it defaults to empty text and participates in recipe history. |
| Recipe time entry | An ordered recipe-owned duration in whole minutes linked to one account-managed Time Type. |
| Publication | A Book, Magazine title, or Site assigned as a primary source, with an optional Author; Books also have optional Edition, ISBN, and retailer URL, and Sites require a root URL. |
| Ingredient | A canonical account-owned ingredient with optional trusted density, user-entered nutrition profile, and one explicit Count-or-Things average-measure equivalent. |
| Ingredient set | A recipe-owned, ordered, named grouping for ingredient rows. |
| Recipe ingredient | An ordered ingredient row assigned to exactly one ingredient set, with persistent manual order, Main flag, either a canonical ingredient or linked recipe identity (never both), a saved linked-recipe display name, specifics, an optional trimmed plain-text alternate note, preparation, measurements, optional two-portion ratio, optional Size for cubed/diced/sliced preparations, an optional recipe-only nutrition serving-size basis, and per-field nutrition overrides with their serving-size basis. |
| Measurement | A volume, weight, count (a bare number), Things value (a number with an account-managed non-standard unit word), or Feel phrase attached to one recipe ingredient. Things may also carry an `amount_is_a` marker for an explicitly entered lowercase `a` representing exactly one; it is not inferred from numeric `1`. |
| Recipe step | An ordered instruction block. |
| Ingredient mention | A structured link from an instruction location to one recipe ingredient row and optionally one of its two portions. |
| Instruction photo reference | A stable media-asset identity embedded in a recipe step; it can reference only a ready photo owned by that same recipe. |
| Recipe pairing | A Pairs with entry with required display text and an optional linked target recipe. |
| Recipe reference | A same-account recipe link, external URL, or printed citation linked to a recipe; legacy Publication references remain static text, and purged recipe targets retain their display text. A protected public-copy source URL stores its source public ID, is unique per account/source, and cannot be changed while its recipe exists. |
| Tag | A trimmed, case-preserving account-owned name, unique after case-folding, with one fixed pastel color key, linked to recipes and publications. |
| Picklist value | A managed selectable value for an account-scoped configurable taxonomy. Verdict and Enthusiasm values may also store an optional, allow-listed `opinion_color_key`; this account-owned display preference is not recipe data. |
| Explorer state | A per-account last-used recipe or publication explorer configuration: filters, sort, direction, view, List-column visibility, desktop widths, and fixed publication scope when applicable. |
| Preference | Account-level defaults: ingredient presentation, volume, weight, and temperature display systems, mobile hand preference, independent ingredient/temperature/duration emphasis colors, and private-print emphasis, inline-photo, repeated-ingredient, and User-only-detail choices. |
| Account | The account record linked to the sign-in identity; it owns private data, volume, weight, and temperature display-system defaults, print preferences, a mobile hand preference, an immutable sign-in method, and server-managed `is_admin` and `is_owner` flags. An Owner must also be an Admin, and a partial unique index permits at most one Owner. |
| Purged recipe | A tombstone record of a permanently purged recipe public-link ID to serve HTTP 410. |
| Media asset | Metadata and private storage path for a cover or recipe image. A recipe photo has a unique, persisted two-digit reference code within its recipe; covers have no code. |
| Recipe nutrition | Per-whole-recipe manual nutrient overrides; absent fields remain derived from ingredient rows. |
| Ingredient nutrition profile | One canonical-ingredient Settings record with a Volume or Weight serving-size basis, required Calories, optional core and approved micronutrients. |
| Ingredient measure equivalent | One explicit average Volume and/or Weight for a quantity of one Count or one selected Things unit on a canonical ingredient. When trusted density exists, one dimension is the saved source and the other is derived for use; without density, both saved dimensions are explicit. |
| Application update | A global administrator-managed Markdown entry with exactly one required Fix, Change, Feature, or Later classification, persistent manual order while incomplete, an optional validated completed version and completion timestamp, archive state, timestamps, actors, and an optimistic revision. New or reopened incomplete entries start at the top; completed entries sort by completion time, newest first. It is not owned by an account or included in account reset or bundles. |
| Admin update event | An append-only audit event recording an Admin's create, edit, classification, completion, reorder, archive, or restore action on an Application update, with allow-listed before/after state. |
| History event | An append-only forensic record of a saved change. |

Find's Advanced Rules uses one version-1 filter envelope rather than a new
table. Its JSON value retains expression text and ordered rule records with
unique UUID identities. The editor keeps numbered slots stable while changes
are staged, represents deleted slots explicitly, and compacts active rules on
Apply while updating expression references by ID. The same envelope travels
through URLs, search/facet RPCs, and account-scoped remembered explorer state.
Legacy flat filters retain AND semantics. See the
[DLC 13 brief](slices/updates/dlc/dlc-13-advanced-query-groups.md).

Publications retain `created_at` and `updated_at` timestamps. `updated_at`
advances on each publication update and supports Date Changed sorting in the
Library Explorer; Date Added and Date Changed are not displayed as List
columns.

## Relationship Rules

- An opinion color belongs to its Verdict or Enthusiasm picklist row and is
  owner-managed; other picklist categories cannot carry one. Renaming or
  reordering retains the color, merging retains the surviving entry's color,
  and new entries start uncolored. Render it only as a supplementary cue in
  private owner-facing explorer labels; exclude it from public recipe payloads.
- A recipe time entry belongs to exactly one recipe and one Time Type in the
  same account. Its order is persistent; a recipe's Total Time is derived from
  the sum of its entries, not independently editable. Recipe save, time-entry
  replacement, total derivation, and history capture are atomic.
- A Made action records one mark per current device-local calendar day using a
  validated IANA timezone and server timestamp. It atomically increments the
  count, sets the last-made timestamp, changes Want to try or When needed to
  Tried under the existing conditional-value rules, and records one recipe
  history event. While State is Want to try or When needed, owner-facing views
  show Made as zero and Last Made as empty without overwriting stored values.
  The first successful Made action resets them to one and now. The action is
  unavailable while State is Will not try. A direct transition to Tried
  initializes a zero count to one and sets the timestamp; it does not increment
  a positive count. Tried state requires count >= 1; count zero
  requires a null timestamp, while a positive count may have a null timestamp
  only when its legacy date is unknown. A duplicate of a Tried recipe resets
  State to Want to try and starts with zero/null, clearing Tried-only
  conditional values; other duplicate State behavior remains unchanged.
  Same-recipe import/restore preserves bundled values, and an older bundle
  missing the Made fields preserves the destination's current values. Made
  fields remain owner-only and are excluded from public projections. When State
  is Will not try, treat the stored values as absent in owner-facing detail,
  Find Search/Query, and list columns; Made matches no numeric filter and Last
  Made is empty, and sorts do not use the stored values. Do not clear the
  values, so they can be shown if State returns to Tried.
- Numeric expressions are input-only: persisted numeric fields contain their
  resolved, field-normalized values, not the entered equation. Existing
  measurement ranges retain both bounds when an unrelated recipe edit is saved;
  replacing an edited range requires a scalar amount.
- Every recipe has one primary publication. Each account has one permanent,
  system-managed Recipe Tin collection publication for recipes without an
  external publication source; Tin recipes have no publication location.
- `saved_from_public_id` identifies a recipe created by directly saving a
  public recipe; protected source attribution remains a separate immutable
  recipe reference. An account may have only one active recipe per non-null
  direct-save marker. Trashed recipes do not block a fresh direct save, while
  restoring a marked recipe is rejected if another active copy now exists.
  Explicit duplication and import conflict resolution by Duplicate preserve
  protected attribution but clear the direct-save marker.
- Recipes and publications each have many account-owned tags through the
  `recipe_tags` and `publication_tags` many-to-many tables. An assignment's
  account must match both its parent record and tag; duplicate assignments are
  prohibited. Each tag has one `tag_type`: `ordinary`, `food_type`,
  `meal_type`, or `cuisine`; ordinary is the default, and a tag can belong to
  only one set. Set colors are account-owned `tag_set_preferences`; ordinary
  tags retain their individual color key. Tag names are limited to 160
  characters and are unique per account after trimming, collapsing internal
  whitespace, and case-folding. Tags are flat; colors are visual only.
- A recipe may have many supplemental references and many incoming/outgoing
  recipe relationships.
- A recipe has many ordered ingredient rows and many ordered instruction steps.
  Ingredient manual order is persistent and separate from temporary view sorts.
- An ingredient row may identify one canonical ingredient or one linked recipe,
  never both. A linked recipe is owner-scoped, cannot be the source recipe, and
  may participate in a cycle. Its saved name remains after target purge while
  the target ID is cleared. Per-set identity uniqueness includes the linked
  recipe identity and row details.
- Linked recipe names participate in Main-ingredient search but do not inherit
  canonical ingredient settings or calculated nutrition. Private recipe
  detail links active targets and shows incoming links in a separate **Used
  in** list; public projections include only the readable ingredient name.
- Every recipe has at least one ordered ingredient set. Existing recipes use a
  `Main` set; each ingredient row belongs to exactly one set. Set identity,
  order, and labels are included in save history, Trash/restore, and portable
  bundles. A canonical ingredient appears at most once within a set; duplicate
  rows across sets remain independent. Version 1 imports synthesize a `Main`
  set; version 3 bundles preserve portion and Size fields while versions 1 and
  2 default them to null.
- A recipe ingredient's optional `alternate_note` is trimmed free text, stored
  as an empty string when blank. It remains separate from Specifics and
  Preparation and follows the ingredient through save history, public recipe
  data, and portable import/export. Portable schema version 14 includes the
  field; older bundles import it as empty.
- Recipe-level `prep_ahead_markdown` is an unnumbered pre-instruction, distinct
  from Notes and ordered Recipe steps. Ingredient references target recipe
  ingredient row IDs and are remapped with those rows in copies and imports;
  marked durations are display emphasis, not time entries. Portable schema
  version 15 includes the field; versions 1 through 14 import it as empty text.
- `made_count` and `last_made_at` are included in portable schema version 16.
  Versions 1 through 15 default new imports of Tried recipes to a count of one
  and an unknown timestamp, and other states, including When needed, to
  zero/null. The separate recipe-scoped Recipe JSON v1 import accepts
  `when_needed` and uses the same zero/null Made defaults. New duplicates do
  not inherit Made values; duplicating a Tried recipe also resets State to Want
  to try and clears Tried-only conditional values. Same-recipe restore
  preserves values present in the bundle; when an older bundle omits Made
  fields, it preserves the destination's current values.
- A recipe ingredient can have one displayed category: Unit, Count, Things, or
  Feel. Unit maps to the stored volume and/or weight records; Things maps to an
  informal record and Feel maps to an unmeasured record. A Unit row can contain
  volume, weight, or both; all other categories contain only their applicable
  value. `amount_is_a` is valid only for a scalar Things amount of one and
  defaults to false for older records and bundles. It follows the measurement
  through save history, public projections, and supported exports; it appears
  as `a` only when the reader presents Things and the effective amount is one.
- Main ingredients are derived from recipe-ingredient flags, not duplicated
  recipe metadata.
- Ingredient nutrition profiles and measure equivalents belong to the
  canonical ingredient. A profile has one positive scalar Volume or Weight
  basis and requires Calories; values are finite and nonnegative, with blank
  distinct from zero. A measure equivalent maps exactly one Count or one
  selected Things unit to one or both physical dimensions and is never inferred
  for other ingredients or units.
- Recipe-ingredient nutrition overrides are per nutrient and retain the exact
  basis on which each manual value was entered. A row can inherit the current
  Settings serving-size basis or own a recipe-only basis; the latter also
  permits complete recipe-row nutrition when no Settings profile exists. A
  Settings basis change marks affected inherited-basis overrides stale until
  edited or explicitly accepted as-is; stale values prevent automatic recipe
  calculation.
- Recipe-level nutrition stores only manual whole-recipe nutrient overrides.
  Calculated fields are derived from ingredient rows. A null/absent field
  releases it to calculation; zero is an explicit value.
- Automatic nutrition counts each populated recipe ingredient row once,
  including independent rows in different ingredient sets. When both Volume
  and Weight are present, use only the dimension matching the nutrition basis.
  Convert between dimensions only through the ingredient's trusted density;
  Count and Things require that ingredient's explicit equivalent. Ranges,
  Feel, and unsupported or missing amounts are not calculable.
- Recipe nutrition is per-serving presentation derived by dividing full
  recipe totals by positive `Serves`. If Serves is absent, per-serving
  nutrition is not displayed. Public recipe projections may expose only the
  resulting recipe-level values, never Settings profiles, row overrides, or
  equivalents.
- Makes is an optional recipe-level pair: a positive numeric quantity and
  non-empty authored thing text. Decimal and standard fraction input resolves
  to the numeric value; both fields are present or absent together, and reader
  scaling changes only the displayed quantity.
- A divided row stores its first-portion ratio; the second portion uses the
  complement, and existing measurements remain the canonical total. Only
  scalar Unit, Count, and Things measurements divide. The editor's selected
  Volume or Weight dimension is used to enter the first amount but is not
  persisted; one ratio applies to both populated dimensions.
- Size is a positive value with unit `in` or `cm`, allowed only for `cubed`,
  `diced`, or `sliced` Preparation. An absent Size has both value and unit
  null.
- Ingredient mentions reference a particular recipe ingredient row, never an
  unstructured word in instruction text. A divided-row mention may store
  ordinal 1 or 2; a null ordinal refers to the whole row.
- An instruction photo reference resolves only to a ready `recipe_photo` asset
  belonging to the same recipe and account. It stores no signed URL, storage
  path, or image bytes. The photo is decorative and supplemental, with empty
  alternative text and no caption or description; written instructions remain
  complete without it. Removing a referenced photo removes all its step
  references in the same confirmed, version-checked operation. Cancellation or
  a version conflict leaves both recipe content and media unchanged.
- A recipe pairing may be plain text or link another recipe. Linked pairings are
  directional and expose both outgoing and incoming recipe relationships.
- Saving another User's public recipe creates a private, destination-owned
  Recipe Tin copy from the public projection, including public photos only.
  Users cannot save their own active public recipe as a duplicate; the server
  and database reject that operation before copy side effects. The copy retains
  a protected URL reference to the source; the Recipe Tin collection itself is
  not treated as source attribution. Schema-v10 bundles preserve the protected
  source public ID, and import cannot remove or replace an existing protected
  reference.
- A Magazine publication represents its title. Each Magazine recipe stores its
  own issue, volume, edition/date, and optional page citation in its recipe
  location. Its optional online recipe URL belongs to the recipe and does not
  create a secondary Site relationship.
- Pairing autocomplete and in-app recipe-reference selection expose only
  active recipes from the owning account. Trashed targets remain associated but
  render as text; restore makes their links active again. Permanent target
  purge detaches the target while preserving the last display text. Legacy
  Publication references retain their display text and are not selectable.
  Permanent source-recipe purge removes its pairings and references.
- History is append-only and excluded from recovery exports.
- Recipe and publication history snapshots include assigned tag IDs, names,
  and color keys. Catalog revisions and append-only history track creation,
  rename, merge, deletion, and recoloring. Rename, merge, or replacement
  updates affected entity versions and captures before/after tag assignments in
  the same transaction; recoloring changes the shared visual catalog value
  without changing entity assignment versions.
- Deleting a recipe or publication moves it to the trash. Trashed items are
  purged permanently after 30 days. The public ID of a purged recipe is retained
  so its URL can return 410.
- Deleting a publication applies one atomic recipe disposition. Moving recipes
  to the Recipe Tin or another publication is not reversed by restoring the
  source publication. Recipes moved to Trash retain their publication link and
  location, and require a separate recipe restore.
- A media asset belongs to exactly one active or trashed recipe or publication
  and is stored in the private media bucket. Each publication has at most one
  cover; each recipe has at most 12 ordered photos and one primary photo.
  Each ready asset retains normalized source WebP paths and official display
  paths. With no crop, the official paths alias the source; saving framing
  creates unique, versioned full and thumbnail display files while preserving
  the source for future edits and reset. `width` and `height` describe the
  retained source; `display_width` and `display_height` track the official
  full-size image so display dimensions remain accurate after cropping.
  Legacy assets continue rendering their saved framing until the framing is
  next saved or reset. Crop updates use the active parent's version and append
  the corresponding history event.
  `byte_size` counts all distinct stored source and display files, and
  `source_byte_size` counts the retained source variants. Portable bundle v8
  preserves all image variants and paired Makes fields; versions 1 through 7
  treat their full and
  thumbnail files as the source. Public projections sign only official
  display paths, never retained source paths.
  Recipe photos also have a unique, persisted two-digit reference code within
  their recipe, independent of gallery order. Instruction shorthand resolves
  through the stable asset UUID; the visible code is only an authoring label.
  Account quota counts every retained source and official display file, not
  the staged upload.
- Trashing a parent hides its media without breaking the association.
  Permanent parent purge queues the staged and processed object paths before
  cascading the media metadata.

## Configuration Boundaries

Volume and weight units are fixed recognized definitions. Count has no unit.
Things units and Feel phrases are account-managed configuration. Their storage
categories remain `informal_unit` and `unmeasured_phrase`.
Ingredients, food types, meal types, cuisines, equipment, Time Types, verdicts,
enthusiasm options, tags, ingredient nutrition profiles, and ingredient measure
equivalents are account-managed. Time Types use the existing picklist revision,
history, rename, merge, and delete lifecycle.

Trusted density belongs to the canonical ingredient, not a recipe row. The first
release permits one trusted density per ingredient.

Recipe saves persist authored Volume/Weight measurements and manual overrides,
not a density-derived counterpart. A single saved dimension may display its
missing counterpart in private recipe detail and edit views using the current
trusted density; a saved pair is an explicit manual override. Density changes
do not write recipe measurements, versions, or history. The one-time
`20270130000000_effort13_trusted_density_refresh` migration removes Weight
from existing paired measurements only when the owning canonical ingredient
has a trusted density, retaining Volume. Pairs without a density and
Weight-only rows remain unchanged.

DLC 12 adds one optional nutrition profile and one optional Count-or-Things
measure equivalent per canonical ingredient. Recipe ingredient overrides keep
their own basis and stale acknowledgement; recipe-level overrides are
whole-recipe totals. These records participate in account-scoped RLS, catalog
revision/history, recipe version/history, Trash/restore, bundles, and
offline snapshots as defined by the [DLC 12 brief](slices/updates/dlc/dlc-12-recipe-nutrition.md).
When an equivalent and trusted density coexist, density resolves the
cross-dimension value without persisting that derived value as another
equivalent. A legacy two-dimension mapping uses Weight as the compatibility
source until it is edited; the original pair remains stored until that edit
commits a chosen source. Removing density before editing leaves both values
explicit. Reader unit choices remain transient recipe-display state.

Slice 13 stores `volume_system` and `weight_system` on Account as non-null
preferences. Both default to `us_customary`; the values may be `us_customary`,
`metric`, or `recipe`. DLC 29 adds `recipe` as a display preference, not an
intrinsic measurement-unit system. Existing accounts keep their current
defaults when the migration is applied. Signed-in Users retain their
existing account read policy, but direct updates remain restricted. A narrow
authenticated preference function derives the account from `auth.uid()` and
updates only its explicit allow-listed preference columns; it accepts no
account ID and is not executable by `public` or `anon`.

DLC 08 adds the non-null Account field
`include_instruction_photos_in_private_print`, defaulting to `true` for
existing and new accounts. It controls inline instruction photos in private
print and standalone outputs; gallery photos are always omitted. Its value is
included in database bundle preferences and remains optional when importing
older bundles.

The DLC 09 print preference also adds the non-null Account field
`repeat_ingredients_in_private_print`, defaulting to `true` for existing and
new accounts. It supplies the private **Page Settings** default for Print,
HTML, PNG, and PDF; changes made on a recipe page are transient. The preference
is included in database bundles and remains optional when importing older
bundles.

The private-only details preference adds the non-null Account field
`include_private_details_in_private_print`, defaulting to `false` for existing
and new accounts. It controls whether User-only metadata, notes, pairings, and
references are included in private Print and Download outputs. Page-level
changes are transient; the preference is included in database bundles and
remains optional when importing older bundles. Recipe tags are not included in
standalone output regardless of this preference.

## Required Future Detail

Before database implementation, define identifiers, nullability, delete and
trash/purge behavior, record versioning for edit-conflict detection, uniqueness, indexes, query/search representation,
import IDs,
validation, and Supabase row-level security policies. Record those verified
choices in the relevant slice brief rather than treating this document as a
ready-to-run schema.

For Slice 1, the brief must define the minimal Account record, its one-to-one
link to the authenticated user, private storage-path ownership, and RLS
policies. Its deterministic tests create local Auth users directly only to
arrange fixtures; invitations, admin status, production sign-up enforcement,
and recipe tables are out of scope until their assigned slices.

Slice 2 adds `is_admin` and `sign_in_method` to Account. Normal authenticated
clients cannot update those columns. Server-side administrative operations
must verify the current Auth user and `is_admin` before using the Supabase
secret-key client. Invitation state remains owned by Supabase Auth rather than
being duplicated in an application table.
