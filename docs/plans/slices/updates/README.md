# Recipe Box DLC Roadmap

## Purpose

This roadmap organizes ideas in [the DLC brainstorm](../../discussion/dlc.md) and
remaining product deferrals in [the deferred-work inventory](../../discussion/later.md)
into candidate implementation slices. DLC numbers are independent of Slices
0–25. The order reflects dependencies and a sensible path through the work, not
priority or commitment. Phase order controls execution; DLC identifiers remain
stable even when a later-numbered repair belongs earlier. Each brief is a
planning boundary; expand and verify its product decisions before
implementation.

**Status:** Deferred items are indefinitely out of active plans and are
revisited only if a need arises. Canceled items are not active work unless
explicitly reopened.

## Delivered items excluded from new work

Equipment and managed recipe picklist values already exist in Settings, and
recipes can select existing values. DLC 25 delivered inline creation of
Equipment, Food Type, Meal Type, and Cuisine values from the recipe editor,
repaired the two-Enter commit and Tab/Arrow keyboard flow for ingredient rows
and measurements, and restored unordered and ordered Markdown list authoring
and rendering in instruction steps. Still-image upload and display exist; DLC
06 implements reversible framing for recipe photos and publication covers,
while retaining the existing single-image viewer without gallery navigation.

## Roadmap order

### Phase 0: Repair existing editor workflows

- **DLC 25 (implementation delivered):** [Recipe editor entry and picklist behavior](dlc/dlc-00-recipe-editor-entry-and-picklist-behavior.md)

### Phase 1: Navigation and authoring foundations

- **DLC 01 (delivered):** [Navigation and picklist typeahead](dlc/dlc-01-navigation-and-picklist-typeahead.md)
- **DLC 02 (delivered):** [Recipe reader and measurement polish](dlc/dlc-02-reader-and-measurement-polish.md)
- **DLC 03:** [Ingredient sets](dlc/dlc-03-ingredient-sets.md)
- **DLC 04:** [Ingredient amount semantics and references](dlc/dlc-04-ingredient-amounts-and-references.md)
- **DLC 05:** [Instruction authoring and references](dlc/dlc-05-instruction-authoring-and-references.md)

### Phase 2: Media and recipe presentation

- **DLC 06:** [Image framing and gallery](dlc/dlc-06-image-framing-and-gallery.md)
- **DLC 07:** [Video and animated media](dlc/dlc-07-video-and-animated-media.md)
- **DLC 08:** [Recipe reading, public, and print layout](dlc/dlc-08-recipe-public-and-print-layout.md)
- **DLC 09:** [Standalone recipe exports](dlc/dlc-09-standalone-recipe-exports.md)

### Phase 3: Recipe knowledge and discovery

- **DLC 10:** [Recipe score, stars, and hearts](dlc/dlc-10-ratings-and-favorites.md)
- **DLC 11:** [Yield and servings](dlc/dlc-11-yield-and-servings.md)
- **DLC 12:** [Recipe nutrition](dlc/dlc-12-recipe-nutrition.md)
- **DLC 13 (locally delivered):** [Advanced Rules expressions](dlc/dlc-13-advanced-query-groups.md)
- **DLC 14:** [Saved views](dlc/dlc-14-saved-views.md)
- **DLC 15 (deferred):** [Expanded recipe search](dlc/dlc-15-expanded-recipe-search.md)
- **DLC 16 (deferred):** [Ingredient density profiles](dlc/dlc-16-ingredient-density-profiles.md)

### Phase 4: Cooking, history, and operations

- **DLC 17 (canceled):** [Full-screen cooking mode](dlc/dlc-17-full-screen-cooking-mode.md)
- **DLC 18 (deferred):** [Recipe and catalog history](dlc/dlc-18-recipe-and-catalog-history.md)
- **DLC 19 (canceled):** [History bundle support](dlc/dlc-19-history-bundle-support.md)
- **DLC 20 (deferred):** [Expanded offline use](dlc/dlc-20-expanded-offline-use.md)
- **DLC 21 (canceled):** [App-controlled installation prompt](dlc/dlc-21-installation-prompt.md)
- **DLC 22 (deferred):** [Configurable Trash retention](dlc/dlc-22-configurable-trash-retention.md)
- **DLC 23 (deferred):** [Households and account roles](dlc/dlc-23-households-and-account-roles.md)
- **DLC 24:** [Account content reset](dlc/dlc-24-account-content-reset.md)

### Phase 5: Recipe and document-output follow-up

- **DLC 26 (delivered):** [Recipe-editor save shortcut](dlc/dlc-26-recipe-editor-save-shortcut.md)
  uses `Ctrl+Alt+Shift+S` (`Cmd+Option+Shift+S` on macOS) for create and edit
  forms. Shortcut saves stay in the editor; the visible Save button keeps its
  current behavior, and the app leaves native `Ctrl+S`/`Cmd+S` behavior alone.
- **DLC 27 (candidate):** [Ingredient sets and instruction groups](dlc/dlc-27-ingredient-instruction-groups.md)
  will define how ingredient sets pair with instruction groups and how those
  sections flow through print and standalone exports.
