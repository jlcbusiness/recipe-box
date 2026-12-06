# Purpose: Implement text-only recipe JSON import into an active publication

- [x] Confirm the requested destination behavior and identify existing import/export boundaries.
- [x] Define the text-only JSON contract, including minimal recipes and optional references.
- [x] Draft the slice brief and add it to the roadmap as a candidate.
- [x] Choose standard and live-catalog strict schemas instead of preview typo warnings or CLI authentication.
- [x] Group JSON import, template, and schema downloads in an `Import JSON` submenu; keep ZIP import separate.
- [x] Update the candidate brief and decision log to match the confirmed choices.
- [x] Specify a commented JSONC template, account picklist comments, and reserved filler rejection.
- [x] Add minute-precision timestamps to template and schema download filenames.
- [x] Update the candidate brief and decision log for the JSONC and filename decisions.
- [x] Complete focused documentation validation and save the checkpoint.
- [x] Revalidate the user-requested `YYYY-MM-DD-HH.mm` filename format.
- [x] Add a shared local JSONC/schema linter with Bash and PowerShell launchers to the slice.
- [x] Update the candidate brief and decision log for the cross-platform linter.
- [x] Validate the script-scope documentation and save the checkpoint.
- [x] Receive user review and approval of the brief.
- [x] Verify authored recipe fields and existing import/auth/database contracts.
- [x] Implement versioned JSON/JSONC parsing, schemas, template, and downloads.
- [x] Implement the shared Node lint CLI and Bash/PowerShell launchers.
- [x] Integrate JSON import preview and atomic commit into the active publication.
- [x] Add the accessible JSON submenu and download actions.
- [x] Add focused unit, API/browser, and cross-platform CLI tests.
- [x] Run focused validation and update the checkpoint, including known
  repository-wide lint limitations.
- [x] Fix the database import failure caused by the missing tag sort-order column and verify tagged imports.
- [x] Create and strictly validate the `chicken.jsonc` recipe list with the current state and enthusiasm labels.
- [x] Add the supplied ingredient lists to the specified chicken recipes and validate the updated import file.
- [x] Treat ingredients with the same name but different details as distinct within a section across editor and
  bundle-import validation.
- [x] Update the database uniqueness constraint and add unit and pgTAP regression tests for distinct ingredient details.
- [x] Update the save RPC duplicate check to include normalized ingredient detail.
- [x] Run the focused pgTAP regression test against the updated local database.
- [x] Add safe SQLSTATE logging for unclassified recipe-save RPC failures.
- [x] Create and lint `uploads/meat.jsonc` with the nine requested recipes,
  ingredient sections, tags, and `will_not_try` reasons.
