<!-- Copyright 2026 Adobe. All rights reserved. -->

# Live component data for the SDK renderer

**Status:** local SDK enhancement on `feat/editor-gui`. Studio editor integration
is a separate step. This document does not establish upstream schema acceptance
or component-data parity.

## Why this is needed

Studio needs to preview a component using its current authored data. Binding
Action button to a Studio Structure or Style should update the drawing and its
measurements, without rebuilding a static site.

The renderer is already in this repository. `sdk/core/src/visual.rs` owns recipe
compilation, binding resolution, layout, measurements, and SVG output. The
Hub prototype uses it through WebAssembly.

The slim `@adobe/design-data-visual` package accepts precompiled variants, not
editable token relationships. The larger `@adobe/design-data-wasm` package has
live rendering methods, but its `Dataset.fromTokens()` constructor accepts only
tokens. It cannot load the component declarations, relationships, and behavior
contracts that current recipes also need.

## Decision

Add `Dataset.fromSource(input)` to `@adobe/design-data-wasm`. It creates an
independent in-memory dataset from a caller-supplied rendering source.

The source contains canonical data, not Studio-specific records. Studio remains
responsible for projecting its Structures, Styles, generated tokens, and
explicit component bindings into these inputs through existing domain owners.
The SDK does not evaluate Studio formulas or introduce a second layout engine.

**Data path:** Studio-owned references and authored definitions -> existing
Studio generation/projection -> `Dataset.fromSource` -> existing Rust recipe
resolver and solver -> scene, measurements, and SVG.

## Input

| Field | Contents | Required |
| --- | --- | --- |
| `tokens` | Raw token objects, as accepted by `fromTokens` | Yes; an empty array is allowed |
| `modeSets` | Canonical mode-set objects with `name`, `modes`, and `default` | No |
| `components` | Canonical component declarations | No |
| `relationships` | Flattened component/token relationship records | No |
| `visuals` | Component visual recipes | No |
| `icons` | Icon-set documents | No |
| `behaviors` | Component behavior contracts used by recipe facet conditions | No |
| `behaviorPatterns` | Shared patterns extended by behavior contracts | No |

Omitted catalogs are empty. They are never filled from the SDK's embedded
Spectrum dataset. The caller must supply the dependencies its recipes use.
Unknown document metadata is preserved in raw records; unknown envelope fields
are ignored. This is a rendering input, not a new storage or canonical schema.

The constructor checks the shapes and identities needed to build an unambiguous
graph. Malformed catalogs, duplicate identities, invalid mode declarations,
and relationship scopes the SDK cannot interpret produce errors identifying the
input collection and record. Full JSON Schema and cross-file validation remain
separate concerns. Missing token references and other render-time problems use
the renderer's existing diagnostics.

## Usage

```js
import { Dataset } from '@adobe/design-data-wasm';

// Each array comes from the current canonical-shaped authoring projection.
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
  const scene = JSON.parse(dataset.renderScene(actionButtonRecipe, request));
  const svg = dataset.renderSvg(actionButtonRecipe, request);
  // scene.measurements and scene.diagnostics describe this same render context.
} finally {
  dataset.free();
}
```

In the browser, initialize the WebAssembly module first, as for the existing
SDK APIs. Loading and solving belong in Studio's worker-backed preview path.
Constructor inputs are copied into Rust-owned data; later JavaScript mutations
do not update an existing dataset.

When authored input changes, create a replacement dataset and release the old
one after its pending work has settled. Each dataset owns its caches, so a new
source cannot reuse another source's compiled scene. Reuse an unchanged dataset
for option/state requests. Pan and zoom transform the displayed drawing and
should not construct datasets or resolve recipes.

## Impact and boundaries

- Existing `embedded()`, `fromTokens()`, and rendering APIs retain their behavior.
- No recipe, canonical token, layout algorithm, or platform manifest changes
  are required. `applyPlatform()` remains a real platform operation, not a way
  to inject arbitrary Studio edits.
- The slim solve-only package remains unchanged. This API uses the existing
  full SDK; it does not promise the slim package's download size or throughput.
- Nothing is written to disk, browser storage, or a repository by this API.
  Studio still owns Save, Cancel, Changes, reset, and source-reference safety.
- The returned scene already carries measurements and token provenance. A
  complete live spec-sheet API and editable guidance are not added here.
- This enhancement alone does not connect Studio panels or make Action button
  editable. It removes the SDK input limitation for that next slice.

Studio will initially use the repository appearance for unbound parts. Explicit
Structure/Style bindings will switch the affected fields to Studio's generated
values. Mapping those identities, resolving competing property owners, and
preserving recipe conditions remain Studio integration work under
EPIC-6.1/6.2 and LTAX-014. Do not mark those capabilities complete because this
constructor exists.

## Evidence required

Focused SDK tests must show that caller-supplied tokens, relationships, options,
modes, recipes, icon sets, and facet contracts reach the existing renderer.
Changing an input must change the expected scene/measurement while leaving an
existing dataset unchanged. A repository Action button fixture must agree with
the embedded renderer for identical inputs. Malformed inputs must report useful
errors, and the API must work through the Node and web package entrypoints.

Performance is not established by these correctness tests. Measure cold loading
and edit-to-preview latency during Studio integration before claiming that the
complete editor is faster. Browser testing remains separately approved work.
