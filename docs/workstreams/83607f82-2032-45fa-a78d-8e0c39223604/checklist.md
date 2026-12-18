# Purpose: Implement trusted-density refresh and derived amounts

- [x] Fetch the current Admin Updates entry and confirm it is the requested Feature.
- [x] Inspect the worktree, roadmap, product references, implementation, and focused tests.
- [x] Prepare the Effort 13 review brief and identify unresolved decisions.
- [x] Obtain approval for the proposed behavior and account-wide one-time migration.
- [x] Write failing tests for the approved behavior before production changes.
- [x] Implement the approved private density-derived recipe behavior.
- [x] Run focused unit tests, typecheck, Biome, migration, and browser checks.
- [x] Reconcile product documentation, roadmap, decision log, and versioning.
- [x] Run targeted Markdown lint and record its result in the execution trace.
- [x] Seed representative densities for the most common fixture ingredients,
  include all cutoff ties, and verify local reseed idempotence.
- [x] Hide reader derivation cues while preserving the output-filtering marker.
- [x] Make the Trusted Densities value open inline editing and highlight the
  ingredient name on hover, without a tooltip or hover styling on the value.
- [x] Prevent long ingredient names from overlapping density values on mobile.
- [x] Update product contracts and focused browser coverage for the refinements.
- [x] Keep the equation's appearance unchanged on hover while highlighting the
  ingredient name.
- [x] Verify desktop/mobile behavior, targeted E2E, typecheck, lint, and version.
- [x] Align the existing-row density editor controls and preview, with
  regression geometry checks and updated product contracts.
- [x] Verify the final editor layout on Chromium and Fold 6 and record the
  focused checks and Markdown lint baseline.
- [x] Audit Effort 13 documentation and tests; format derived gram editor
  amounts to at most one decimal while retaining exact internal conversions.
- [x] Verify one-decimal scalar/range display, exact conversions, serialization,
  desktop/mobile journeys, patch version, and completion records.
- [x] Keep common and decimal Divide remainders, including `0.03 cup`, on one
  line at narrow and wide desktop widths; verify containment, update contracts,
  and bump the patch version.

The current full `npm run lint:md` run reports 32 existing violations in
unrelated guidance and older workstream records. The targeted refresh journey
and recipe editor journey pass on Chromium and Fold 6.
