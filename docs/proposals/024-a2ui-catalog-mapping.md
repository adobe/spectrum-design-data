<!-- Copyright 2026 Adobe. All rights reserved. -->

# Proposal 024: A Spectrum A2UI catalog generated from design data (spike)

**Status:** Spike memo, for discussion. Nothing here is decided and no data changes. Bead `spectrum-design-data-9fe.15`.
**Target:** [A2UI v1.0](https://a2ui.org/specification/v1.0-a2ui/) (`a2ui-project/a2ui` at `1262699f`, catalog schema `specification/v1_0/json/catalog_definition.json`, basic catalog `catalogs/basic/v1/catalog.json`).
**Builds on:** [proposal 021](021-option-kind-and-state-attributes.md) (option `kind`), [proposal 022](022-behavior-contract.md) (behavior contract).
**Prototype scope:** Button, Checkbox, Text field.

## Summary

A2UI is a protocol for agents to stream UI to an app as data. The app ships a **catalog**: a JSON Schema file that lists the components the agent may use, their props, and an `instructions` string for the model. Styling is left to the app's native components (v1.0 removed `theme`).

A Spectrum catalog can be generated from `components/` (options, slots, constraints, guidelines) and `behaviors/` (which option the user changes, which events reach the app). A throwaway generator produced a catalog for the three components. It validates against A2UI's `catalog_definition.json`. Messages that use it validate against the v1.0 envelope: a sign-up form passes, and wrong variants, sizes, unknown props and missing required props fail.

The generator still needs three choices per component that today's data cannot answer: which option is the bound value, which events become an `action`, and which options an agent should never set. Those are the main gaps (G2, G3, G12). Proposals 021 and 022 already point at all three.

## Where the two systems meet

| A2UI catalog                                      | Spectrum design data                                   | Fit                                                                |
| ------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| `components.<Type>`                               | `components/<name>.json`                               | One entry per component; name needs PascalCase (G1)                |
| Prop schema                                       | `options` (`type`, `values`, `default`, `description`) | Direct                                                             |
| `Dynamic*` (literal, `@path`, `@call`)            | Primitive options                                      | Any option can be bindable; the two-way value is not marked (G2)   |
| `action` (`Action`: agent event or function call) | Behavior `emit` (`press`, `change`, `submit`)          | Partial (G3)                                                       |
| `Child` / `ChildList`, `allowedChildren`          | `slots`                                                | Text-only slots become string props; component slots need ids (G7) |
| `@checks` (`required`, `email`, `regex`)          | `isRequired`, `isError`, `errorMessage`                | Overlap; pick one owner (G9)                                       |
| `@accessibility` (`label`, `description`, …)      | `accessibility` block, behavior `semantics`            | Ours is richer and lives in the renderer (G8)                      |
| `instructions` (Markdown for the model)           | `documentBlocks` guidelines, do/don't, constraints     | Content exists; needs curating (G10)                               |
| JSON Schema keywords on props                     | `constraints` (`when`/`require`)                       | Can compile to `if`/`then`; not done in the spike (G5)             |
| Nothing (styling is native)                       | Visual recipes, tokens, relationships                  | Stays on the renderer side (G4)                                    |
| Nothing (renderers infer semantics)               | Behavior vectors, WCAG criteria                        | A conformance suite A2UI lacks (see Opportunities)                 |

## The prototype

The generator reads the component and behavior files and writes one catalog. Its rules:

- Component `name` becomes the type in PascalCase (`text-field` → `TextField`).
- An option with `values` becomes a string `enum` with its `default`. Other primitive options become `DynamicString`, `DynamicBoolean` or `DynamicNumber`, so the agent may give a literal or bind to the data model.
- A `default` slot whose part is text (Button) becomes a required `label: DynamicString`. The basic catalog instead wants `child`, the id of a `Text` component.
- `$ref` options (Button `icon`) and other slots are skipped and reported.
- Hand-set per component: the bound option (Checkbox `isSelected`, Text field `value`) is required, and Button gets a required `action`.
- `instructions`: each component's description, guideline titles, and its `severity: "error"` constraints as prose.
- Every entry extends `Checkable`, as the basic catalog does, so `@checks` are allowed.

Generated Checkbox entry (abridged):

```json
"Checkbox": {
  "type": "object",
  "description": "Checkboxes allow users to select multiple items …",
  "allOf": [
    { "$ref": "common_types.json#/$defs/Checkable" },
    {
      "type": "object",
      "properties": {
        "component": { "const": "Checkbox" },
        "label": { "$ref": "common_types.json#/$defs/DynamicString" },
        "isSelected": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false },
        "isIndeterminate": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false },
        "size": { "type": "string", "enum": ["s", "m", "l", "xl"], "default": "m" },
        "isEmphasized": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false },
        "isDisabled": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false },
        "isReadOnly": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false },
        "isError": { "$ref": "common_types.json#/$defs/DynamicBoolean", "default": false }
      },
      "required": ["component", "isSelected"]
    }
  ]
}
```

A message the catalog accepts:

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "s",
    "catalogId": "https://opensource.adobe.com/spectrum-design-data/a2ui/v1/catalog.json",
    "dataModel": { "agree": false, "email": "" },
    "components": [
      {
        "id": "root",
        "component": "TextField",
        "label": "Email",
        "value": { "@path": "/email" },
        "isRequired": true
      },
      {
        "id": "agree",
        "component": "Checkbox",
        "label": "I agree",
        "isSelected": { "@path": "/agree" }
      },
      {
        "id": "send",
        "component": "Button",
        "label": "Sign up",
        "variant": "accent",
        "action": { "event": { "name": "signUp" } }
      }
    ]
  }
}
```

The example has no layout container: Spectrum design data has no Row or Column (G11).

**Checked** with Ajv 2020-12 (`strict: false`, the same setup that accepts A2UI's own basic catalog):

- The catalog validates against `catalog_definition.json`.
- The message above validates against `agent_to_renderer.json`, with `catalog.json` mapped to the Spectrum catalog.
- The envelope rejects these messages: Button `variant: "borderless"` (a basic-catalog value), Button without `action`, Checkbox without `isSelected`, `size: "xxl"`, an unknown prop.
- The envelope **accepts** Button `style: "outline"` with `variant: "accent"`, which our constraints forbid (G5).

Ajv's `discriminator` option has to stay off: A2UI's `anyComponent` names `component` through `allOf`, which Ajv's discriminator rejects. The basic catalog has the same shape.

## Gaps

**G1. Names.** A2UI names must follow UAX [#31](https://github.com/adobe/spectrum-design-data/issues/31), so `text-field` is invalid and becomes `TextField`. The basic catalog spells `CheckBox`, while `Checkbox` is our `displayName` and React Spectrum's name. A generator can take the name from `implementations[].componentName` for the web platform, which already reads `Checkbox`, `Button` and `TextField`.

**G2. The bound value is not marked.** A2UI binds one prop two-way (`value` on its CheckBox and TextField). Our data cannot say which option that is. Text field's behavior `state` lists six options (`isDisabled`, `value`, `isError`, `isRequired`, `label`, `hideLabel`). The `range` block names `value`, but only for sliders. Proposal 021's `kind: "state"` narrows the list but still leaves several. A single marker would settle it: a `value` field in the behavior contract (Checkbox: `isSelected`; Text field: `value`; a range: its `range.value`).

**G3. Events versus `action`.** Behavior contracts emit `press` (Button), `change` (Checkbox, Text field) and `submit` (Text field). A2UI has one `Action` prop, which the basic catalog puts only on Button. A possible rule:

- `press` becomes a required `action`.
- `change` on the bound value needs no prop, because two-way binding already carries it.
- Any other emitted event becomes an optional `on<Event>: Action` (Text field `onSubmit`), which the basic catalog lacks.

The rule needs `emit` names to be a registered list. Today they are free strings.

**G4. Visuals stay on the renderer side.** A catalog has no place for recipes or tokens. A Spectrum A2UI renderer wraps React Spectrum or Spectrum Web Components, and those already draw from the tokens. Options that pick an appearance (`variant`, `style`, `size`) still belong in the catalog, because the agent chooses them. `staticColor` depends on the background behind the component, which the agent does not see. It should be left out or documented in `instructions`.

**G5. Constraints are not enforced.** `when`/`require` maps onto JSON Schema `if`/`then` (`if: { properties: { style: { const: "outline" } } }, then: { properties: { variant: { enum: ["primary", "secondary"] } } }`). Compiling `severity: "error"` constraints that way would reject outline-accent at validation time. Advisory constraints go into `instructions`.

**G6. Icons.** Button `icon` is a `$ref` to the workflow-icon type. A catalog needs a leaf `$defs` enum of icon names. `icons/workflow.json` holds 10 imported icons today, so the enum would be far smaller than the S2 set. The basic catalog's `Icon` uses its own name list, which does not match ours.

**G7. Slots and children.** A text-only slot reads best as a string prop (the prototype's Button `label`). A slot that takes components needs a `Child` or `ChildList` and `allowedChildren`. Slots already list the components they take in `accepts` (23 slots across 20 components), so `allowedChildren` can be generated from it.

**G8. Accessibility lives in the renderer.** A2UI's `@accessibility` covers `label`, `description`, `live` and `hidden`, and asks renderers to infer the rest. The behavior contract's roles, focus and `semantics` maps are what a renderer must do, not props an agent sets, so they stay out of the catalog. One overlap: Text field derives `aria-label` from `label` when `hideLabel` is true, which A2UI writes as `@accessibility.label`. The renderer should treat both the same way.

**G9. Validation has two owners.** A2UI `@checks` (`required`, `email`, `regex`, each with a message) run in the renderer. Our Text field has `isRequired`, `isError` and `errorMessage` as static props. Recommendation for a real catalog: keep `isRequired`, drop `isError` and `errorMessage` from agent-facing props, and have the renderer set them from the first failing check. That matches the basic catalog's instruction not to create separate error components.

**G10. `instructions` need curating.** Guideline titles alone ("Be concise.") carry little. The full guideline text is long: Button's WCAG block alone exceeds 2,000 characters. Usable source material:

- The `purpose` block.
- Do/don't blocks.
- Error constraints.
- A short agent-facing summary. That would be a new document block, or a generated summary checked by the MCP eval harness.

**G11. No layout components.** The catalog has no Row, Column, Text or Card. v1.0 allows mixing catalogs, with `@catalogId` set per component. So a surface can take layout from the basic catalog and controls from the Spectrum catalog, provided the renderer supports both. Spectrum layout components (if any) are a separate decision.

**G12. Some options are not inputs.** `isLabelWrapped` ("the label wraps onto more than one line") is a rendering fact, and `isPending` and `isReadOnly` are app state an agent may or may not own. The generator exposes them all. Proposal 021's `kind` (or a narrower "derived" kind) would let the generator drop options nobody should set.

**G13. Versioning.** A2UI expects the renderer and agent to agree on a `catalogId`. If the id carries the dataset version (for example `…/a2ui/<data version>/catalog.json`), any data change gives a new id. If it carries only a major version, the catalog changes under the same id. Our component changelogs (`api` versus `visual` entries) could decide when the id changes: on `api` entries only.

## Opportunities

- **Conformance for renderers.** Behavior vectors (`conformance/behavior/`) state, by intent, what a Checkbox does when activated while indeterminate or read-only. A2UI has no equivalent: renderers infer semantics, and its evals test agent output. A Spectrum A2UI renderer could run our vectors, and the vectors could be offered to A2UI as a pattern for catalog-level conformance.
- **One source for agents.** The `design-data` MCP already serves the same component data to coding agents. A generated catalog would give runtime agents the same data, so neither source can drift from the other.
- **A2UI's roadmap.** "Declarative design-system primitives" and "a sandbox for shared component logic" are listed as future work. Recipes and behavior contracts are a working example of both as data, which could be useful input to that discussion.

## Open questions

1. Is runtime agent-generated UI in scope for Spectrum this year? If not, this stays a memo.
2. Where would the generator live: a `design-data` CLI exporter (like the Figma exporter) or a JS package next to the MCP?
3. Should a Spectrum A2UI renderer be built on React Spectrum S2, on Spectrum Web Components (the basic catalog already has a Lit renderer), or on both?
4. G2, G3 and G12 need data changes (a bound-value marker, registered emit names, option `kind`). Should they wait on proposals 021 and 022, or move ahead for this?

## Not covered

- Collections (Picker, Menu, Tabs), whose items map to `ChildList` templates.
- Popups and dialogs (A2UI `Modal`).
- Range controls (Slider).
- Functions (`formatNumber` and similar).
- Running any A2UI renderer.

The generator and check scripts were throwaway and are not in the repo. The mapping rules above are enough to rebuild them.
