# Effort 9: Load only a screen's worth in tile mode

**Status:** Implemented locally in app version 1.29.0. The user's clarified
continuous-scroll direction supersedes the earlier pagination proposal.

## Source and outcome

Admin Updates entry `f1aaa963-739d-4527-8768-b40b69db2a30` requests loading a
screen's worth in tile mode for speed. The user clarified that Find Grid should
be a single finite scrolling list: append recipes as the user approaches the
end, retain everything loaded, and avoid fetching the whole collection while
idle. See the [effort assessment](../../admin-updates-effort-assessment.md).

## Scope and existing patterns

- Find Grid alone uses incremental loading. Find List and Details, and
  publication recipe explorers, retain their existing pagination.
- Keep the existing responsive Grid cards, matching count, filters, sorting,
  owner-scoped search, and empty states. No migration or external API change.
- [Slice 17](../build/17-find-recipes.md) specifies bounded owner-scoped search
  and deterministic ordering. The
  [comprehensive reference](../../comprehensive-reference/04-publications-and-search.md)
  preserves criteria when changing view and resets results when sorting.
- The [visual guide](../../visual-design.md) defines the existing cards. The
  shared authenticated desktop Grid is an appropriate card reference, but
  Previous/Next was the wrong interaction for this request.
- [MDN Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API)
  describes asynchronous viewport observation. A throttled scroll check
  instead prevents a resize alone from initiating a request.

## Behavior and boundaries

- Before the first Grid request, calculate complete columns and rows using
  the Grid width, viewport space below the result area, 220px minimum tile
  width, 234px tile height, and 12px gaps. Request
  `min(100, max(10, columns * rows))` recipes.
- Recalculate after 250ms without a resize event. Resizing does not request or
  remove recipes. The new estimate can size a later batch.
- When downward scrolling brings the end of the Grid within half a viewport of
  the viewport bottom, request one batch and append it. A keyboard-accessible
  **Load more** button is an explicit alternative. Only one request can be in
  flight, and loading stops at the last matching result.
- The next offset is the number of records consumed, not a page number
  multiplied by batch size. Enrichment loads only for each batch's recipe IDs.
  Existing legacy Grid page URLs start at the beginning of the continuous list.
- Search/filter submission, sorting, direction, and view changes cancel stale
  work and start the relevant result set. Reload or returning from a recipe
  starts again at the top; restoring deep scroll position is out of scope.
- An initial or later request failure preserves criteria; a later failure also
  retains loaded cards and offers **Retry** without automatic retry loops.
  Loading, failure, and completion have status or alert announcements.
- As with the existing offset search, changes to matching recipes in another
  session while scrolling may affect later ordering. Virtualization and
  unloading are out of scope.

## Verification

- Unit tests cover tile-fit arithmetic, bounds, resize settling, cancellation
  and late-response rejection when criteria change, and explicit initial-load
  recovery after network, malformed-response, or mismatched-offset failures.
- The focused browser test covers the 10-recipe floor, authentication, old
  page URLs, no request on resize, near-end loading, single-flight requests,
  failure/retry, a larger batch after resize, offsets, sorting reset, and end
  of results in Chromium and Fold 6.
- Grid-opinion and recoverable-query-error browser regressions pass on both
  projects. Desktop and mobile screenshots and no-horizontal-overflow checks
  were inspected in the shared local app.
- Typecheck, isolated production build, and repository-wide source lint pass.
  The full unit suite passes with bounded concurrency. The full browser run
  did not pass: the latest completed run had 534 passed, one failed, and
  17 skipped. The affected source-links test passed focused checks after a
  readiness adjustment. A subsequent run was stopped under memory pressure
  after further failures; their causes remain unverified. The full browser
  and accessibility gates remain unverified. The workstream records track the
  remaining investigation.
- The database suite exposed an unrelated regression: the tag-column migration
  replaced Made/Last Made filter handling. A forward migration restores those
  comparisons while retaining tag membership behavior; all 358 database
  assertions now pass locally. No hosted database has been changed.
