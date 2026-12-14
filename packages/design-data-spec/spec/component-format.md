# Component format

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines the normative **component declaration** object: identity (`$id`, `name`, `displayName`), component metadata (`meta`), platform implementations (`implementations`), API options (`options`), named content slots (`slots`), anatomy parts (`anatomy`), state model (`states`), and lifecycle metadata.

Component declarations close the structural gap between the token name-object's `component`, `variant`, `anatomy`, and `state` fields and the declared surface of each component. Before this chapter, a token referencing `component: "button"` with `variant: "foo"` was undetectable as invalid because no machine-readable component contract existed in the same spec. After this chapter, validators enforce cross-reference rules (see [SPEC rules](#spec-rules)).

This chapter defines the Design Data contract for a component. It intentionally does not restate the full platform-native component API, story/example-format semantics, or other standards already owned elsewhere. When another authoritative specification already defines an implementation contract or format, this document points to that source instead of duplicating its normative rules.

Scoped under [RFC-A — Component Contract in Design Data Spec](https://github.com/adobe/spectrum-design-data/discussions/832). See also [rfc-coordination.md](../docs/rfc-coordination.md).

## Document shape

A component declaration is a **single JSON object** in a `.json` file. One file per component. Files live under a `components/` directory within a design-data package.

**NORMATIVE:** Each component declaration file **MUST** validate against the Layer 1 schema [`component.schema.json`](../schemas/component.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/component.schema.json`). Layer 1 and Layer 2 validation are defined in the [validation layers](index.md#validation-layers) section of the overview.

## Component object

### Required fields

A component declaration **MUST** contain:

| Field         | Type              | Description                                                                           |
| ------------- | ----------------- | ------------------------------------------------------------------------------------- |
| `$id`         | URI string        | Canonical identifier for this component declaration.                                  |
| `name`        | kebab-case string | Machine identifier; used as the value of the `component` field in token name objects. |
| `displayName` | string            | Human-readable component name (e.g. `"Button"`).                                      |
| `meta`        | object            | Category and documentation link — see [Meta](#meta).                                  |

### Optional fields

| Field             | Type    | Description                                                                                                                                |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `specVersion`     | string  | Declares which spec version this document targets. Currently `"1.0.0-draft"`; future stable releases will accept their own version string. |
| `uuid`            | string  | Optional stable identity (uuid). `name` stays the lookup key; the uuid survives a rename. Tools **MUST** preserve it on rewrite.            |
| `description`     | string  | Plain-text description of the component's purpose.                                                                                         |
| `implementations` | array   | Known platform implementations — see [Implementations](#implementations).                                                                  |
| `subcomponent`    | boolean | `true` when the component exists only inside another component — see [Sub-components](#sub-components).                                    |
| `options`         | object  | Component API options — see [Options](#options).                                                                                           |
| `slots`           | array   | Named content injection points — see [Slots](#slots).                                                                                      |
| `anatomy`         | array   | Named anatomy parts — see [Anatomy (stub)](#anatomy-stub).                                                                                 |
| `states`          | array   | Per-component state declarations — see [States (stub)](#states-stub).                                                                      |
| `lifecycle`       | object  | Version lifecycle metadata — see [Lifecycle](#lifecycle).                                                                                  |
| `documentBlocks`  | array   | Typed prose blocks for this component — see [Document blocks](#document-blocks) (Phase 9).                                                 |
| `accessibility`   | object  | Semantic accessibility vocabulary — see [Accessibility](accessibility.md) (Phase 7).                                                       |

**NORMATIVE:** No properties beyond those listed above are permitted at the top level of a component declaration. Additional fields **MUST** cause a Layer 1 schema error.

### `$id`

**NORMATIVE:** The `$id` **MUST** be a valid URI identifying this component declaration document. The recommended pattern is:

```
https://opensource.adobe.com/spectrum-design-data/schemas/v0/components/{name}.json
```

where `{name}` matches the component's `name` field.

### `name`

**NORMATIVE:** `name` **MUST** match the pattern `^[a-z][a-z0-9-]*$` — lower-case kebab-case, non-empty.

**NORMATIVE:** `name` **MUST** be unique within a dataset. No two component declarations in the same design-data package may share a `name` value.

**NORMATIVE:** Token name-object `component` field values **MUST** match the `name` of a declared component in the dataset (rule SPEC-018). An undeclared `component` value is a validation error.

### Meta

**NORMATIVE:** `meta` **MUST** contain `category` and **MAY** contain `documentationUrl`. A component with no public documentation page (for example a platform-owned component such as `button-ios`) omits `documentationUrl`. When present, it **MUST** be a URI:

| Field              | Type          | Values                                                                                                    |
| ------------------ | ------------- | --------------------------------------------------------------------------------------------------------- |
| `category`         | string (enum) | `actions`, `containers`, `data visualization`, `feedback`, `inputs`, `navigation`, `status`, `typography` |
| `documentationUrl` | URI string    | Optional. Link to the component's public documentation page.                                              |

```json
"meta": {
  "category": "actions",
  "documentationUrl": "https://spectrum.adobe.com/page/button/"
}
```

## Implementations

`implementations` declares the published platform implementations corresponding
to this design-system component, so consumers such as Code Connect generators
can resolve an implementation without platform-specific configuration.

Each entry **MUST** contain `platform` and `componentName`, plus at least one
implementation reference: `package` for a published package and/or
`importPath` for an importable module or source path. When both are present,
`importPath` **SHOULD** be a subpath export of `package`. `notes` is optional
context for consumers.

`platform` is a device target (`web`, `ios`, `android`), so several
implementations may share it. The optional `implementation` field names the
implementation project from the platform-implementations registry (for example
`react-spectrum` or `web-components`) to tell them apart.

```json
"implementations": [
  {
    "platform": "web",
    "implementation": "web-components",
    "componentName": "Button",
    "package": "@adobe/spectrum-wc",
    "importPath": "@adobe/spectrum-wc/components/button"
  }
]
```

### Layering

Foundation component data carries canonical **default** rows. A platform
manifest refines its own rows through
[`extensions/implementations/`](manifest.md#extensionsimplementations):
upserting rows it owns and removing stale ones, without restating the rest of
the component. Rows owned by another implementation are left untouched, so the
merged catalog still lists every implementation of the component.

## Options

The `options` block declares the component's API surface — the configurable properties that affect its appearance or behavior. It is the Design Data contract for the component surface that this repo validates; it does not duplicate the entire implementation-owned API schema. For exhaustive platform-specific semantics, follow the authoritative implementation contract instead of restating it here.

**NORMATIVE:** `options` **MUST** be a JSON object. Each key is an option name; each value is an **option descriptor**.

### Option descriptor

An option descriptor is a JSON object with the following fields:

| Field         | Type            | Required | Description                                                                                                                                                                                                          |
| ------------- | --------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`        | string or array | OPTIONAL | JSON Schema primitive type(s): `"string"`, `"boolean"`, `"number"`, `"integer"`.                                                                                                                                     |
| `values`      | array           | OPTIONAL | Exhaustive list of permitted values, each an [`optionValue`](#optionvalue) object. Use this instead of JSON Schema's `enum` keyword so per-value lifecycle metadata can be expressed without a separate sidecar map. |
| `default`     | any             | OPTIONAL | Default value when the option is not specified.                                                                                                                                                                      |
| `description` | string          | OPTIONAL | Plain-text description of what the option controls.                                                                                                                                                                  |
| `$ref`        | URI string      | OPTIONAL | Reference to a shared type schema (e.g. `workflow-icon.json`).                                                                                                                                                       |

### optionValue

Each entry in `values` is an object:

| Field         | Type   | Required | Description                                                                              |
| ------------- | ------ | -------- | ---------------------------------------------------------------------------------------- |
| `value`       | any    | REQUIRED | The permitted option value.                                                              |
| `description` | string | OPTIONAL | Plain-text description of what this value means.                                         |
| `lifecycle`   | object | OPTIONAL | Version lifecycle metadata. Set `lifecycle.deprecated` to signal migration via SPEC-037. |

**NORMATIVE:** Each key in `options` **MUST** be camelCase.

**NORMATIVE:** Boolean option names **MUST** begin with `is` or `has` (e.g. `isDisabled`, `hasIcon`).

**NORMATIVE:** When `values` is present, token name-object `variant` field values referencing this component **MUST** be drawn from the declared `variant` option `values` list (rule SPEC-019, Error). Token name-object keys matching any other declared option's `values` list **SHOULD** be drawn from that list (rule SPEC-040, Warning). Both rules are silent when no `values` array is declared for the option.

**ADVISORY:** When a value in `values` carries a `lifecycle.deprecated` string and a non-deprecated token references that value via its `name` object field, SPEC-037 fires an advisory warning prompting migration or token deprecation.

Example with a deprecated option value:

```json
"variant": {
  "type": "string",
  "values": [
    { "value": "primary" },
    { "value": "secondary" },
    {
      "value": "cta",
      "lifecycle": {
        "deprecated": "1.0.0-draft",
        "deprecatedComment": "Use primary instead."
      }
    }
  ]
}
```

```json
"options": {
  "variant": {
    "type": "string",
    "values": [
      { "value": "accent" },
      { "value": "negative" },
      { "value": "primary" },
      { "value": "secondary" }
    ],
    "default": "accent",
    "description": "Visual emphasis level."
  },
  "size": {
    "type": "string",
    "values": [
      { "value": "s" },
      { "value": "m" },
      { "value": "l" },
      { "value": "xl" }
    ],
    "default": "m"
  },
  "isDisabled": {
    "type": "boolean",
    "default": false
  },
  "icon": {
    "$ref": "https://opensource.adobe.com/spectrum-design-data/schemas/types/workflow-icon.json",
    "description": "Icon placed at the start of the button. Required when hideLabel is true."
  }
}
```

### Constraints

A component MAY declare `constraints`, an array of if-then rules restricting which option value combinations are valid. Each rule has `when`, `require`, and `severity` (`error` or `advisory`), and optionally `description` and `source`. Layer 1 checks shape only. See [Option constraints](option-constraints.md).

## Slots

The `slots` block declares the component's named **content injection points** — the positions where consumers place child content. It owns every fact about a slot: which part it attaches to, what may fill it, how many fills, and whether it is a collection. Recipes ([Component visuals](component-visuals.md)) and other documents read those facts from here and do not restate them. Slots are derived from the cross-platform audit in [`audits/slots.audit.md`](../audits/slots.audit.md) and RFC [#1801](https://github.com/adobe/spectrum-design-data/discussions/1801).

**NORMATIVE:** `slots` **MUST** be a JSON array. Each element is a **slot declaration**.

### Slot declaration

| Field         | Type             | Required | Description                                                                                                                                                                                             |
| ------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | string           | REQUIRED | Slot identifier, unique within the component. **SHOULD** be `default` or the name of the slot's `part` (see [Slot naming](#slot-naming)).                                                               |
| `description` | string           | OPTIONAL | Plain-text description of what content goes in this slot.                                                                                                                                               |
| `part`        | string           | OPTIONAL | The anatomy part the slot attaches to (see [The part link](#the-part-link)). **MUST** be a declared anatomy part.                                                                                       |
| `accepts`     | array of strings | OPTIONAL | Components that may fill the slot, by component name. Free content is a slot with no `accepts`. Text and icons are not slot content types: a label is drawn by a text part and an icon by an icon part. |
| `acceptsOnly` | boolean          | OPTIONAL | When `true`, only the components in `accepts` may fill the slot; when `false` (default), `accepts` is a preferred list. **MUST NOT** be `true` without `accepts`.                                       |
| `min`         | integer          | OPTIONAL | Fewest fills, or entries for a collection. `0` or absent means optional; `1` or more makes the slot required. This replaces the earlier `required` flag.                                                |
| `max`         | integer          | OPTIONAL | Most fills, or entries for a collection. At least `1`; absent means no limit. **MUST NOT** be less than `min`.                                                                                          |
| `collection`  | string           | OPTIONAL | The name of a declared array option whose entries are drawn as copies of `part`. Requires `part`.                                                                                                       |
| `demo`        | array of objects | OPTIONAL | What a demo of the slot holds: fills in the render request shape, or for a `collection` slot the entries of its option (see [Slot demo](#slot-demo)).                                                   |

### The part link

**NORMATIVE:** `part` is the explicit link from a slot to the anatomy ([Anatomy format](anatomy-format.md)). Several slots **MAY** share one part, and a slot **MAY** have no `part`.

* Without `collection`, `part` is the **host**: the part inside which fills are drawn (`actions`, a panel, an icon position).
* With `collection`, `part` is the component's **own part that repeats**, once per entry of the option. Its host is its anatomy parent: the part whose `contains` lists it. A part hosts at most one collection slot. A group of other components (a button group's buttons) is not a collection; it is an ordinary slot with `max` greater than `1`.
* A recipe's container `repeat` reads the repeated part and the option from the collection slot, so neither is stated twice ([Repeated parts](component-visuals.md#repeated-parts)).

`accepts` entries name components only: each **MUST** be a declared, non-deprecated component other than this one (SPEC-104). A slot has no condition of its own: its presence follows its host part (that part's `presentWhen`).

```json
"slots": [
  { "name": "default", "part": "accordion-item", "collection": "items" },
  {
    "name": "actions",
    "part": "actions",
    "accepts": ["action-button", "switch"],
    "acceptsOnly": true,
    "max": 2
  },
  { "name": "content", "part": "content" }
]
```

### Slot demo

A slot **MAY** declare `demo`: the fills a host puts in it to show the component with content (the design-data explorer, golden renders, spec sheets). It is data about the slot, like `accepts`, not about how a recipe draws it. On a slot without `collection`, each entry has the shape of a fill in a render request's `slots` ([Slot parts](component-visuals.md#slot-parts)), so a host passes the array through unchanged as `slots["<slot name>"]`:

| Field       | Type   | Required | Description                                                                                           |
| ----------- | ------ | -------- | ----------------------------------------------------------------------------------------------------- |
| `component` | string | REQUIRED | An accepted component.                                                                                |
| `options`   | object | OPTIONAL | Options of that component. Absent options take the nested component's defaults and the request label. |

```json
{
  "name": "default",
  "part": "options",
  "accepts": ["radio-button"],
  "min": 2,
  "demo": [
    { "component": "radio-button", "options": { "label": "Label" } },
    { "component": "radio-button", "options": { "label": "Label" } }
  ]
}
```

**NORMATIVE:** The slot **MUST** have a `part`. The number of entries **MUST** be within `min` and `max`. A slot without `collection` has fills, and:

* Every entry **MUST** name a component in the slot's `accepts`.
* Every option other than `label` (the text a fill draws, which any component with a text part takes, as in a request fill) **MUST** be declared by the named component and, when the component lists `values` for it, **MUST** be one of them (SPEC-104).
* A slot with no `accepts` (free content) has no `demo`: a fill is always a component.

### Collection slot demo

On a `collection` slot the `demo` is not a list of fills. It is the **value of the collection option**: an array of entries, each an object of the item fields the option declares in `items.properties`. A host passes it as that option (`options["<collection>"]`), never as `slots`, and an option the user sets replaces it. The slot's `part` is drawn once per entry.

```json
{
  "name": "default",
  "part": "segment",
  "collection": "segments",
  "demo": [
    { "label": "11" },
    { "label": "/", "isLiteral": true },
    { "label": "dd", "isPlaceholder": true }
  ]
}
```

**NORMATIVE:** Every entry **MUST** be an object. Every key **MUST** be a property the option's `items.properties` declares (when it declares any), and its value **MUST** have that property's `type` (SPEC-104). The entries have no component and no `accepts`.

Renderers and validators other than SPEC-104 ignore `demo`; a recipe never reads it. A host with no `demo` for a slot **MAY** leave it empty or choose its own content.

### Slot naming

**NORMATIVE:** A slot is named `default` (the main content slot) or after its `part`. Naming a slot after its part is a convention that rule SPEC-104 checks (a warning); the link itself is the `part` field. The names are the anatomy registry's, so `actions`, never the alias `direct-actions`. This replaces the earlier canonical slot vocabulary, which repeated anatomy terms and said `action` where the registry says `actions`.

**RECOMMENDED:** Components **SHOULD** declare a `default` slot when they accept primary child content.

```json
"slots": [
  {
    "name": "default",
    "part": "label",
    "description": "Text label of the button."
  },
  {
    "name": "icon",
    "part": "icon",
    "description": "Icon placed at the start of the button. Required when isLabelHidden is true."
  }
]
```

## Anatomy (stub)

The `anatomy` block declares the component's named **visual parts** — the anatomy terms used in token name-object `anatomy` fields. Full normative definition is in [`spec/anatomy-format.md`](anatomy-format.md) (Phase 6.2).

**NORMATIVE:** `anatomy` **MUST** be a JSON array. Each element is an anatomy part object.

**NORMATIVE:** Token name-object `anatomy` field values referencing this component **MUST** match the `name` of a declared anatomy part (rule SPEC-020).

Each anatomy part carries at minimum:

| Field         | Type             | Required | Description                                                                                                                               |
| ------------- | ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | string           | REQUIRED | Anatomy part identifier (e.g. `icon`, `label`, `handle`).                                                                                 |
| `description` | string           | OPTIONAL | Plain-text description of the part.                                                                                                       |
| `required`    | boolean          | OPTIONAL | Whether this part is always present. Default: `false`.                                                                                    |
| `component`   | string           | OPTIONAL | The part is another component drawn inside this one (SPEC-106). See [`anatomy-format.md`](anatomy-format.md#another-component-as-a-part). |
| `contains`    | array of strings | OPTIONAL | Informative: other anatomy part names nested within this part.                                                                            |
| `lifecycle`   | object           | OPTIONAL | Version lifecycle metadata for this part. When `lifecycle.deprecated` is set, SPEC-037 fires on referencing tokens.                       |

See [`spec/anatomy-format.md`](anatomy-format.md) for constraints, cross-field validation, and the full anatomy part schema.

```json
"anatomy": [
  { "name": "icon", "description": "Leading icon." },
  { "name": "label", "description": "Button text.", "required": true }
]
```

## Sub-components

`subcomponent: true` marks a component that has no stand-alone use: it exists only inside another component (an in-field button, a color loupe). The flag is the only stored fact. The hosts are **derived**: the components with an anatomy part whose `component` names it, and the recipes that nest it. A component never lists its hosts, so the list cannot drift.

**NORMATIVE:** `subcomponent` is a boolean, default `false`. A sub-component keeps its own options, records and recipe, and stays listed in catalogs, spec sheets and MCP tools. A consumer marks it as a sub-component and shows the derived hosts as "Used in".

## States (stub)

The `states` block declares the component's **interactive and semantic states** — the state terms used in token name-object `state` fields. Full normative definition is in [`spec/state-model.md`](state-model.md) (Phase 6.3).

**NORMATIVE:** `states` **MUST** be a JSON array. Each element is a state declaration object.

Each state carries at minimum:

| Field        | Type    | Required | Description                                                                                                                               |
| ------------ | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | string  | REQUIRED | State identifier (e.g. `hover`, `focus`, `disabled`).                                                                                     |
| `trigger`    | string  | OPTIONAL | `"prop"` for persistent prop-driven states (e.g. `isDisabled`) or `"interaction"` for runtime interaction states (hover, focus, pressed). |
| `precedence` | integer | OPTIONAL | Resolution precedence among active interaction states; higher integer wins. Defaults to the canonical value for the name.                 |
| `layered`    | boolean | OPTIONAL | **Deprecated**; ignored by resolvers. See the state model.                                                                                |
| `lifecycle`  | object  | OPTIONAL | Version lifecycle metadata for this state. When `lifecycle.deprecated` is set, SPEC-037 fires on referencing tokens.                      |

See [`spec/state-model.md`](state-model.md) for the full state resolution algorithm, trigger semantics, and precedence rules.

```json
"states": [
  { "name": "hover",    "trigger": "interaction", "precedence": 50 },
  { "name": "keyboard-focus", "trigger": "interaction", "precedence": 60 },
  { "name": "disabled", "trigger": "prop" }
]
```

## Lifecycle

The `lifecycle` block tracks a component declaration's version history. It mirrors the per-token lifecycle pattern from [`spec/token-format.md`](token-format.md#lifecycle-and-metadata).

| Field               | Type            | Description                                                                    |
| ------------------- | --------------- | ------------------------------------------------------------------------------ |
| `introduced`        | string          | Spec version when this component declaration was added (e.g. `"1.0.0-draft"`). |
| `deprecated`        | string          | Spec version when this component was deprecated. Truthy = deprecated.          |
| `deprecatedComment` | string          | Human-readable explanation of the deprecation and migration path.              |
| `replacedBy`        | string or array | `name` value(s) of the replacement component(s).                               |

```json
"lifecycle": {
  "introduced": "1.0.0-draft"
}
```

## Token bindings

A component declaration does not list its tokens. Its token bindings are the Component/Token Relationships in `relationships/{component}.json` (see [Relationship format](relationship-format.md)). Rule SPEC-055 checks that every relationship `$ref` resolves, and SPEC-058 flags a binding to a deprecated token.

## SPEC rules

The following rules are added to the Layer 2 rule catalog (`rules/rules.yaml`) by this chapter. New component cross-reference rules start at SPEC-018 to avoid collision with existing token rules (SPEC-001–SPEC-017).

| Rule ID  | Name                             | Severity | Assert                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | -------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SPEC-018 | `component-name-exists`          | error    | Token `component` field value **MUST** match the `name` of a declared component in the dataset.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| SPEC-019 | `component-variant-valid`        | error    | Token `variant` field value **MUST** match a value in the declared `variant` option `values` list for the referenced component (when that list exists).                                                                                                                                                                                                                                                                                                                                                                                                             |
| SPEC-020 | `component-anatomy-valid`        | error    | Token `anatomy` field value **MUST** match the `name` of a declared anatomy part on the referenced component.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| SPEC-022 | `component-state-valid`          | error    | Token `state` field value **MUST** match the `name` of a declared state on the referenced component (when state declarations are present).                                                                                                                                                                                                                                                                                                                                                                                                                          |
| SPEC-036 | `component-deprecation-cascade`  | warning  | A non-deprecated token **SHOULD NOT** reference a deprecated component via `name.component`. Advisory warning prompts updating the component reference or marking the token deprecated.                                                                                                                                                                                                                                                                                                                                                                             |
| SPEC-037 | `sub-entity-deprecation-cascade` | warning  | A non-deprecated token **SHOULD NOT** reference a deprecated anatomy part, state, or option value via `name.*`. Advisory warning prompts migration. Requires `lifecycle` on anatomy/state or `lifecycle` on the matching `values` entry on the option descriptor.                                                                                                                                                                                                                                                                                                   |
| SPEC-038 | `option-enum-obsolete`           | warning  | An option descriptor **SHOULD NOT** use the JSON Schema `enum` keyword. `additionalProperties: true` silently accepts `enum` at Layer 1; SPEC-038 flags it at Layer 2 so authors replace it with the `values` array.                                                                                                                                                                                                                                                                                                                                                |
| SPEC-040 | `component-option-field-valid`   | warning  | Token name-object keys that match a declared `options.<key>` with a `values[]` list **SHOULD** use a value drawn from that list. Generalizes SPEC-019 to non-`variant` option fields (e.g. `style`, `size`, `staticColor`). Advisory; silent when no `values` declared.                                                                                                                                                                                                                                                                                             |
| SPEC-106 | `anatomy-part-component-valid`   | error    | An anatomy part's `component` **MUST** name a declared, non-deprecated component other than the component itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| SPEC-104 | `component-slot-valid`           | error    | A slot's `part` **MUST** be a declared anatomy part and its `accepts` entries declared, non-deprecated components; `collection` **MUST** name a declared array option and its `part` have an anatomy parent that hosts one collection slot; `min` <= `max` and `max` >= 1; `acceptsOnly` needs `accepts`; names are unique; a `demo` **MUST** match its slot kind (fills for a plain slot, item objects of the option's fields for a collection slot) within `min` and `max`. A name that is neither `default` nor the part's name is a warning. Replaces SPEC-021. |

## Full example

A complete button component declaration:

```json
{
  "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/component.schema.json",
  "$id": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/components/button.json",
  "specVersion": "1.0.0-draft",
  "name": "button",
  "displayName": "Button",
  "description": "Buttons allow users to perform an action or to navigate to another page.",
  "meta": {
    "category": "actions",
    "documentationUrl": "https://spectrum.adobe.com/page/button/"
  },
  "options": {
    "variant": {
      "type": "string",
      "values": [
        { "value": "accent" },
        { "value": "negative" },
        { "value": "primary" },
        { "value": "secondary" }
      ],
      "default": "accent",
      "description": "Visual emphasis level."
    },
    "style": {
      "type": "string",
      "values": [{ "value": "fill" }, { "value": "outline" }],
      "default": "fill"
    },
    "size": {
      "type": "string",
      "values": [
        { "value": "s" },
        { "value": "m" },
        { "value": "l" },
        { "value": "xl" }
      ],
      "default": "m"
    },
    "isDisabled": { "type": "boolean", "default": false },
    "isPending": { "type": "boolean", "default": false },
    "isLabelHidden": { "type": "boolean", "default": false },
    "icon": {
      "$ref": "https://opensource.adobe.com/spectrum-design-data/schemas/types/workflow-icon.json",
      "description": "Icon placed at the start of the button. Required when isLabelHidden is true."
    },
    "staticColor": {
      "type": "string",
      "values": [{ "value": "white" }, { "value": "black" }],
      "description": "Static color for use on colored backgrounds. Must not be set for the default variant."
    }
  },
  "slots": [
    {
      "name": "default",
      "part": "label",
      "description": "Text label of the button."
    },
    {
      "name": "icon",
      "part": "icon",
      "description": "Icon placed at the start of the button."
    }
  ],
  "anatomy": [
    { "name": "icon", "description": "Leading icon." },
    { "name": "label", "description": "Button text.", "required": true }
  ],
  "states": [
    { "name": "hover", "trigger": "interaction", "precedence": 50 },
    { "name": "keyboard-focus", "trigger": "interaction", "precedence": 60 },
    { "name": "disabled", "trigger": "prop" }
  ],
  "lifecycle": {
    "introduced": "1.0.0-draft"
  }
}
```

## Accessibility

**Phase 7.** Component declarations MAY carry an `accessibility` object at the top level. State declarations MAY carry `announce`, `communicates`, and `blocksInteraction` fields. See [spec/accessibility.md](accessibility.md) for the full vocabulary, SPEC rules, and examples.

```json
{
  "name": "button",
  "displayName": "Button",
  "meta": {
    "category": "actions",
    "documentationUrl": "https://spectrum.adobe.com/page/button/"
  },
  "accessibility": {
    "role": "button",
    "intents": ["trigger"],
    "focusable": true,
    "keyboardIntents": ["activate"],
    "wcag": [
      { "criterion": "4.1.2", "level": "A", "title": "Name, Role, Value" }
    ]
  },
  "states": [
    {
      "name": "disabled",
      "trigger": "prop",
      "announce": "Button disabled",
      "communicates": "disabled",
      "blocksInteraction": true
    }
  ]
}
```

## Document blocks

**Phase 9.** Component declarations MAY carry a `documentBlocks` array at the top level, and individual anatomy parts MAY carry their own `documentBlocks` arrays. See [spec/document-blocks.md](document-blocks.md) for the full block schema, type vocabulary, and SPEC rules.

```json
{
  "name": "button",
  "displayName": "Button",
  "meta": {
    "category": "actions",
    "documentationUrl": "https://spectrum.adobe.com/page/button/"
  },
  "documentBlocks": [
    {
      "type": "purpose",
      "content": "Buttons trigger a discrete action or event.",
      "agents": "Use Button when the user must trigger an action. For navigation, use Link."
    }
  ],
  "anatomy": [
    {
      "name": "label",
      "required": true,
      "documentBlocks": [
        {
          "type": "guideline",
          "content": "Button labels should be action verbs (Save, Delete, Submit)."
        }
      ]
    }
  ]
}
```
