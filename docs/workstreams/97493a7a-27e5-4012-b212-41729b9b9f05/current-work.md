# Purpose: Make Admin Updates entries programmatically available to Copilot

## Progress History

- 2026-11-19: Started feasibility and slice preparation for programmatic
  Copilot access to Admin Updates. The existing Updates controls use
  administrator-authenticated server actions; the retrieval path and best
  access method still need verification.
- 2026-11-19: Confirmed `app_updates` has RLS that limits reads to authenticated
  admins, and the Settings page queries it through the signed-in Supabase
  client. A JSON route can preserve that boundary, but Copilot still needs a
  supported way to authenticate and call it; that changes the slice scope.
- 2026-11-19: The user confirmed the API-key direction. Official VS Code docs
  support remote HTTP MCP servers with environment-variable-backed headers;
  they do not support prompting for a secret or reading it from SecretStorage
  in the Copilot harness. Drafted DLC 41 as one read-only MCP tool and marked
  the global, non-user-bound key lifecycle for review.
- 2026-11-19: Final `git diff --check` passed. The repository Markdown lint
  still reports 35 diagnostics, all on existing content; it reports none in
  DLC 41 or the new workstream files. Production implementation remains
  gated on review of the shared-key lifecycle.
- 2026-11-19: The user rejected the Copilot-specific MCP approach and clarified
  that the goal is a generic REST API callable by a person or script from the
  command line with API-key authentication. Revising the brief and planning
  references to make REST the primary outcome; MCP is out of scope.
- 2026-11-19: Replaced the MCP brief with a generic read-only REST contract at
  `GET /api/admin/updates`, updated planning references, and verified the new
  draft. The Markdown linter reports only the same 35 existing diagnostics;
  none are in the revised brief or updated workstream files.
- 2026-11-19: The user requested concrete key setup/acquisition instructions.
  Verified that Vercel stores Secret environment variables (encrypted and
  write-only after saving) and applies changes only to new deployments.
  Supabase's project Secret key is elevated and bypasses RLS, so the draft now
  recommends generating a separate app key and storing it in Vercel.
- 2026-11-19: Added key generation, Vercel setup, caller/local environment, and
  rotation steps to DLC 41. Revalidation found no new Markdown diagnostics;
  the same 35 existing repository diagnostics remain.
- 2026-11-19: The user approved the shared environment-managed API key model
  and asked to include Vercel setup/acquisition instructions. Proceeding to
  implementation after the required Next.js and test-pattern checks.
- 2026-11-19: Added and ran focused route tests. The configured Vitest filter
  only discovers `.test.tsx`, so the test file uses that extension; before
  implementation the suite then failed because the route did not exist, as
  expected. Implemented the bearer-authenticated, read-only route with an
  explicit response allow-list and the shared ordering helper. All six focused
  tests pass; `npm run typecheck` and targeted Biome checks pass. No local
  Supabase reset or hosted database access was performed.
- 2026-11-19: Final `git diff --check` passed. `npm run lint:md` checked 166
  files and reported 35 diagnostics on existing content; none are in DLC 41,
  the roadmap, or this workstream.
- 2026-11-19: Added a user-facing API setup and usage guide, linked it from
  the README's hosted deployment instructions, and added it to the DLC 41
  references. Markdown lint reported the same 35 existing diagnostics across
  167 files; it reported none in the new guide or modified docs.
- 2026-11-19: Clarified Copilot key delivery: the Vercel Secret does not reach
  Copilot automatically. Documented that Copilot's terminal execution
  environment needs its own key copy and that direct MCP access would require
  a separate adapter because this endpoint is plain REST.
- 2026-11-19: Added a concrete local VS Code setup: enter the key with shell
  echo disabled before launching VS Code, then use Copilot sandbox credential
  masking to inject it only into HTTPS requests to the Recipe Box host.
- 2026-11-19: Production Vercel logs tied the API 503 to a `database_query`
  failure with SQLSTATE `42501`. The Admin Updates table migration revokes
  table privileges from `service_role`, while the API reads through that role.
  Added a migration granting only `SELECT` on `public.app_updates` to
  `service_role`; preflight showed it was the sole pending migration.
- 2026-11-19: After explicit confirmation, applied the grant migration to the
  linked production Supabase project. Remote migration history now matches
  local, and the production API returns HTTP 200 with 42 entries, the expected
  allow-listed fields, and no-store headers. The command output did not include
  entry text or the API key.
- Resumed on 2026-11-29 in session `e22127e3-c001-4d7e-a17d-7af1949f9898`
  to make the retrieval workflow reusable as a project skill.
- 2026-11-29: Added the `fetch-admin-updates` skill under `.github/skills/` and
  linked it from the API guide. Official VS Code documentation confirms this
  as a supported project skill location. Targeted Markdown lint and YAML
  metadata parsing pass. The PowerShell context validator cannot parse YAML in
  this environment because `ConvertFrom-Yaml` is unavailable; fresh-chat
  discovery and invocation remain unverified.

## Save Point

- Goal: provide a read-only Admin Updates API and reusable Copilot retrieval
  skill.
- Status: implemented; skill structure and documentation checks pass, but
  VS Code discovery and invocation are not yet verified.
- Repository/branch: `/home/joshlamont/Code/recipe-box`, `main`.
- Current step: the project skill is written; confirm it appears in the
  Customizations UI and can perform one read-only fetch in a fresh chat.
- Last verified result: targeted Markdown lint, PyYAML metadata parsing, and
  `git diff --check` pass. The `Test-ContextFile.ps1` check was attempted but
  its YAML parser is unavailable in this environment. No API request was run
  as part of skill authoring.
- Next action: verify skill discovery and invocation in a fresh VS Code Copilot
  chat; the available tool surface did not provide the Customizations editor.
- Checklist: [checklist.md](./checklist.md)
- Trace: [trace.md](./trace.md) — latest entry is the skill authoring and
  validation work from session `e22127e3-c001-4d7e-a17d-7af1949f9898`.
