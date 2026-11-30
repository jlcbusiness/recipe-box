# Deferred Work Inventory

This inventory consolidates work explicitly deferred by the 36 slice briefs (Slices 0–25) and not delivered by a later slice. It separates remaining product capabilities from acceptance and verification work. Inclusion is not a priority or commitment; the linked briefs remain the source of requirements.

## Product work still open

### Accounts and administration

- Add household collaboration, role types beyond Owner, Admin, and Member, and a dedicated invitation-revocation control beyond deleting an invited account. ([Slice 2](../slices/build/2-invites-and-admin.md), [Slice 25](../slices/build/25-go-online.md), [admin action](../../../src/app/admin/actions.ts), [admin controls](../../../src/app/admin/admin-controls.tsx), [admin action tests](../../../tests/unit/admin-actions.test.tsx))

### Search and saved discovery

- Implement named or pinned saved views with creation, duplication, navigation entries, lifecycle management, and restoration of publication scope. ([Slices 10A](../slices/build/10a-library-explorer.md), [18](../slices/build/18-explorer-state.md), [19](../slices/build/19-advanced-queries-and-saved-views.md))
- Add a query builder for nested AND/OR groups and arbitrary clause grouping, along with query explanations and advanced query serialization. ([Slices 17](../slices/build/17-find-recipes.md), [18](../slices/build/18-explorer-state.md), [19](../slices/build/19-advanced-queries-and-saved-views.md))
- Add ingredient-alias search, typo-tolerant or fuzzy/infix matching, OCR, and recipe Reference search; implement public recipe search and public search documents. ([Slice 17](../slices/build/17-find-recipes.md))
- Add star ratings, a separate favorite flag, and a persistent favorites list; the Verdict value “Favorite” does not provide these capabilities. ([Slice 19](../slices/build/19-advanced-queries-and-saved-views.md))

### Recipe, reader, and media

- Introduce a dedicated Yield/Servings model beyond the numeric `serves` value used for scaling. ([Slice 4](../slices/build/4-recipe-card-basics.md), [Slice 13](../slices/build/13-scaling-and-unit-conversion.md))
- Extend density support with multiple or context-dependent profiles per ingredient, temperature/pressure/packing corrections, derivation for Count/Things/Feel, automatic updates to saved recipe quantities when density changes, and density-derived conversion on public or printed recipes. ([Slice 15](../slices/build/15-trusted-density.md))
- Build a full-screen or navigation-replacing cooking experience beyond the current temporary reader mode. ([Slice 16](../slices/build/16-cooking-views.md))
- Add a full-screen image gallery/lightbox, video, and animated-image support. Reversible image framing is delivered separately in [DLC 06](../slices/update-efforts/dlc-06-image-framing-and-gallery.md); navigable gallery behavior remains deferred. ([Slice 12](../slices/build/12-images.md))
- Add instruction-step sorting controls beyond manual reordering. ([Slices 7](../slices/build/7-instructions-and-mentions.md), [7.5](../slices/build/7.5-reorder-interaction-polish.md))
- Add configurable Trash retention periods. ([Slices 8](../slices/build/8-trash-restore-and-print.md), [10B](../slices/build/10b-publication-deletion-and-restore.md))
- Implement application-generated PDF export beyond browser-native Print-to-PDF. ([Slices 8](../slices/build/8-trash-restore-and-print.md), [20](../slices/build/20-export.md))
- Revisit ingredient-set and instruction-group organization so matching recipe
  sections can be arranged and presented independently. This remains an
  unscheduled candidate; the [DLC 27 brief](../slices/update-efforts/dlc-27-ingredient-instruction-groups.md)
  records the decisions required before implementation.
- Revisit these recipe-editor and mobile-detail polish ideas from
  [dlc2.md](dlc2.md): a Custom option with a standard 16-million-color picker
  in place of a fixed color swatch; optional bold, italic, and underline
  emphasis; and a resized primary-image thumbnail in mobile recipe details.
  These are exploratory ideas, not committed scope.

### History, backup, and offline use

- Add the ability to restore recipes or publications to earlier versions, search or filter event history, and browse catalog history. ([Slice 23](../slices/build/23-history-viewer.md))
- Support exporting forensic history in ZIP bundles and importing it into another account; history is currently excluded from both bundle formats. ([Slices 20](../slices/build/20-export.md), [21](../slices/build/21-import.md), [23](../slices/build/23-history-viewer.md))
- Expand offline support to sign-in, editing and saving, publication details, Find/search, history, public pages, private photos, and background synchronization. Current support is limited to cached recipe details and their local index. ([Slice 24](../slices/build/24-install-and-offline.md))
- Add an app-controlled install prompt beyond the browser's supported installation UI. ([Slice 24](../slices/build/24-install-and-offline.md))

## Acceptance and verification still open

- Run the production first-admin bootstrap flow and verify first-admin access. ([Slice 25](../slices/build/25-go-online.md))
- Complete iOS verification for install/offline behavior, wake lock, camera, and touch autocomplete. ([Slices 24](../slices/build/24-install-and-offline.md), [25](../slices/build/25-go-online.md))
- Record a successful scheduled production media-cleanup invocation. The daily 04:00 UTC schedule is configured; do not use a manual production invocation as a substitute without explicitly accepting its cleanup effects. ([Slice 25](../slices/build/25-go-online.md))
- Add targeted database assertions for every rejected publication/location combination and for publication assignment values in recipe-history snapshots. These are test gaps, not missing runtime constraints. ([Slice 9](../slices/build/9-publications-and-recipe-tin.md))

## Out of scope

The slice briefs do not assign future implementation work for automated CI or migration deployment on every Git push, support for multiple deployment environments, or requiring a custom domain for the single-owner deployment. ([Slice 25](../slices/build/25-go-online.md))
