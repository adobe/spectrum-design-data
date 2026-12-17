# [**@adobe/design-data-wasm**](https://github.com/adobe/design-data-wasm)

WebAssembly bindings for [`design-data-core`](../core/) — query, validate,
resolve, and diff Spectrum design tokens from JavaScript or TypeScript, with
zero native dependencies.

Generated TypeScript types are derived directly from the Rust types via
[tsify-next](https://github.com/nickel-lang/tsify-next) — no hand-maintained
parallel type surface.

## Installation

```sh
pnpm add @adobe/design-data-wasm
```

## Building from a checkout

Run `pnpm install` from the repository root, then `moon run sdk-wasm:build`.
The workspace provides a pinned `wasm-pack`; no global installation is needed.
pnpm allows this tool's installation script to download its native executable.
The pinned Rust toolchain is still required.

## Release verification

Run `moon run sdk-wasm:verify-package` to build both targets and check the
packed package before publishing. The check installs the tarball in a temporary
consumer outside the workspace and runs embedded-data queries through the Node
and web entrypoints. It also checks that the bindings, types, and wasm binaries
are present and valid. It does not publish packages.

Snapshot and stable release workflows run the same check after downloading
their wasm build artifacts.

## Usage

### Node.js (synchronous — no `init()` required)

The `node` export condition resolves to a synchronous CommonJS build; named
imports work in ESM via cjs-module-lexer.

```js
import { Dataset, getValues, findValue } from "@adobe/design-data-wasm";

// Use the canonical embedded Spectrum dataset (zero config):
const ds = Dataset.embedded();

// Or build a dataset from your own token objects:
const tokens = JSON.parse(fs.readFileSync("my-tokens.json", "utf-8"));
const customDs = Dataset.fromTokens(tokens);

// Query
const colorTokens = ds.query("property=color,colorScheme=dark");
console.log(colorTokens[0].name, colorTokens[0].raw.value);

// Validate (relational rules — structural/JSON-Schema checks require the CLI)
const { valid, errors } = ds.validate();

// Resolve a property in a given context
const result = ds.resolve("background", {
  colorScheme: "dark",
  scale: "medium",
});
if (result)
  console.log(result.token.raw.value, "specificity:", result.specificity);

// Diff two datasets
const oldDs = Dataset.fromTokens(oldTokens);
const newDs = Dataset.fromTokens(newTokens);
const diff = oldDs.diff(newDs);
console.log(`${diff.added.length} added, ${diff.deleted.length} deleted`);
```

### Browser / bundler (requires `await init()`)

The `browser` export condition resolves to a browser ESM build. Call `init()`
with the URL of the `.wasm` file before using any API.

> **Note for Deno, Bun, and non-standard bundlers:** the package's `default` export
> condition also resolves to the web (browser ESM) build, so runtimes or bundlers that
> don't honor the `node` or `browser` condition will get this build and **must** call
> `await init()` before using any API.

```js
import init, { Dataset } from "@adobe/design-data-wasm";
// or explicit browser path:
import init, {
  Dataset,
} from "@adobe/design-data-wasm/web";

await init(); // pass wasm URL if needed: await init(new URL('./wasm/design_data_wasm_bg.wasm', import.meta.url))

const ds = Dataset.fromTokens(tokens);
const results = ds.query("property=color");
```

For bundlers that emit assets, import
`@adobe/design-data-wasm/module.wasm?url` and pass that URL to `init()`.
Keep initialization and large queries in a worker when they would otherwise
block the browser's main thread.

## API

### Live component rendering from caller data

`Dataset.fromSource()` loads tokens and the catalogs needed to render editable
component data. It uses the same Rust resolver and solver as the embedded
dataset, without adding embedded records to the supplied source.

```js
import { Dataset } from '@adobe/design-data-wasm';

const dataset = Dataset.fromSource({
  tokens,
  modeSets,
  components,
  relationships,
  visuals,
  icons,
  behaviors,
  behaviorPatterns,
});
try {
  const scene = JSON.parse(dataset.renderScene(recipe, request));
  const svg = dataset.renderSvg(recipe, request);
  console.log(scene.measurements, scene.diagnostics);
} finally {
  dataset.free();
}
```

`tokens` is required. Other fields are optional arrays of canonical JSON
objects; omitted catalogs are empty. Relationships are flattened records,
not arrays of files. Mode sets contain `name`, `modes`, and `default`.
Supply behavior contracts and their extended patterns when recipes use facets,
and icon sets when recipes use icons.

#### Caller-owned fields and registries

By default the dataset carries the embedded Spectrum field catalog and registry vocabulary.
Two optional keys replace them:

```js
const dataset = Dataset.fromSource({
  tokens,
  modeSets,
  components,
  // Field declarations: the shape of packages/design-data/fields/*.json.
  fields: [componentField, propertyField, renderingBehaviorField],
  // Registry documents keyed by registry file name (no .json): the shape of
  // packages/design-data/registry/*.json.
  registries: { states: { values: [{ id: 'default' }, { id: 'pressed' }] } },
});
```

* `fields` omitted: the embedded field catalog. `fields` given: the list is the whole
  catalog (replace, not merge), so `fields: []` means no fields. Each record needs a string
  `name` and a numeric `serialization.position`; a repeated name or position is an error.
* `registries` omitted: every embedded registry. `registries` given: each named registry
  replaces the embedded one of that name whole, and registries not named keep the embedded
  copy. A name that is not a known registry file name, a document without a `values` array, or
  a value without a string `id` is an error. An empty `values` array is an empty registry.
* Accepted registry names are the file names (without `.json`) of the registries the SDK reads:
  `alignments`, `anatomy-terms`, `attributes`, `behavior-exemptions`, `capabilities`,
  `categories`, `color-families`, `color-roles`, `components`, `densities`, `easing-curves`,
  `environment`, `exemption-reasons`, `facets`, `guideline-categories`, `icon-sets`, `icon-terms`,
  `intents`, `keyboard-keys`, `mode-behaviors`, `motion-roles`, `orientations`, `positions`,
  `property-terms`, `qualifiers`, `relation-roles`, `relationship-contexts`,
  `rendering-behaviors`, `roles`, `scripts`, `shapes`, `sizes`, `states`, `structures`,
  `substructures`, `token-objects`, `typography-emphasis`, `typography-families`,
  `typography-styles`, `typography-weights`, `variants`. Any other name throws. Six files in
  `packages/design-data/registry/` are not accepted: `glossary`, `navigation-terms`,
  `platform-implementations`, `platforms`, `scale-values` and `token-terminology`.
* A registry is replaced whole, so a partial one drops the rest of its vocabulary. A partial
  `facets` registry changes rendering silently, and a partial field catalog drops checks such
  as SPEC-137. Supply the complete registry or field list you want.
* Registry value ids must be nonempty and unique within a registry, and field `uuid`s must be
  unique.
* Errors name the record (`fields[1]`, `registries.states.values[0]`) and nothing panics.
* Manifest methods (`diagnosePlatformManifest`, `applyPlatformManifest`,
  `applyPlatformManifestChecked`, `diffPlatformManifest`) work on the result: they read these catalogs, the dataset's components,
  and its mode sets. A component or mode set renamed by `op: rename` is found by its `uuid`,
  so give each `components[]` and `modeSets[]` record its `uuid` (the mode set `uuid` is
  also recorded as its identity).

The constructor checks catalog identities, mode declarations, and supported
relationship scope shapes. It is not a full JSON Schema validator. Render-time
issues remain scene diagnostics. Unknown metadata in raw records is retained.

Source inputs are copied into an independent dataset. After an edit, construct
a replacement and free the old dataset when it is no longer in use; JavaScript
mutations do not update a previously constructed dataset. Reuse an unchanged
dataset across preview requests. Browser consumers must initialize WASM first
and should perform rendering in a worker.

### Reusable batch value resolution

`ValueResolver` shares the native CLI's `resolve-values` implementation. It
accepts source-keyed records and custom mode declarations, then reuses its
prepared graph across query batches. It does not replace structural
JSON-schema validation or provide file locations for embedded tokens.

```js
import { ValueResolver } from '@adobe/design-data-wasm';

const resolver = new ValueResolver({
  records: [
    { id: 'tokens/example.json#example', source: 'tokens/example.json',
      raw: { uuid: 'example', name: { property: 'size' }, value: 8 } },
  ],
  modeSets: [],
});
try {
  const rows = resolver.resolveValues([
    { id: 'tokens/example.json#example', context: {}, selectConcept: true },
  ]);
  console.log(rows[0].value, rows[0].chain, rows[0].issue);
} finally {
  resolver.free();
}
```

Results retain the query ID, selected record ID, label, context, structured
value, alias chain and diagnostic. Missing optional results are `null`.
Ambiguous identities, cycles and missing references remain diagnostics, not
silently selected values. When siblings tie, or the context lacks an axis the
concept needs, `selectedId` and `label` are `null` too. When `modeSets` is
not empty, a context axis or mode it does not declare is a diagnostic; with an
empty `modeSets` the context is not checked. Free replaced resolvers to
release their Rust memory.

`ValueResolver` takes token records only, not a `Dataset`. Use it for batches
that need a per-query diagnostic, such as comparison reports. Use
`Dataset.resolve` to resolve one token in a loaded dataset. Both match contexts
with the same cascade rules.

### Legacy compatibility output

`ds.legacyOutput()` returns a plain object keyed by legacy output filename.
Each file contains token entries keyed by legacy name, including reconstructed
mode sets and aliases. The embedded dataset includes component/token relationships, visual recipes and the behavior contracts and patterns, so a recipe that reads `facets` resolves as it does in `design-data render`.
Non-default contrast records are excluded, matching native graph legacy output.

```js
const byFile = ds.legacyOutput();
const flat = Object.assign({}, ...Object.values(byFile));
console.log(flat['picker-border-width'].value);
```

### `Dataset`

| Method                          | Returns                      | Description                                                                                                                                                                                                                   |
| ------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dataset.embedded()`            | `Dataset`                    | Open the canonical embedded Spectrum dataset (prebuilt `.redb` cache — zero config). The full token dataset is compiled into the `.wasm` binary via `include_bytes!`; use `fromTokens()` instead if binary size is a concern. |
| `Dataset.fromTokens(tokens)`    | `Dataset`                    | Build a dataset from an array of raw token JSON objects                                                                                                                                                                       |
| `Dataset.fromSource(input)`     | `Dataset`                    | Build an independent rendering dataset from caller-supplied tokens, mode sets, components, relationships, visuals, icons, behaviors, and behavior patterns.                                                                   |
| `ds.query(filterExpr)`          | `TokenResult[]`              | Filter tokens. Syntax: `key=value` pairs joined with `,` (AND) or `\|` (OR); `!=` negation; `*` wildcard                                                                                                                      |
| `ds.validate()`                 | `ValidationResult`           | Relational validation. `valid`, `errors[]`, `warnings[]`                                                                                                                                                                      |
| `ds.resolve(property, context)` | `ResolveResult \| undefined` | Resolve a property in a mode-set context, e.g. `{ colorScheme: 'dark' }`                                                                                                                                                      |
| `ds.diff(otherDataset)`         | `DiffResult`                 | Semantic diff. Fields: `renamed`, `deprecated`, `reverted`, `added`, `deleted`, `updated`                                                                                                                                     |
| `ds.tokenCount()`               | `number`                     | Number of tokens in the dataset                                                                                                                                                                                               |

### Manifest method names

Each manifest method has a kind-named alias that acts on a platform manifest. The old names
are deprecated (`@deprecated` in the `.d.ts`), still work, and stay for at least two minor
releases.

| Deprecated name        | Use                            |
| ---------------------- | ------------------------------ |
| `applyPlatform`        | `applyPlatformManifest`        |
| `applyPlatformChecked` | `applyPlatformManifestChecked` |
| `diffPlatform`         | `diffPlatformManifest`         |
| `diagnoseManifest`     | `diagnosePlatformManifest`     |

### Registry helpers

These match the deprecated `@adobe/design-system-registry` API, accepting the
`{ values: [...] }` JSON shape from `@adobe/spectrum-design-data/registry/*.json`.

| Function                    | Description                       |
| --------------------------- | --------------------------------- |
| `getValues(registry)`       | Return all value IDs              |
| `findValue(registry, term)` | Find an entry by ID or alias      |
| `hasValue(registry, term)`  | Check if an ID or alias exists    |
| `getDefault(registry)`      | Return the default entry          |
| `getActiveValues(registry)` | Return all non-deprecated entries |

### Embedded registry helpers

Fast lookups backed by the compile-time-embedded registry data (no JSON argument
needed). The wasm crates read only the embedded copy; they do not load a dataset registry:

| Function                          | Description                                                       |
| --------------------------------- | ----------------------------------------------------------------- |
| `getFieldValues(fieldName)`       | All IDs+aliases for a name field (`"property"`, `"component"`, …) |
| `hasFieldValue(fieldName, value)` | Membership check for a name field                                 |
| `getAdvisoryFields()`             | Names of advisory (non-normative) fields                          |

## TypeScript

Types are generated from the Rust structs; no parallel declaration needed.

```ts
import type {
  TokenResult,
  ValidationResult,
  DiffResult,
  ResolveResult,
} from "@adobe/design-data-wasm";
```

## License

Apache-2.0 — see [LICENSE](../../LICENSE).

### Third-party notices

The visual renderer's default text-measurement table (glyph advances and kerning) is measured from Source Sans 3, Copyright 2010-2024 Adobe (<http://www.adobe.com/>), with Reserved Font Name "Source", licensed under the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). The full text is in `sdk/core/src/text-metrics/OFL-SourceSans3.txt` in the repository.

<!-- capabilities:start (generated by tools/design-data/scripts/capabilities.js) -->

## Which surface to use

Use the native `design-data` CLI for local work: authoring, anything that writes files, and platform moves. Use `@adobe/design-data-wasm` when the code runs in a web experience, or when a Node process only reads (query, resolve, validate, diff, render) in process. The CLI ships as GitHub release binaries and a Homebrew formula, not on npm. The npm packages (`@adobe/design-data-wasm`, `@adobe/design-data`, `@adobe/design-data-mcp`, `@adobe/spectrum-design-data-mcp`) run wasm in process; `@adobe/design-data-agent-mcp` also spawns the native CLI for authoring and writes. Install the CLI with `brew tap adobe/spectrum-design-data https://github.com/adobe/spectrum-design-data && brew install adobe/spectrum-design-data/design-data`. A project that commits generated output should pin it with a top-level `cli_version` range in its config, and an entry marked "since X" needs CLI or wasm X or newer.

| Capability          | Native CLI                                                                                                                              | wasm                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| validate            | `design-data validate` (since 0.12.0)                                                                                                   | `Dataset.validate` (since 0.4.2)                                                         |
| diff                | `design-data diff` (since 0.12.0); `design-data platform diff` (since 0.64.1)                                                           | `Dataset.diff` (since 0.4.2); `Dataset.diffPlatform` (since 0.50.0)                      |
| apply               | `design-data platform apply` (since 0.64.1)                                                                                             | `Dataset.applyPlatform` (since 0.12.0); `Dataset.applyPlatformChecked` (since 0.49.0)    |
| promote-demote-move | `design-data platform promote` (since 0.64.2); `design-data platform demote` (since 0.64.2); `design-data platform move` (since 0.64.3) | No. Writes files; use the CLI.                                                           |
| resolve-values      | `design-data resolve-values` (since 0.64.3)                                                                                             | `ValueResolver.resolveValues` (since 0.51.0)                                             |
| render              | `design-data render` (since 0.14.0)                                                                                                     | `Dataset.renderComponentSvg` (since 0.20.0); `Dataset.renderComponentPng` (since 0.21.0) |
| doctor              | `design-data platform doctor` (since 0.49.0)                                                                                            | No. Reads the local filesystem and git state; use the CLI.                               |

<!-- capabilities:end -->
