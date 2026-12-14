<!-- Copyright 2026 Adobe. All rights reserved. -->

# Studio data

The files Studio reads as its starting data, kept outside `src/` so they can
be organized and edited like the design-data repository they will one day
write to.

| Folder                    | What it holds                                                                                                       | Edited by                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `studio/`                 | Studio's shipped defaults: foundations (color scales and other generator inputs), formulas, modes, taxonomy, rules. | People and Studio. One subject per file.     |
| `semantic-tokens-sheet/`  | Dated CSV copy of the Spectrum Semantic Tokens Google Sheet (taxonomy, semantic tokens, mappings). Evidence only.    | Only `pnpm sheet:refresh`.                   |
| `semantic-tokens-sheet.source.json` | Sheet link, tab ids, which role reads each tab, and when the copy was saved.                              | Tabs by hand; date by `pnpm sheet:refresh`.  |
| `opacity-answer-key.json` | Benchmark answers for the alignment analyst role: which Studio and design-data opacity tokens are the same. Draft until each entry is approved. | Nate approves entries.                       |

## semantic-tokens-sheet/

The [Spectrum Semantic Tokens sheet](https://docs.google.com/spreadsheets/d/1NaKF4mY5h3Gz-NplRr_MsoN7gm9QoVUkbtRWKaJpNdo/edit)
is the source of truth for the taxonomy and the new semantic tokens. It is a
working file, so this copy is evidence, not truth. Run `pnpm sheet:status` to
see its age. When it is older than 14 days, ask before running
`pnpm sheet:refresh`. A refresh writes nothing unless every tab downloads.
Where the copy and the Studio Registry disagree, report it; don't pick one.

## studio/

Each file is one part of the authored design system; `studio/studio.json`
lists them. Studio loads them through `src/data/studioData.ts`. After editing
a file, run `pnpm data:studio` to normalize it and refresh the generated
index (`src/data/studioData.generated.ts`). The `studio-data` check fails if
that step was skipped.

Foundation files hold the inputs that generate tokens (for example, color
scale parameters). Generated tokens are not stored here. Where they differ
from `packages/design-data`, they are written to the Studio platform manifest,
`platforms/studio/manifest.json` (see `platforms/studio/README.md`). Studio
reads `packages/design-data` directly; it keeps no copy of it.