- **DLC 29 (delivered):** [Recipe-specific unit display](dlc/dlc-29-recipe-specific-unit-display.md)
  adds a `Recipe` choice to the independent Volume and Weight preferences so
  private reading and printing preserve each saved measurement's unit system
  while allowing same-system simplification.

### Phase 6: Administration and release operations

- **DLC 28 (implemented):** [Admin Updates](dlc/dlc-28-admin-updates.md) adds an
  administrator-only Updates tab for globally shared, individually managed
  Fix and Feature entries with versioned completion, archive/restore, and
  append-only audit history.

### Phase 7: Public sharing and Recipe Tin

- **DLC 30 (implemented; production 500 resolved):**
  [Safe public recipe publishing](dlc/dlc-30-safe-public-recipe-publishing.md)
  makes recipes private by default, confirms the copy consequences when
  sharing a private link, and adds a public username and guarded photo delivery.
- **DLC 31 (delivered; depends on DLC 30):**
  [Save public recipe copies](dlc/dlc-31-save-public-recipe-copies.md) saves the
  public allow-listed recipe and photos as a private Recipe Tin copy with a
  protected, titled source reference and schema-v10 import/export support.

### Phase 8: Settings navigation

- **DLC 32 (implemented in app version 1.6.0):**
  [Settings tabs](dlc/dlc-32-settings-tabs.md) organizes the existing Settings
  sections into Preferences, Recipe data, and Account & data tabs without
  changing the settings workflows themselves.

### Phase 9: Recipe time authoring

- **DLC 33 (implemented in app version 1.7.0):**
  [Configurable recipe times](dlc/dlc-33-configurable-recipe-times.md) replaces
  fixed time fields with configurable time-type entries, expression input, and
  an automatically derived total.

### Phase 10: Account destinations and administration

- **DLC 34 (candidate):**
  [Account destinations and admin settings](dlc/dlc-34-account-and-admin-settings.md)
  moves Username and App data to dedicated pages linked from the Account menu,
  and consolidates Accounts and Updates into admin-only Settings tabs.

### Phase 11: Ingredient measure conversion

- **DLC 35 (implemented in app version 1.9.0):**
  [Count and Things measure equivalents](dlc/dlc-35-count-things-measure-equivalents.md)

### Phase 12: Recipe copying

- **DLC 36 (implemented in app version 1.10.0):**
  [Duplicate recipes](dlc/dlc-36-duplicate-recipes.md) adds direct, private recipe
  duplication while preserving protected source attribution and distinguishing
  a duplicate from a direct public save.

### Phase 13: Recipe editor entry

- **DLC 37 (implemented in app version 1.11.0):**
  [Recipe metadata typeahead and ingredient Size](dlc/dlc-37-recipe-metadata-picklist-typeahead.md)
  adds searchable explicit-add metadata suggestions, Size for Cubed, Diced,
  and Sliced preparations, and populated-dimension selection for divided rows.

### Phase 14: Separate Divide from Preparation

- **DLC 38 (implemented in app version 1.12.0):**
  [Separate Divide from Preparation](dlc/dlc-38-separate-divide-from-preparation.md)
  makes division independent from Preparation, adds a conditional desktop
  Divide column, and gives mobile a compact labeled second line without adding
  another column.

### Phase 15: Division and preparation refinements

- **DLC 39 (implemented in app version 1.13.1):**
  [Division and Fractional Size](dlc/dlc-39-division-and-fractional-size.md)
  applies metric ratio shorthands in both reader presentations, adds a
  whole-ingredient mention option for divided rows, and accepts fractional
  inch sizes for Cubed, Diced, and Sliced ingredients.

### Phase 16: Admin Updates classification

- **DLC 40 (implemented in app version 1.14.0):**
  [Admin Update Change Classification](dlc/dlc-40-admin-update-change-type.md)
  adds Change as a third required classification alongside Fix and Feature.

### Phase 17: Programmatic access to Admin Updates

- **DLC 41 (implemented; production API verified):**
  [Programmatic Access to Admin Updates](dlc/dlc-41-admin-updates-api.md)
  provides a read-only, API-key-authenticated REST endpoint for people,
  scripts, and Copilot without making the tracker public.

### Phase 18: Admin Updates and recipe experience follow-ups

The remaining slices are ordered approximately by implementation effort. DLC
42 through DLC 48 are implemented. DLC 46's focused breadcrumb, history, and
direct-destination checks pass on Chromium and Fold 6. DLC 47's focused theme
and cover checks pass on Chromium and Fold 6. DLC 49 is implemented in app
version 1.21.0. The approved
[Difficulty-2 Admin Updates effort](effort-3-difficulty-2-changes.md) extends
its Made semantics to When needed and delivers four related changes: the recipe
save shortcut, private desktop-list tags, optional Magazine/Site Authors, and
recipe Author/bylines. All five slices are implemented locally in app version
1.24.14.

- **DLC 42 (implemented; app version 1.15.1):**
  [Admin Update Text Reflow](dlc/dlc-42-admin-update-text-reflow.md) moves narrow
  Update text below its controls based on available text width.
