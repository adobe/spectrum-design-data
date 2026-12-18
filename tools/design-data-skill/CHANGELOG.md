# @adobe/design-data-skill

## 2.3.16

### Patch Changes

- [#2640](https://github.com/adobe/spectrum-design-data/pull/2640) [`a12dac4`](https://github.com/adobe/spectrum-design-data/commit/a12dac4145de51582f4b04bc54d9d8317ff50d6f) Thanks [@GarthDB](https://github.com/GarthDB)! - Document which surface to use: the native `design-data` CLI for local work, authoring and writes,
  `@adobe/design-data-wasm` for web experiences and in-process reads.

  Each README, `llms.txt` and the design-data skill now carries a generated "Which surface to use"
  table of capabilities (validate, diff, apply, promote/demote/move, resolve-values, render, doctor)
  with the first release that has each. `@adobe/design-data` also ships the machine-readable
  `capabilities.json`.

- [#2650](https://github.com/adobe/spectrum-design-data/pull/2650) [`5cd37a5`](https://github.com/adobe/spectrum-design-data/commit/5cd37a5d860b3ba26b12a4e7f206f93e481e7873) Thanks [@larz0](https://github.com/larz0)! - Use current Spectrum links and keep component-name slugs stable.
  - **packages/design-data/components/**: replace retired links and omit links without public docs.
  - **packages/component-schemas/**: derive slugs from component names, not documentation URLs.
  - **tools/design-data-skill/skills/design-data/references/**: refresh the offline component
    snapshot.

- Updated dependencies [[`a12dac4`](https://github.com/adobe/spectrum-design-data/commit/a12dac4145de51582f4b04bc54d9d8317ff50d6f)]:
  - @adobe/design-data-mcp@1.20.16

## 2.3.15

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.15

## 2.3.14

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.14

## 2.3.13

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.13

## 2.3.12

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.12

## 2.3.11

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.11

## 2.3.10

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.10

## 2.3.9

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.9

## 2.3.8

### Patch Changes

- [#2546](https://github.com/adobe/spectrum-design-data/pull/2546) [`b69def2`](https://github.com/adobe/spectrum-design-data/commit/b69def2ef90020be194f2a85fd616224a59b68a0) Thanks [@GarthDB](https://github.com/GarthDB)! - `design-data-component-tokens` now carries a relationship's `scope.attribute` into each
  binding and keeps rows that differ only by attribute apart in the states view. Before,
  a component's background and border rows merged, so one inherited the other's disabled
  color. Rows and bindings gain an `attribute` field where the record has one. The skill's
  `bindings` command keeps `attribute` on rows, no longer reads it as a state, and its
  bundled snapshot is regenerated.
- Updated dependencies [[`b69def2`](https://github.com/adobe/spectrum-design-data/commit/b69def2ef90020be194f2a85fd616224a59b68a0)]:
  - @adobe/design-data-mcp@1.20.8

## 2.3.7

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.7

## 2.3.6

### Patch Changes

- Updated dependencies [[`5db242f`](https://github.com/adobe/spectrum-design-data/commit/5db242fa9bdb39c4a18aa2a92997af7dbc615d5d)]:
  - @adobe/design-data-mcp@1.20.6

## 2.3.5

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.5

## 2.3.4

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.4

## 2.3.3

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.3

## 2.3.2

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.2

## 2.3.1

### Patch Changes

- [#2391](https://github.com/adobe/spectrum-design-data/pull/2391) [`9565019`](https://github.com/adobe/spectrum-design-data/commit/9565019b40627cebab0b228b2c2aef2c507f9744) Thanks [@GarthDB](https://github.com/GarthDB)! - Point the needs-MCP rows of the design-data skill at the pinned one-shot
  `npx -y @adobe/design-data-mcp@<pin> call`, and make the pin sync fail if those rows lose the pin.
- Updated dependencies []:
  - @adobe/design-data-mcp@1.20.1

## 2.3.0

### Minor Changes

- [#2369](https://github.com/adobe/spectrum-design-data/pull/2369) [`86625cb`](https://github.com/adobe/spectrum-design-data/commit/86625cbb6160a70ce76a14b858db3dd51700629a) Thanks [@GarthDB](https://github.com/GarthDB)! - Ship an embedded Spectrum snapshot in the design-data skill so `npx skills add` installs data.
  - **references/**: generated primer, tokens TSV, components, bindings and guideline index.
  - **scripts/build-snapshot.mjs**: builds it through the MCP tool handlers, deterministically.
  - **moon.yml**: `snapshot` runs before `version`, so the Version Packages PR regenerates it.

- [#2371](https://github.com/adobe/spectrum-design-data/pull/2371) [`f5f7804`](https://github.com/adobe/spectrum-design-data/commit/f5f78042cebc5253893cf3aad09eae4054ecc890) Thanks [@GarthDB](https://github.com/GarthDB)! - The `design-data` skill answers offline from its bundled Spectrum snapshot, no MCP setup needed.
  - **skills/design-data/scripts/lookup.mjs**: new script (Node builtins only, no network, Node
    20.12 or newer): `primer`, `token`, `component`, `component search`, `bindings`, `guideline`.
    It mirrors the `design-data-*` MCP tools as far as the snapshot allows.
  - **skills/design-data/SKILL.md**: Setup points at the bundled data and `lookup.mjs`; new Offline
    lookup section; a table of what still needs the MCP server (render, suggest, refinements,
    token usage, full bindings, guideline pages).
  - **README.md**: the offline route after `npx skills add adobe/spectrum-design-data`, and the
    Node requirements (`skills` CLI 22.20 or newer, `lookup.mjs` 20.12 or newer).
  - **test/lookup.test.js**: shape tests for every command and parity tests against the MCP
    handlers.

### Patch Changes

- Updated dependencies [[`172cc0f`](https://github.com/adobe/spectrum-design-data/commit/172cc0f35fb9c6d7d94e5375146653db3832fbb6)]:
  - @adobe/design-data-mcp@1.20.0

## 2.2.44

### Patch Changes

- Updated dependencies [[`db05891`](https://github.com/adobe/spectrum-design-data/commit/db058915fc2413e18644f6d70083dadecf6bbf1c)]:
  - @adobe/design-data-mcp@1.19.7

## 2.2.43

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.6

## 2.2.42

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.5

## 2.2.41

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.4

## 2.2.40

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.3

## 2.2.39

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.2

## 2.2.38

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.19.1

## 2.2.37

### Patch Changes

- [#2197](https://github.com/adobe/spectrum-design-data/pull/2197) [`7161bb0`](https://github.com/adobe/spectrum-design-data/commit/7161bb00cb098860da8b68a7859f4a2d5ae1c6f2) Thanks [@GarthDB](https://github.com/GarthDB)! - Every place that shows or matches a token name now uses the legacy name the engine
  derives (`extract_legacy_key`), pinned or not (proposal 023, slice 1).
  - Wasm `TokenResult` gains `legacyName`.
  - Recipe renders, scene `token` labels, the site and spec sheets show legacy names for
    unpinned tokens (about 1,808 live token rows, 930 distinct names; pixels do not).
  - A recipe selector's `legacyKey` matches the derived legacy name, and `rank_key` no
    longer counts the `legacyKey` pin as a name field, so site `candidates[].rank`
    changes for pinned tokens and pinned and unpinned tokens can now tie.
  - MCP `design-data-query`, `token-usage` and friends return the legacy name, resolve
    mode-dependent aliases through it, and still accept the old `field=value` text.
  - Removes 164 token `legacyKey` pins that now equal the derived name. Legacy output
    (`@adobe/spectrum-tokens`) is byte-identical.

- Updated dependencies [[`7161bb0`](https://github.com/adobe/spectrum-design-data/commit/7161bb00cb098860da8b68a7859f4a2d5ae1c6f2)]:
  - @adobe/design-data-mcp@1.19.0

## 2.2.36

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.18.2

## 2.2.35

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.18.1

## 2.2.34

### Patch Changes

- [#2138](https://github.com/adobe/spectrum-design-data/pull/2138) [`beecbcb`](https://github.com/adobe/spectrum-design-data/commit/beecbcbf15b219dbbcc8dd0dd76f62c8ae25707c) Thanks [@GarthDB](https://github.com/GarthDB)! - `design-data-component-tokens` gets `view: "states"`: one row per context and part
  with the token and value for default, hover, down, keyboard-focus and disabled,
  for the requested `options`, `colorScheme` and `scale`. Sizes are collapsed to
  `options.size` (recognized from the `-75`/`-100`/... property or `-small`/`-medium`
  token suffix), and `disabled` comes from the bindings pinned to `isDisabled`. For
  a button this is about 4-5K characters instead of 24-44K.
  - A component with no state-pinned relationships (switch) gets a `stateHint`
    pointing at `design-data-query` with `component=` and `state=`.
  - The default view adds a `viewHint` when a call returns more than 40 bindings.
  - `design-data-component` and `design-data-component-tokens` descriptions now say
    what a missing binding means and that `constraints` and guideline text are what
    the system states, not a list of what is not allowed.

- [#2134](https://github.com/adobe/spectrum-design-data/pull/2134) [`63c5350`](https://github.com/adobe/spectrum-design-data/commit/63c535056a497d21a4f340d0a6e372715f26c4c1) Thanks [@GarthDB](https://github.com/GarthDB)! - Name `design-data-contrast` in the skill's `allowed-tools` and tool list, so the plugin
  can call the new MCP tool.

- [#2135](https://github.com/adobe/spectrum-design-data/pull/2135) [`0d6193b`](https://github.com/adobe/spectrum-design-data/commit/0d6193bc248a68aee62eb5f88cae24915e0d5944) Thanks [@GarthDB](https://github.com/GarthDB)! - Name `design-data-token-usage` in the skill's `allowed-tools` and tool list, so the plugin
  can call the new MCP tool.
- Updated dependencies [[`07f5375`](https://github.com/adobe/spectrum-design-data/commit/07f53752810a26eba3c38cda1b10ecca95e499f5), [`beecbcb`](https://github.com/adobe/spectrum-design-data/commit/beecbcbf15b219dbbcc8dd0dd76f62c8ae25707c), [`63c5350`](https://github.com/adobe/spectrum-design-data/commit/63c535056a497d21a4f340d0a6e372715f26c4c1), [`0d6193b`](https://github.com/adobe/spectrum-design-data/commit/0d6193bc248a68aee62eb5f88cae24915e0d5944)]:
  - @adobe/design-data-mcp@1.18.0

## 2.2.33

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.6

## 2.2.32

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.5

## 2.2.31

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.4

## 2.2.30

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.3

## 2.2.29

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.2

## 2.2.28

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.17.1

## 2.2.27

### Patch Changes

- Updated dependencies [[`5d6bd00`](https://github.com/adobe/spectrum-design-data/commit/5d6bd008a946579c54356ac519cfb220dd07b3de)]:
  - @adobe/design-data-mcp@1.17.0

## 2.2.26

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.6

## 2.2.25

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.5

## 2.2.24

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.4

## 2.2.23

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.3

## 2.2.22

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.2

## 2.2.21

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.16.1

## 2.2.20

### Patch Changes

- Updated dependencies [[`3f4978c`](https://github.com/adobe/spectrum-design-data/commit/3f4978c0bb6300e7b81cbbed898fad973b4c71e6)]:
  - @adobe/design-data-mcp@1.16.0

## 2.2.19

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.15.4

## 2.2.18

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.15.3

## 2.2.17

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.15.2

## 2.2.16

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.15.1

## 2.2.15

### Patch Changes

- [#1946](https://github.com/adobe/spectrum-design-data/pull/1946) [`90fa890`](https://github.com/adobe/spectrum-design-data/commit/90fa8906b5f45d81d4a36c8099575f6257a544a7) Thanks [@GarthDB](https://github.com/GarthDB)! - Tokens now report semantic specificity, so people and agents can pick among tokens.
  - **Specificity:** derived from the name, never stored: tier rank, then the count of purpose fields.
    It orders tokens; it does not say one fits a use.
  - **Neighbors:** same-property tokens that add or drop purpose fields, each `drop-in` (same value
    in every mode) or `consider`. CLI `design-data refinements`, WASM `Dataset.refinements`, MCP
    `design-data-refinements` and agent MCP `token_refinements`.
  - **Results:** WASM `TokenResult` has `purposeFields` and `purposeCount`; MCP query shows
    `purposeFields`; CLI `query` and `resolve` print `Purpose`; MCP query takes `sort: "specificity"`.
  - **Query:** `object`, `anatomy` and `colorRole` are filter keys.
  - **Component tokens:** MCP `design-data-component-tokens` (WASM `componentRelationships`) returns
    what a component uses for each part and state, with values, in one call.
  - **Primer and docs:** `semanticSpecificity` in the primer; taxonomy, query and agent-surface
    chapters and the skill (with a custom-component recipe).

- [#1932](https://github.com/adobe/spectrum-design-data/pull/1932) [`d3e7593`](https://github.com/adobe/spectrum-design-data/commit/d3e7593bc4d72a4440cc070de38378bf23b49bbd) Thanks [@NateBaldwinDesign](https://github.com/NateBaldwinDesign)! - The token tier is now visible to people and tools.
  - **Query:** `tier=<primitive|semantic|component>` is a filter key; spec `query.md` lists it.
  - **Results:** WASM `TokenResult` has `tier` and `tierSource`; the MCP query tool shows `tier`; CLI
    `query` and `resolve` print it.
  - **Primer:** fields list `allowedTokenTiers` and `impliesTokenTier`; `tokenTiers` explains the
    derivation. The MCP primer returns `tokenTiers` and `fieldTiers`.
  - **Docs:** token-format, taxonomy, authoring-workflow and agent-surface chapters and the
    design-data skill describe tiers.

- Updated dependencies [[`90fa890`](https://github.com/adobe/spectrum-design-data/commit/90fa8906b5f45d81d4a36c8099575f6257a544a7), [`d3e7593`](https://github.com/adobe/spectrum-design-data/commit/d3e7593bc4d72a4440cc070de38378bf23b49bbd)]:
  - @adobe/design-data-mcp@1.15.0

## 2.2.14

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.14.5

## 2.2.13

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.14.4

## 2.2.12

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.14.3

## 2.2.11

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.14.2

## 2.2.10

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.14.1

## 2.2.9

### Patch Changes

- [#1891](https://github.com/adobe/spectrum-design-data/pull/1891) [`7f9c0ed`](https://github.com/adobe/spectrum-design-data/commit/7f9c0ed0b64d8105e72c6d2638b878af80d982ef) Thanks [@GarthDB](https://github.com/GarthDB)! - `design-data-query` and `design-data-suggest` now return compact, bounded output with final
  values. An agent run against these tools spent most of its tokens on tool output: `query
component=button` returned about 108,000 characters (146 full token objects, each named by a CI
  file path) and `property=*color*` about 1.3 million.

  `design-data-query` returns `{ total, shown, tokens }`, at most 25 tokens by default (`limit`,
  max 200), active before deprecated, with a hint to narrow the filter when more match. Each token
  has `name`, `value`, `layer`, `uuid` and its modes. `value` is the end of the alias chain, so
  `container-padding-small` shows `12px` and nothing needs a follow-up `uuid=` query. When the
  value differs by a mode the name does not pin (`accent-content-color-default` is a different
  colour in dark), the token has `values` by mode instead of `value`. `detail:
"full"` returns the old complete token objects. `design-data-suggest` returns the same compact
  shape plus `confidence`, with no `file` path.

  Breaking for callers that read the old array: `query` now returns an object, and `suggest`
  returns `name` instead of `tokenName`. The two sizes above become about 4,000 characters.

- [#1887](https://github.com/adobe/spectrum-design-data/pull/1887) [`92e77eb`](https://github.com/adobe/spectrum-design-data/commit/92e77eb81d9388f4f8cadafcde8d45a5bc1ee747) Thanks [@GarthDB](https://github.com/GarthDB)! - The plugin README and AI docs now say to install the plugin once, from one marketplace, and how
  to update it. A second copy (the Design AI Marketplace and this repository's marketplace both
  publish one) or a repo `mcp.json` entry registers a second `design-data` server and skill, and
  the client may expose none of them. They also list the Copilot app, Copilot CLI and Claude Code
  update steps; plugins do not update themselves.
- Updated dependencies [[`7e03e89`](https://github.com/adobe/spectrum-design-data/commit/7e03e8989899c867205be26e7beb74796d2a50fd), [`7f9c0ed`](https://github.com/adobe/spectrum-design-data/commit/7f9c0ed0b64d8105e72c6d2638b878af80d982ef)]:
  - @adobe/design-data-mcp@1.14.0

## 2.2.8

### Patch Changes

- Updated dependencies [[`1b01d40`](https://github.com/adobe/spectrum-design-data/commit/1b01d40baf3edafef26ca9e3a2d96c288e86cf31), [`374bbd8`](https://github.com/adobe/spectrum-design-data/commit/374bbd844ae6c08d2869730f6cd96d0f16741aeb)]:
  - @adobe/design-data-mcp@1.13.6

## 2.2.7

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.13.5

## 2.2.6

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.13.4

## 2.2.5

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.13.3

## 2.2.4

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.13.2

## 2.2.3

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.13.1

## 2.2.2

### Patch Changes

- Updated dependencies [[`0e290c0`](https://github.com/adobe/spectrum-design-data/commit/0e290c08a5542f0bf107d76c1e4a4e1d34284ba1)]:
  - @adobe/design-data-mcp@1.13.0

## 2.2.1

### Patch Changes

- [#1787](https://github.com/adobe/spectrum-design-data/pull/1787) [`46f7b73`](https://github.com/adobe/spectrum-design-data/commit/46f7b738f868b164aa5781c627687a08620ad07b) Thanks [@GarthDB](https://github.com/GarthDB)! - Document installing the plugin in the GitHub Copilot app, and that a new session is needed.
  - **`README.md`**: adds the Copilot app steps (Customize, marketplace, Install) and says to
    start a new session after installing, because an already-open session does not load the
    plugin's tools. Also says "all of them" instead of "all eight" for the read-only tools.

- Updated dependencies [[`544047f`](https://github.com/adobe/spectrum-design-data/commit/544047fe07b51c40928d23785f97147377fa948e)]:
  - @adobe/design-data-mcp@1.12.1

## 2.2.0

### Minor Changes

- [#1780](https://github.com/adobe/spectrum-design-data/pull/1780) [`bc6caa2`](https://github.com/adobe/spectrum-design-data/commit/bc6caa297e546eb5b26b0613d0d5e50a9f52b83e) Thanks [@GarthDB](https://github.com/GarthDB)! - Tell agents how PNG text gets its font.
  - **`skills/design-data/SKILL.md`**: documents `format: "png"`, `design-data-font-status` and
    a Fonts section: relay `font.fallback` and `font.help`, point Adobe employees to the Brand
    Center `.ttf`, ask for a path when the user says it is installed, and never say to download
    what was found.
  - **Plugin and marketplace descriptions**: mention SVG and PNG renders.

### Patch Changes

- Updated dependencies [[`bc6caa2`](https://github.com/adobe/spectrum-design-data/commit/bc6caa297e546eb5b26b0613d0d5e50a9f52b83e)]:
  - @adobe/design-data-mcp@1.12.0

## 2.1.0

### Minor Changes

- [#1775](https://github.com/adobe/spectrum-design-data/pull/1775) [`36b9c3d`](https://github.com/adobe/spectrum-design-data/commit/36b9c3d00a761a27cd9b50ad60da11b31a3de895) Thanks [@GarthDB](https://github.com/GarthDB)! - Document the new `design-data-visual-recipe` and `design-data-render` MCP tools in the skill.

### Patch Changes

- Updated dependencies [[`36b9c3d`](https://github.com/adobe/spectrum-design-data/commit/36b9c3d00a761a27cd9b50ad60da11b31a3de895)]:
  - @adobe/design-data-mcp@1.11.0

## 2.0.3

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.10.4

## 2.0.2

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.10.3

## 2.0.1

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.10.2

## 2.0.0

### Major Changes

- [#1725](https://github.com/adobe/spectrum-design-data/pull/1725) [`34b4ad7`](https://github.com/adobe/spectrum-design-data/commit/34b4ad7670e311437fdcd7e4eb7c51a0bcbcd5bf) Thanks [@GarthDB](https://github.com/GarthDB)! - Rename the plugin to `spectrum-design-data` (install with
  `spectrum-design-data@spectrum-design-data`; the old `design-data@…` id no longer exists)
  and make it self-contained for distribution, including the
  Adobe Design AI Marketplace.
  - Bundle `.mcp.json`, which runs `@adobe/design-data-mcp` pinned to an exact
    version, so installing the plugin gives working tools with no manual MCP setup.
    `moon run :version` syncs the pin and the `plugin.json` version.
  - Fix `SKILL.md` tool names (plugin tools are
    `mcp__plugin_spectrum-design-data_design-data__*`), add the component-search and
    guideline tools, and drop the CLI and custom-dataset claims it never supported.
  - Replace relative links to sibling packages with absolute URLs.
  - Align the README, marketplace description, and AI docs page on Node.js
    > =20.12.0, the first-run download, snapshot freshness, and the context cost of
    > a bundled MCP server.
  - Depend on `@adobe/design-data-mcp` (`workspace:*`) so every MCP release also
    bumps and republishes the skill with the new pin.
  - Add packaging tests for the pin, manifest, tool names, and packed contents.

### Patch Changes

- Updated dependencies []:
  - @adobe/design-data-mcp@1.10.1

## 1.3.2

### Patch Changes

- [#1533](https://github.com/adobe/spectrum-design-data/pull/1533) [`6375e4b`](https://github.com/adobe/spectrum-design-data/commit/6375e4b83333f51f012d8f95df35a20d8a792340) Thanks [@GarthDB](https://github.com/GarthDB)! - Ship a generated `llms.txt` with each consumer-facing package (closes #1533).
  - **package.json (10 packages)**: add `llms.txt` to the npm `files` list.
  - **llms.txt**: generated from each README and `.ai/inventory.json` by `pnpm ai:sync`.

## 1.3.1

### Patch Changes

- [#1176](https://github.com/adobe/spectrum-design-data/pull/1176) [`559710e`](https://github.com/adobe/spectrum-design-data/commit/559710ebc3cb9867a2e608d55067bb8326e3b471) Thanks [@GarthDB](https://github.com/GarthDB)! - Automate SKILL.md metadata.version sync on release so CI passes without manual edits.
  - **scripts/sync-skill-version.mjs**: new shared script that rewrites `metadata.version`
    (and `metadata.designDataVersion` where present) in a SKILL.md frontmatter from the
    package's `package.json` version after `changeset version` runs.
  - **tools/design-data-skill/moon.yml**, **tools/design-data-agent-mcp/moon.yml**,
    **tools/s2-docs-mcp/moon.yml**: add a `version` moon task that calls the script so
    `moon run :version` (invoked by the `pnpm run version` release script) keeps SKILL.md
    in sync automatically.
  - **.github/ci-targets.json**: add the three new `version` tasks to `excludedFromCI`.

## 1.3.0

### Minor Changes

- [#1175](https://github.com/adobe/spectrum-design-data/pull/1175) [`a3b66f6`](https://github.com/adobe/spectrum-design-data/commit/a3b66f6c6fea32218b837d8fa87c0712ed4862d5) Thanks [@GarthDB](https://github.com/GarthDB)! - Add version metadata to agent skills; surface dataset provenance in MCP primer output.
  - **design-data/SKILL.md**: add `metadata.version` and `metadata.designDataVersion`
    to frontmatter (agentskills.io spec `metadata` block).
  - **design-data-agent/SKILL.md**: add `metadata.version` to frontmatter.
  - **s2-docs/SKILL.md**: add `metadata.version` to frontmatter.
  - **design-data-mcp primer**: return `provenance` object (includes `designDataVersion`).
  - **design-data-agent-mcp primer**: return `provenance` for dataset version metrics.
  - **skill-version.test.js** (all three packages): AVA tests assert SKILL.md
    `metadata.version` stays in sync with `package.json` on every version bump.

## 1.2.0

### Minor Changes

- [#1135](https://github.com/adobe/spectrum-design-data/pull/1135) [`43cc2c5`](https://github.com/adobe/spectrum-design-data/commit/43cc2c584e17dc6fceeb1de8cc11033fd393245e) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix review findings from Phase C MCP wasm migration.
  - **design-data-mcp**: replace hardcoded `indexed` field list with `getIndexedFields()`
    wasm call (was missing `$schema`); cache `Dataset.embedded()`; extract
    `scoreTokensByKeyword` helper; update suggest description to disclose keyword scoring.
  - **design-data-agent-mcp validate**: restore Layer-1 JSON-Schema validation via
    `@adobe/design-data-js/validate`; expose `schema_path` input; document exceptions limit.
  - **design-data-agent-mcp diff**: fix filter to use camelCase `oldName`/`newName`;
    extract `filterDiffByName` helper.
  - **design-data-agent-mcp authoring**: restore `schema_path` on `authoring_session_commit`
    and wire it to Layer-1 validation in `commitSession`.
  - **design-data-skill SKILL.md**: fix `allowed-tools` to correct tool names; rewrite
    body to use MCP tool descriptions instead of CLI `npx` commands.
  - **design-data-agent-mcp SKILL.md**: fix `allowed-tools` prefix to
    `mcp__design-data-agent__`; rewrite body to use MCP tool descriptions.
  - **sdk/core query.rs**: expose `indexed_fields()` public accessor.
  - **sdk/wasm registry.rs**: add `getIndexedFields()` wasm export.

## 1.1.0

### Minor Changes

- [#1076](https://github.com/adobe/spectrum-design-data/pull/1076) [`0ec2f98`](https://github.com/adobe/spectrum-design-data/commit/0ec2f98eb54ceb01d126a7f23006f80c9ce13b95) Thanks [@GarthDB](https://github.com/GarthDB)! - Publish design-data agent surface for Claude Code and Cursor distribution.
  - **tools/design-data-agent-mcp**: publish to npm with bundled `skills/` and
    `.claude-plugin/`; register as `design-data-agent` marketplace plugin.
  - **tools/design-data-skill**: add `@adobe/design-data-skill` npm package for
    versioned Spectrum skill installs.
