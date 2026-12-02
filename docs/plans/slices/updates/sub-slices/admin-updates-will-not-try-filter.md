# Sub-slice: Filter Will not try recipes

**Admin Update:** `5058d023-6bc8-4123-9470-c6e569b8c919`

**Status:** Implemented locally; focused Chromium and Fold 6 E2E coverage passes,
including client-side filter navigation, the shared pot-with-red-X icon, and
keyboard/URL behavior.

## Outcome and boundaries

Give owners a direct, immediate way to show or hide **Will not try** recipes
in recipe-explorer results. The **Include Will not try recipes** toggle starts
on, matching the default result set; turning it off applies an explicit
exclusion. Reuse the existing State filter and URL-driven search flow; never
change saved recipe state or Reason.

The control is a named toggle alongside the existing Search-mode
quick filters. It is not a new staged Query operator. Existing Query State
filters remain available. No database or public-payload changes are expected.
Use the same decorative pot-with-red-X artwork as the Made-unavailable
indicator and the Will not try Grid photo treatment.

## Existing pattern and confirmed scope

Find Search currently has immediate Star/Heart toggles. Query already supports
State with `in` and `not_in`; the search RPC and List/Grid results already carry
State. The publication recipe explorer reuses the same marker-toggle pattern.
The requester confirmed the toggle appears in Find and publication-scoped
recipe explorers. Include every State by default; the toggle is on while these
recipes are included, and an explicit owner-selected exclusion turns it off.

## Interaction and recovery

- Selecting or deselecting immediately updates the URL and server-filtered
  results through client-side navigation, without a full document reload. No
  draft or Save action is introduced.
- The default URL/result set includes all States and the toggle is on. Turning
  it off adds the explicit `Will not try` exclusion; turning it on removes only
  that exclusion.
- Preserve search text, other filters, sort, direction, view, pagination
  semantics, and publication scope. Reset to the first result page when the
  effective filter changes.
- The control has a persistent accessible name and pressed state, keyboard
  operation, and visible focus. Its meaning is not conveyed by color alone.
- Visually order the filter controls Will not try, Heart, Star on desktop;
  preserve Star, Heart, Will not try on mobile.
- Keep the pot unfilled in both states, including at rest; the X uses ink while
  off and remains tomato while on. Other uses of the shared icon are unchanged.
- Reload reproduces the URL's selected filter. Clear all removes the explicit
  filter under the existing Clear all contract. A failed search retains the
  criteria and shows the established recoverable error.
- When disabled, exclude only `will_not_try`; keep Want to try, When needed,
  and Tried results. Do not clear any recipe data.

## Acceptance mapped to tests

- E2E: create recipes in all four States; verify the toggle starts on with all
  States included, hides only Will not try when turned off, and restores them
  when turned on.
- E2E: verify state through URL/reload, other filters and search text survive,
  all three marker toggles avoid full document reloads, Clear all behaves as
  documented, and a publication route stays scoped.
- E2E: verify responsive left-to-right filter order in Find and publication
  explorers at desktop, the 721px boundary, and mobile widths.
- E2E: verify the pot stays unfilled and the filter X is ink when off and tomato
  when on in both Find and publication explorers.
- E2E: verify the control's accessible name, `aria-pressed`, keyboard activation,
  visible focus, and no toolbar overflow at mobile widths.
- E2E: force the established search-error path and verify the filter remains
  selected without displaying a zero-result success state.

See the [umbrella effort](../effort-4-difficulty-2-features.md) for shared
research, references, and confirmed scope.
