# Slice: Add the When needed recipe state

Status: Implemented locally; focused automated verification passes.

## Outcome

Add **When needed** as a fourth recipe state for a recipe that may be useful someday but is not currently needed or
especially desired. It is distinct from Want to try.

## Scope and data contract

- Add a stable state value (proposed `when_needed`) to the shared recipe state type, editor options, save validation,
  search/filter models, and portable recipe JSON.
- While in When needed, display Made as zero and Last Made as empty without overwriting stored values.
- A successful first Made action changes the state to Tried, sets Made to one, and records the current timestamp using
  the existing Made action path.
- When State is manually saved from When needed to Tried, initialize Made to one and Last Made to the server timestamp
  only if the stored Made count is zero. If stored Made values were preserved from before When needed, reveal them
  without incrementing or replacing their timestamp. This follows the existing Tried initialization contract.
- Keep state and Made details out of the public recipe allow-list.
- Use a forward migration for database constraints/RPC validation. Do not rewrite or run historical migrations against a
  hosted database.

## Interaction and failure behavior

- State selection is staged in the recipe form until explicit Save. Canceling or leaving without saving discards the
  selection; reloading shows the last saved state.
- If an existing recipe is saved with When needed, prior Made values remain stored. Clearing/choosing another state
  follows the current state-transition rules.
- The Made control remains owner-only and uses its existing pending, success, and error states. A failed action must not
  change the stored or displayed state/count.
- Keep the existing accessible State label, visible focus, keyboard flow, and responsive form layout. The visual state
  must not rely on color alone.

## Automated acceptance tests

- Verify selecting, saving, reloading, and changing from When needed in create/edit flows.
- Verify Made shows zero and Last Made is empty while stored values remain intact.
- Verify the first successful Made action transitions to Tried, resets count to one, and records its timestamp; a
  failure leaves the prior state unchanged.
- Verify manually saving When needed to Tried initializes a zero count to one with the server timestamp, but restores an
  existing positive count and timestamp without incrementing.
- Verify search/filter behavior, Recipe JSON schema validation/import mapping,
  older JSON defaults, and rejection of unsupported state values.
- Verify all three existing states, their Made semantics, and public-data exclusions remain unchanged.
- Run migration and RPC tests against local Supabase, plus focused state, JSON, E2E, type, lint, and build checks.

## Verification

- `npm run typecheck` passed.
- Focused Recipe JSON/state unit tests passed: 45 tests across five files.
- `npm run test:database -- supabase/tests/when_needed_state.test.sql` passed:
  nine assertions on the local Supabase stack.
- Targeted Biome checks passed.
- The focused When needed E2E flow passed in Chromium and Fold 6. No screenshot
  was captured because the state option reuses the unchanged form layout.
- Repository `npm run lint:md` exits non-zero with Markdown diagnostics across
  multiple docs; unrelated existing prose was left unchanged.

## References and follow-up

- [DLC 49: Made Counter and Last-Made Stamp](../dlc/dlc-49-made-counter.md)
- [Recipe state rules](../../../../../src/lib/recipes/recipe-rules.ts)
- [Recipe data and search](../../../../../src/lib/recipes/data.ts)
- [Recipe form](../../../../../src/app/recipes/recipe-form.tsx)
- [Recipe JSON schema](../../../../../schemas/recipe-json-v1.schema.json)
- [Recipe JSON validation](../../../../../src/lib/recipe-json/validation.mjs)
- Product references, the data model, visual guide, decision log, and
  relevant import/export contracts were updated for the verified behavior.