- **DLC 43 (implemented; app version 1.16.0):**
  [Rating Labels and Detail Control](dlc/dlc-43-rating-scale-guidance.md) adds
  named choices and an immediate hand-drawn detail control without changing
  stored score values.
- **DLC 44 (implemented; app version 1.17.0):**
  [Recipe Detail Metadata and Rating](dlc/dlc-44-recipe-detail-metadata-and-rating.md)
  reduces private detail metadata, defines output-specific behavior, and
  reuses DLC 43's view-mode Rating control.
- **DLC 45 (implemented; app version 1.17.1):**
  [Prevent Saving an Own Public Recipe](dlc/dlc-45-prevent-own-public-recipe-copy.md)
  blocks redundant copies and explains why.
- **DLC 46 (implemented; app version 1.18.0):**
  [Nested Library Breadcrumbs](dlc/dlc-46-nested-library-breadcrumbs.md) shows
  paths for pages whose parent is not a main-menu destination.
- **DLC 47 (implemented; app version 1.19.0):**
  [Publication Type Themes](dlc/dlc-47-publication-type-themes.md) applies
  restrained type colors across non-Tin workflows, with a white Book page and
  slightly gray navigation, while preserving the Recipe Tin and unrelated-route
  palettes, mixed-type Library cues, and normal covers.
- **DLC 48 (implemented; app version 1.20.0):**
  [Pre-Recipe Preparation Instructions](dlc/dlc-48-pre-recipe-prep-instructions.md)
  adds a separate Markdown field and callout for advance work across private,
  public, offline, bundle, history, and paginated output flows.
- **DLC 49 (implemented; app version 1.21.0):**
  [Made Counter and Last-Made Stamp](dlc/dlc-49-made-counter.md) records private
  daily marks, count, latest make time, Find filters, and hidden-by-default
  columns in Find and publication recipe lists.

### Phase 19: Text-only recipe import

- **DLC 50 (implemented locally):** [Text-only Recipe JSON Import](dlc/dlc-50-recipe-json-import.md)
  imports one or more name-only or fully authored recipes into the publication
  currently open. It adds downloadable JSON template and schema files to the
  publication transfer menu and uses add-only conflict choices.

### Phase 20: Admin Update UI polish

- **DLC 51 (implemented; app version 1.22.3):**
  [Admin Update UI Polish](dlc/dlc-51-admin-update-ui-polish.md)
  renders Amount Type labels in lowercase, reduces reader Specifics
  to 0.90em, and orders the existing publication Transfer, Edit, and Add Recipe
  actions.

### Phase 21: Admin Update feature follow-up

- **DLC 52 (implemented; app version 1.23.0):**
  [Admin Update Feature Follow-up](dlc/dlc-52-admin-update-features.md) colors
  **Will not try** in Details tables and adds direct recipe editing from a
  publication's Details view.

## Sequencing notes

- DLC 25's implementation establishes the current recipe-editor baseline for
  inline picklist creation, ingredient keyboard entry, and instruction lists.
  Its remaining acceptance-test coverage gaps are recorded in the brief.
- Build ingredient sets (DLC 03) before group-aware amounts and references
  (DLC 04), then add structured instruction references (DLC 05).
- Extend media (DLC 06–07) before setting the shared reading, public, and print
  contract (DLC 08), then implement portable exports (DLC 09).
- Define Advanced Rules expressions (DLC 13) before saved views (DLC 14); reuse that query
  model for expanded search (DLC 15) where appropriate.
- Define richer serving semantics (DLC 11) before nutrition calculations
  (DLC 12). Density profiles (DLC 16) are independent.
- DLC 19 history bundle support is canceled. If DLC 20 offline use or DLC 23
  household collaboration is rescheduled, each requires a focused architecture
  proof first.
- DLC 27 depends on ingredient sets (DLC 03), instruction authoring (DLC 05),
  and the paginated document-output contract (DLC 09); its relationship and
  editor behavior must be resolved in its brief before implementation.
- DLC 28 depends on the admin authorization boundary from Slice 2 and the
  Markdown authoring behavior from DLC 05. It is independent of DLC 26 and 27.
- DLC 24 means erasing account content while retaining authentication. Full
  account deletion is a separate, existing guarded administrative capability.
- DLC 31 depends on DLC 30 so viewers are told that publishing permits copies
  before a Save action exists. Copies remain private and retain protected source
  attribution.
- DLC 33 reuses the existing recipe-picklist manager and recipe save path. Its
  approved migration maps total-only legacy recipes to Cook, derives totals
  from component entries when present, rounds expression results half-up, and
  retains only Total Time in Find Recipes.
- DLC 47–49 are independent. DLC 47 and DLC 48 are implemented; resolve DLC
  49's open decisions and reconcile its approved behavior with the
  comprehensive reference before implementation.
  DLC 44's interim private-detail composition will shift when DLC 49 adds its
  Made control and last-made information.

## Existing deferrals not assigned a DLC brief

Acceptance and verification tasks remain in the [deferred-work inventory](../../discussion/later.md).
They are not product slices or scheduled work.
