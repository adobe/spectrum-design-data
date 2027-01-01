---
name: beads-jira-sync
description: >-
  Syncs beads issues to the Jira DNA project with import-beads.js from the standalone
  beads-jira-import repo. Covers dry-run, state-file backup, live sync, initiative labels on
  epics, and bead/Jira key lookup. Use for the weekly beads to Jira sync, linking an epic to a
  DNA initiative, or finding the Jira key for a bead id.
metadata:
  internal: true
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Beads → Jira sync

`import-beads.js` lives in the local `beads-jira-import` checkout (no remote; extracted from `adobe-mcp-servers` `src/corp-jira/scripts/`). Fix bugs in the TypeScript source and rebuild `dist/` before a live sync. Below, `$BJI` is that checkout (e.g. `~/Projects/beads-jira-import`).

## Safety rules

* With no mode flag the script runs a LIVE sync. The parser is strict (`parseCli`): an unknown or malformed flag exits with code 2 before anything runs, and `-h`/`--help` prints usage without network access. If `$BJI` is an older checkout, check `parseCli` first.
* Read-only modes: `--lookup <ids>`, `--dry-run`, `--discover`.
* Always `--dry-run` first, and back up `$BJI/scripts/beads-jira-map.json` before a live sync.
* Load the importer's own token over the shell: `set -a; . $BJI/.env; set +a`. `dotenv` does not override existing variables, so a stale `JIRA_PERSONAL_ACCESS_TOKEN` in the shell wins and every Jira read fails with "Client must be authenticated". Compare `JIRA_PAT_EXPIRATION_DATE` if unsure.
* Known issue: `--dry-run` can fail with ENOBUFS when the beads export exceeds 1 MiB (bead `cr71`).
* Known issue: nested epics with both a parent and an initiative label overwrite the same Parent Link field (bead `vd61`).

## Weekly sync

1. `bd dolt pull` so the export is current.
2. Back up state: `cp -f $BJI/scripts/beads-jira-map.json $BJI/scripts/beads-jira-map.json.bak`.
3. Dry run: `node $BJI/dist/scripts/import-beads.js --dry-run`. Review the preview with the user.
4. After approval, run live: `node $BJI/dist/scripts/import-beads.js`.
5. Report created/updated issues and any diagnostics.

A normal run skips beads whose links and Jira status are unchanged since the last confirmed sync (the map stores `lastSyncedLinksHash` and the status markers), so an unchanged sync takes seconds and a handful of requests. Without that, every run re-read about 3,700 issues and took over 5 minutes dry, about 20 live.

## Flags

* `--only <bead-id>` (repeatable): sync only those beads, with the full id, for example `spectrum-design-data-5m92.44`. An id not in the export exits with code 2. Use it to create or update one issue without a full run.
* `--full`: ignore the skip checks and re-read every issue from Jira. Run it once after upgrading the importer (existing entries have no fingerprints yet, and older status markers predate confirmed-write gating), and now and then to catch links or statuses changed by hand in Jira. A normal run does not notice those.
* `--limit <N>`: only the first N beads in export order. Not a way to pick one bead.

## Known limits

* Jira rejects a summary of 255 characters or more, so a bead with a long title fails to create (`FAILED to create ...: Summary must be less than 255 characters`) on every run. Shorten it with `bd update <id> --title "..."` (put the detail in the description), then `--only <id>`.
* The skip logic is only as fresh as the map: restoring an old `beads-jira-map.json` means one `--full` run.

## Sprints

The sync assigns sprints itself (`operations/sprints.ts`): closed beads go to the sprint containing their close date, `in_progress` beads go to the active sprint, open beads stay in the backlog. Jira rejects adds to closed sprints, so beads closed in an already-closed sprint are skipped. The board is the project's first scrum board, or `BEADS_JIRA_BOARD_ID`.

* Sprints run two weeks on the `Data System Scrum Board` and are opened and closed by hand in Jira. Before a weekly sync, check that the active sprint covers today's date. If it is stale, close it and any sprints that have passed (oldest first), then start the current one, or the sync will file work into the wrong sprint.
* Completing a sprint sets its completion date to the day it was closed, so close stale sprints promptly.

## Initiative linking

New beads get `bd create --parent <epic>`. Work with no labeled ancestor epic never reaches an initiative or a status update. The sync prints the count of beads closed in the last 30 days with no initiative; reparent them with `bd update <id> --parent <epic>`. Environment and personal-tooling tasks (MCP config, local TUI setup) are exempt.

Only **Epics** link to Initiatives, through the `initiative:DNA-XXXX` label. One initiative per epic; omit the label if none fits.

* New epic: `bd create -t epic -l initiative:DNA-XXXX ...`
* Existing epic: `bd label add <epic-id> initiative:DNA-XXXX`

Initiatives:

| Key      | Theme                                  |
| -------- | -------------------------------------- |
| DNA-1522 | Adaptive support per platform          |
| DNA-1520 | Multi-platform governance              |
| DNA-1516 | Metrics                                |
| DNA-1740 | Per-platform usage baselines           |
| DNA-1741 | Connect Web/iOS/Android to design data |
| DNA-1747 | AI-authored Spectrum 2 code            |
| DNA-1748 | Documentation                          |
| DNA-1796 | Design data authoring                  |

## Lookup

`node $BJI/dist/scripts/import-beads.js --lookup <bead-id or DNA-key>`

Ad hoc Jira work (not bulk sync) uses the `corp-jira` MCP server tools.
