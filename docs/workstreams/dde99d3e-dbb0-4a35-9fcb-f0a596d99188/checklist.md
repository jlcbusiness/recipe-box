# Purpose: Prepare, review, implement, and verify recipe links as ingredients

- [x] Fetch the current Admin Updates entry and confirm the target is active.
- [x] Read repository guidance and relevant product, data, design, and roadmap contracts.
- [x] Inspect the existing ingredient editor, recipe-link behavior, persistence, and focused tests.
- [x] Draft one review brief and link it from the effort assessment.
- [x] Obtain approval and revise the brief based on the user's feedback.
- [x] Write failing focused tests for the approved end-to-end behavior.
- [x] Implement the migration, save/load, private/public display, Used in reverse lookup, and recovery integration.
- [x] Verify focused tests, types, lint, accessibility, and relevant build checks.
  Full Markdown lint has unrelated existing findings; see the trace.
- [x] Reconcile the roadmap, product references, decision log, and version metadata with verified behavior.
- [x] Reorder private recipe detail to Notes/Nutrition, Used in, Pairs With, then References; update its design contracts and assert the order in E2E.
- [x] Group Notes, Used in, Pairs With, and References in the private right-hand column beside Nutrition, with full-width fallback and mobile stacking; update contracts and verify responsive geometry.
- [x] Put References last on mobile in visual and screen-reader order while preserving the desktop columns; update contracts and verify responsive behavior.
- [x] Reconcile reader-versus-edit ordering in the decision log and Slice 11, and refresh the affected E2E assertions.
