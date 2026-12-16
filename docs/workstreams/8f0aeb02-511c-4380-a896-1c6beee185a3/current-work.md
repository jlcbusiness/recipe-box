# Purpose: Fix ingredient suggestion ordering in narrow-pane recipe entry

## Progress History

- 2026-12-15: Started investigating why ingredient suggestions order differently in narrow-pane entry.
- 2026-12-15: Found that the shared suggestion component sorts only when `prefixMatchFirst` is set; desktop row entry supplied it, while the mobile pane did not. Set it on the pane and added a regression for Salt, Garlic Salt, and Smoked Salt.
- 2026-12-15: The isolated browser regression, targeted Biome check, and TypeScript check passed. The larger existing mobile editor scenario timed out at both 30 and 60 seconds, so its completion remains unverified.

## Save Point

- Goal/status: Fix and verify ingredient suggestion ordering in narrow-pane recipe entry; implementation and focused checks complete.
- Repository/branch: `/home/joshlamont/Code/recipe-box`, `main`.
- Current step: Complete.
- Last verified result: The focused narrow-screen browser test passed; targeted Biome and `tsc --noEmit` passed.
- Next action: None. The broader mobile editor scenario timed out and was not rerun after isolating the regression.
- Checklist: [checklist.md](./checklist.md).
- Trace: [trace.md](./trace.md), last recorded action: successful focused browser and static checks.
