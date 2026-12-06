# Purpose: Implement the five difficulty-2 Admin Updates classified as Change in Recipe Box

- [x] Fetch current Admin Updates and match the five selected `Change` entries; exclude `Feature` entries.
- [x] Research the relevant recipe state, save shortcut, publication Author, recipe-list tag, and public attribution contracts.
- [x] Draft one consolidated review effort with separate implementation slices and record unresolved product decisions.
- [x] Resolve effort-level display/privacy questions and get approval for the consolidated effort.
- [x] Write five focused implementation slice briefs for user review before production changes.
- [x] Pause for user review; make no production changes until review is complete.
- [x] Resolve remaining product questions from slice-brief review and receive approval to implement.
- [x] Replace the recipe save shortcut with focused failing tests first.
- [x] Add the When needed state with focused failing tests first.
- [x] Show private tags in desktop recipe Lists with focused failing tests first.
- [x] Make Magazine and Site Author optional with focused failing tests first.
- [x] Add recipe Author and public/private byline behavior with focused failing tests first.
- [x] Verify focused tests, relevant type/lint/build checks, and any migration requirements.
- [x] Inspect changed UI journeys at representative desktop/mobile sizes when the app is available.
- [x] Reconcile product references and decision records; apply the versioning rule if appropriate.
- [x] Reorganize plan brief directories and update references, leaving the app-updates skill for the user.
- [x] Rename the umbrella brief to `effort-3-difficulty-2-changes.md` and verify no stale filename references remain.
- [x] Put recipe Author before URL for Site/Magazine, remove the redundant reset control, and verify default restoration
  at desktop/mobile widths.
- [x] Show the resolved Author on private recipe details and align the action bar with the title whenever the desktop
  heading has enough width.
- [x] Reflow private detail actions based on the rendered title and toolbar widths; place Last made below controls when stacked.
- [x] Bottom-align inline private action controls with the title text and give the byline/source URL the full header width.
- [x] Keep the private byline close beneath the title without extra spacing from the inline toolbar row.
- [x] Make inherited Author text clearly lighter than an override while keeping its contrast readable.
- [x] Align photo-layout Recipe details with the Ingredients/Instructions reader at desktop and mobile widths.
- [x] Verify focused geometry tests, visual layouts, type/lint/whitespace, product contracts, and the patch version.
- [x] Keep inline Last made out of heading flow so it cannot separate the private recipe title from its byline.
- [x] Preserve the title's intrinsic width and re-evaluate action-bar fit after viewport resizes; cover narrow/wide
  resize cycles.
- [x] Update the private-header visual contract and bump the patch version for the verified fix.
- [x] Audit the effort docs and tests; reconcile the current version and Author
  contrast contract, then run focused unit, database, E2E, type, and build checks.
- [ ] Manually verify browser-native Ctrl+S/Cmd+S behavior on an active recipe
  form; automated coverage confirms the app does not prevent the event.
