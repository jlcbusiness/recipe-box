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
- [x] Add failing browser coverage for sticky headers and viewport-based
  individual/all-column auto-fit in Find and publication Details.
- [x] Implement the sticky Details header, Name-edge fit-all control,
  viewport-based width measurement, and symmetric non-overlapping headers.
- [x] Keep the aria-hidden sticky copy out of sequential Tab order while
  preserving pointer interactions, and verify the 720px mobile boundary.
- [x] Reconcile the visual guide, effort brief, roadmap, and workstream records;
  run focused checks and bump the patch version to 1.27.3.
- [x] Review and approve the Name-divider and publication-filter-reset
  sub-slices before production changes.
- [x] Reproduce the Name-divider behavior in an isolated Playwright account
  and verify alignment, reachability, and horizontal overflow after fit-all.
- [x] Add focused Playwright coverage and implement publication Details
  filter-recovery behavior for desktop and mobile.
- [x] Finish targeted lint, documentation checks, and production build; record
  the final verification and remaining unverified checks.
- [x] Record full-suite, performance-profile, and comprehensive accessibility
  checks as unverified rather than implying they passed.

## Additional publication Name/Edit correction

- [x] Fetch the current Admin Updates list and get approval to handle this
  correction as a standalone request because no matching entry was present.
- [x] Reproduce the narrow publication Name/Edit collision with an isolated
  browser test.
- [x] Reserve publication Details Name width for the edit target and constrain
  the title without changing Find's Name minimum or mobile treatment.
- [x] Verify desktop/mobile geometry and preserve sticky-header fit-all
  behavior.
- [x] Reconcile the visual guide, Effort 7 brief, assessment, roadmap, and
  workstream records; bump the app patch version.
- [x] Run focused unit/E2E, type, lint, documentation, whitespace, and isolated
  production-build checks; record remaining unverified scope.

## Additional List-columns chooser layering correction

- [x] Reproduce the chooser overlapping fixed navigation at a 641px viewport
  and verify it receives pointer hits above the navigation.
- [x] Raise the chooser's stacking context only while open and assert the
  actual overlap and topmost hit in publication Details E2E coverage.
- [x] Update the visual contract, Effort 7 brief, assessment, and roadmap; bump
  the app patch version to 1.27.6.
- [x] Verify focused Chromium, typecheck, targeted lint, documentation, an
  isolated production build, package-version consistency, and whitespace;
  clean up build output and restore the shared browser viewport.
- [x] Record the full suite, performance profile, and comprehensive
  accessibility audit as unverified.

## Additional fit-all measurement correction

- [x] Trace the incorrect fit-all measurement to duplicate column markers in
  mobile metadata nested inside the Name cell.
- [x] Measure direct row table cells and strengthen the focused auto-fit
  regression for the complete State value and its horizontal spacing.
- [x] Pass the focused Chromium test, TypeScript, targeted Biome, focused
  Markdown, whitespace, and isolated production-build checks.
- [x] Bump the patch version to 1.27.7 and update the Effort 7 brief,
  assessment, and Name-divider follow-up status.
- [x] Clean up isolated build output and restore only the build-generated
  TypeScript config references.
- [x] Record full-suite, performance-profile, and comprehensive accessibility
  checks as unverified.
