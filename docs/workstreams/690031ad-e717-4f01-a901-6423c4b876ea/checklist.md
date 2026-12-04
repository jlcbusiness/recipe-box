# Purpose: Implement Admin Update sort and filter by tags

- [x] Fetch the current Admin Updates list and match the requested entry.
- [x] Inspect repository guidance, worktree state, product contracts, current UI,
  implementation, and test coverage.
- [x] Draft the effort brief and pause for user review before production code.
- [x] Apply the user's clarification: all visible recipe columns in Find and
  publication-scoped recipe lists, with filters staged until Apply.
- [x] Decide to reuse the existing request-time facet query and not add a
  persistent facet inventory/cache in this effort.
- [x] Obtain user approval of the revised brief before production code.
- [x] Audit every visible column's filter and sort support in both recipe
  explorer contexts.
- [x] Read the relevant current Next.js guide before application-code edits.
- [x] Write focused failing tests for the approved all-visible-column behavior.
- [x] Implement filter and sort controls for visible Details columns in both
  Find and publication recipe lists.
- [x] Reconcile the visual guide, effort assessment, roadmap, and implementation
  brief; bump the app version to 1.27.1.
- [x] Correct Tag facets to expose individual values and filter by membership
  in Find and publication recipe lists.
- [x] Run focused browser tests, typecheck, targeted lint, and desktop/mobile
  responsive checks.
- [x] Tighten desktop Details header gutters and verify label/filter separation
  and page overflow in both explorer contexts.
- [x] Verify the implemented behavior and record the results in the brief.
- [x] Revise and approve the Details-header filter/chooser follow-up brief,
  including its keyboard-access behavior, before production changes.
- [x] Add focused tests and implement the approved header interaction, word
  wrapping, compact sizing, and scrollbar-safe mobile chooser behavior.
- [x] Verify desktop/mobile behavior and responsive geometry, including the
  300px scrollbar-gutter case; reconcile the product contract and bump to
  1.27.2.
- [x] Verify the production build and configured Tailwind PostCSS transform;
  reproduce the dev-server error in the shared browser, restart the existing
  server with approval, and verify the page renders without the overlay.
- [x] Assert that the filter opens for every visible column in Find and
  publication Details, and that Tag filter drafts do not affect results before
  Apply; run the focused verification checks.
- [x] Record the unrun full suite, dedicated performance profile, and
  comprehensive accessibility audit as non-blocking follow-up checks.
