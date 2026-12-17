<!-- Copyright 2026 Adobe. All rights reserved. -->

# Component model

Status: **accepted direction**, partly built. Owner: Nate Baldwin.
Build plan: [component-editor-plan.md](component-editor-plan.md).
Agent guidance: `.agents/skills/component-model/` and
`.agents/skills/component-editor/`.

## 1. The core idea

Component design is mostly **assembling reusable pieces**, not drawing
permutations.

- **Structures** decide size and layout.
- **Styles** decide color and decoration.
- **Rules** decide when a style applies.

A component chooses a structure, configures it, declares what it means
(selectable, emphasized, disabled…), fills its slots, and adds a few
deliberate differences. Everything else is inherited. Only truly unique
details (the radio dot, a hold icon) are designed by hand.

Example: the Spectrum 2 button is the **base structure** with its rounding
option fixed to **full**. Nothing else is special.

## 2. Why existing tools fall short

| Approach | How it works | Solves | Fails |
|---|---|---|---|
| Figma | Every option combination is its own frame in one grid. Booleans only control layer visibility ([Figma help](https://help.figma.com/hc/en-us/articles/5579474826519)). | Every result is visible. | Nothing is shared between frames. Bulk edits are tedious. Booleans can't change anything else, so people fake them with "true/false" variants. |
| Figma "base component" pattern ([best practices](https://www.figma.com/best-practices/component-architecture/)) | Nest a building-block component in every variant and override it. | Some shared editing. | Overrides are stored per frame, so the logic can't be read. |
| Penpot | Each variant is a separate component ([docs](https://help.penpot.app/user-guide/design-systems/variants/)). | Open-source Figma model. | Same problems as Figma. |
| Webflow | One variant property only. Base edits apply everywhere; other frames store differences. | Clear "base + differences". | No combinations. |
| Framer | Variants inherit from a primary variant; overrides are highlighted and resettable ([Academy](https://www.framer.com/academy/lessons/component-variants-in-framer)). | Visible, revertible differences. | Variants are whole designs, not independent properties. |
| Plasmic | Combinable variants, base edits propagate, explicit combination variants ([docs](https://docs.plasmic.app/learn/variants/)). | Closest design tool. | No shared structures across components. |
| Code (CVA, Panda, Tailwind Variants, Chakra) | Base + independent variants + defaults + compound variants. | Option-level edits; narrow exceptions. | Overlap order is fragile; no "why"; stale entries go unnoticed. |
| React Spectrum S2 style macro | Nested conditions per property; last match wins. | Combinations without listing them. | Code only. |
| design-data recipes (`packages/design-data-spec/spec/component-visuals.md`) | Values carry `when` conditions; most specific wins; explicit `priority` beats specificity. | Output supports combinations and priority. | No visual authoring. |

Common lesson: **one shared base, options store only their differences,
combinations are rare explicit exceptions, and precedence must be visible.**
No tool models how a component *uses* a shared structure. That is the gap
Studio fills.

## 3. The objects and how they relate

1. **Structure**: shape (layout and size).
2. **Style**: look (color and decoration).
3. **Rule**: when a look applies (appearance rules), or how far a size steps
   along its scale (scale rules).
4. **Vocabulary**: meanings, states, and named conditions built from them.
5. **Component**: an assembly of the above.
6. **Override**: a visible, reasoned, resettable departure (exceptions and
   rule adjustments).

```mermaid
flowchart LR
  ST[Structures<br/>shape] --> C[Component]
  SY[Styles<br/>look] --> RU[Rules<br/>when a look applies]
  RU --> C
  V[Vocabulary<br/>meanings, states, conditions] --> RU
  V --> C
```

```mermaid
flowchart LR
  C[Component] --> A[1. Builds on structures<br/>or another component]
  C --> B[2. Configures them<br/>include, fix, or follow]
  C --> D[3. Declares meanings and states]
  C --> E[4. Fills slots]
  C --> F[5. Adds differences per option]
  C -.-> G[Rarely: named exceptions<br/>and rule adjustments, with reasons]
```

### Definitions

- **Structure.** A reusable layout recipe: elements, spacing, sizing,
  rounding and alignment, plus its own options. It can contain other
  structures. A structure holds **no colors**.
- **Layer.** One piece of a component: a structure use, an element (text,
  icon, visual) or a layout that groups other layers.
- **Slot.** A named place in a structure for one kind of content.
- **Item.** A single-part appearance that generates tokens: a Text or Icon
  element, or a Background, Border, Shadow or Color attribute.
- **Style.** A reusable combination of parts ("Field", "Role background").
  Each part links, per option, to existing tokens; a Style makes no tokens of
  its own.
- **Meaning.** A shared idea a component turns on: selectable, emphasized,
  quiet, disabled, invalid. Meanings use Registry terms, never local labels.
- **Rule.** "When these meanings or states match, this layer gets this style."
  Appearance only.
- **Named condition.** A reusable "when": *icon only* = icon shown AND label
  hidden.
- **Component.** Properties and options, layers, structure settings, declared
  meanings, slot fills, option differences, local details, and rare
  exceptions, Not allowed combinations or rule adjustments. A layer can be
  another component; a component can build on another component.

## 4. Decisions

| # | Decision |
|---|---|
| D1 | An edit made with one option selected belongs to **that option, in every combination**. This is the default way to edit. |
| D2 | Combination-specific edits are **named exceptions** with a reason, listed separately, counted, and flagged when they overlap or can no longer happen. |
| D3 | Reusable **named conditions** (icon only) are first-class. |
| D4 | When two edits change the same thing: **most specific wins; explicit priority breaks ties**, matching the design-data spec. |
| D5 | A component opts out of or adjusts a system rule only **visibly, with a reason**. |
| D6 | A component handles each structure option by **include (optionally a subset), fix, or follow a component property**. Open to additions. |
| D7 | Structures declare layout only; they never hold styles or a functional purpose. **Components pick Styles or items**; each part styles the component's layers of the same kind (background, border and shadow style the container; text styles text layers; icon styles icon layers). |
| D8 | Components **declare meanings**; declaring one attaches the matching rules. |
| D9 | Rule adjustment has three steps (section 7). |
| D10 | The editor is **one persistent workspace, not a wizard**. |
| D11 | Appearance rules never change shape. Only scale rules touch layout, and only on properties a structure opts into. |
| D12 | A layer can be **another component**. |
| D13 | Slot kinds: workflow icon, UI icon, visual, text, component, repeat, open content. |
| D14 | Exposed slots can **limit** what is allowed in them. |
| D15 | Structures can hold **their own conditions**, inherited by every component using them. |
| D16 | Booleans are options with two values. They can drive **any** difference, not just visibility. |
| D17 | A component can **leave a slot open** (no generated data; documented in the spec) or **add its own slots**. |
| D18 | A component can be **built on another component** (Text field builds on Field). |
| D19 | **States** are matched by rules like meanings. Studio's component states supply trigger and built-in precedence. |
| D20 | Meanings and states live in the **Registry**. Named conditions live on the **Rules page** (Design section). |
| D21 | Color modes are handled by styles. A rule matches a mode only when the treatment changes. |
| D22 | Two kinds of rule: **appearance rules** and **scale rules** (density is a structure option driven by a scale rule). |
| D23 | Rule ties are settled by **drag order** on the Rules page; priority numbers are generated, never typed. |
| D24 | Promoting a local detail to shared switches the original with no visible change; other components are only **suggested** to adopt it. |
| D25 | **Exceptions have no hard cap.** Each needs a reason; the header shows the count; above 3 Studio nudges. |
| D26 | **Rules is a design step.** The Design section reads Foundations, Structures, Styles, Rules, Components. The Rules page holds design rules (Generators, Conditions). Rounding and naming rules shape output values, so they live on the **Formatting** page in the Logic section, after Formulas. `rulePresentation.ts` is the single owner of which page shows each rule type. |

### Editor decisions

| # | Decision |
|---|---|
| E1 | First release is **shape first**: layers, properties, structure settings, differences per option, exceptions, Not allowed, visibility. Appearance uses today's Style bindings. Meanings and appearance rules come later. |
| E2 | **Action button first**, then **Number field** (base + accessory structures in a wrapper with the field style). |
| E3 | **SVG drawing** through the WebAssembly renderer. Click targets are plain buttons over scene nodes. No live interactive component yet. |
| E4 | **"Grid"** replaces "Permutations" as the label everywhere. |
| E5 | **One shared floating zoom bar** for the Structure, Style and Component canvases. |
| E6 | **The preview selection is the editing target**: none picked = default; one option = that option everywhere (D1); more = a named exception (D2). |
| E7 | **Left panel**: Details, Layers, Properties, Exceptions, Not allowed. **Right panel**: Preview options at the top, then the selected layer's Layout and Appearance tabs. |
| E8 | **Design view**: one large editable sample plus read-only option rows. **Grid view**: all allowed combinations; blocked cells dimmed and labeled. |
| E9 | No Boolean binding on component layers. |
| E10 | The v1 prototype is deleted; the v3 Draft is deleted at switch-over. |
| E11 | The **Preview** view is reserved for a future full-app preview; components show a blank placeholder. |
| E12 | Header counts reuse the Style/Structure action bar badges. |
| E13 | Component model docs live in `docs/spectrum-studio/docs/`. |

## 5. How a final value is decided

From first to last; later steps win where they apply:

1. Structure default
2. Structure setting the component chose (include, fix, follow), including the structure's own conditions
3. Component default
4. Single-option differences
5. Named exceptions
6. Scale rules (only on properties the structure opts into)
7. Appearance rules (specificity, then priority), including component adjustments

The editor always shows **where a value came from** and **what it beat**.

Output: each layer becomes design-data recipe entries with `when`
conditions. Single-option differences have one condition; exceptions have
several; rule priority maps to `priority`.

## 6. Slots

The structure owns where a slot is and how big it is. The component (or the
structure's own conditions) decides what fills it. The component's Style
decides how it looks. Three questions stay separate: shown or hidden
(structure and component), what fills it (slot fill), how it looks (the
layer's kind, styled by the component's Style and rules).
Exposing a slot creates a component property. Align slot typing with RFC
[#1801](https://github.com/adobe/spectrum-design-data/issues/1801).

## 7. Changing or excluding a rule

1. **Leave the meaning off.** The rule never applies.
2. **Adjust it here.** Pick another rule option, swap the style for this
   layer, or turn it off. A reason is required; it can be reset.
3. **Change it for everyone.** Edit the rule, with an Impact preview.

## 8. The editor

One persistent workspace. Creating and editing use the same screen.

- **Header:** component name, counts for exceptions and rules turned off
  (action bar badges), Changes, Impact, Save.
- **Action bar:** Design / Grid / Preview switch (Preview is a blank
  placeholder), modes and adaptive controls.
- **Left panel, what the component is made of:**
  - Details: name, description, category.
  - Layers: structures, elements and layouts, in a tree. Add a structure or
    element here or with the hover "+" on the canvas.
  - Properties: the component's own and the ones included from structures.
  - Exceptions: named, with reasons and a count.
  - Not allowed: combinations that can't happen.
- **Canvas:**
  - Design view: one large editable sample, with read-only rows of each
    property's options below. Click a row to load it into the sample.
  - Grid view: every allowed combination. Blocked cells are dimmed and name
    the rule. Cells are never edited directly.
  - Floating zoom bar: zoom out, editable %, zoom in, Fit, Full screen.
- **Right panel:**
  - Preview options at the top: option and state switches. They set the
    editing target (E6) and never change saved defaults.
  - Layout and Appearance tabs for the selected layer. Every value shows
    where it came from and has a reset.
- **New component** = the empty state: start from a structure, a component
  or nothing.

## 9. Paper walkthroughs

From general Spectrum 2 knowledge; not yet checked against the data.

| Component | Structure | Choices | Meanings | Finding |
|---|---|---|---|---|
| Action button | Base | Sizes included; rounding default; padding uniform when *icon only* | selectable, emphasized, quiet, disabled | Fits. Hold icon is a local detail. |
| Number field | Base + accessory, in a wrapper with the field style | Size included | invalid, disabled, read-only | Proves combining two structures. |
| Field | Base + styles | Size; trailing UI icon slot | invalid, disabled, read-only | Field is its own component. |
| Text field | Field item + Field | Label position, necessity indicator | invalid, disabled, read-only | Field item is shared with text area and picker. |
| Picker | Field item + Field + popover | Chevron fixed in the trailing slot; popover holds a menu | disabled, invalid | One change updates text field and picker. |
| Menu | List of list items | Selection mode | selectable, disabled | Checkmark comes from the list item's own condition. |
| Radio button | Base + selection control | Size; dot size calculated | selected, emphasized, invalid, disabled | Rules target the control surface. |

## 10. Gaps in the current build

| Area | Today | Direction |
|---|---|---|
| Component editor (`features/components/editorModel.ts`) | Any component, with layers, Structure settings, Style links, exceptions and Not allowed. Structure values and Style colors show in the preview only; Impact does not count editor edits. | Export Structure values and Style-derived relationship rows; count them in Impact. |
| Structure options (`features/structures/variants.ts`) | Two options changing the same thing is a conflict. Booleans control visibility only. | Most specific wins, then priority; booleans drive any difference. |
| Structure ↔ component options | No mapping. | Include, fix, follow. |
| Slots | Untyped elements. | Typed slots (RFC #1801). |
| Rules (`features/logic/model.ts`) | Work on tokens and styles. | Match meanings and states; style layers by kind. |
| Rule pages (`features/logic/rulePresentation.ts`) | Each rule type maps to one page: Rules (generators, conditions) or Formatting (rounding, naming). Saved data is one rule list. | New rule kinds (appearance, scale, named conditions) go on the Rules page; new output-shaping kinds go on Formatting. Add the page in `RULE_SECTIONS`, not in the views. |
| Canvas | Edits happen on selected grid cells. | One editable sample; Grid for review. |

## 11. Designing the model to be changed

1. **One model manifest** describes concepts, fields and invariants.
2. **One owner per concept**, checked statically.
3. **Decision trace**: code and tests carry decision tags (`// D1`, `// E6`);
   a check flags tags pointing at missing decisions.
4. **Reference components** with expected resolved values for every
   combination, so any change shows exactly which outcomes moved.
5. **Versioned data and migrations** for every model change.
6. **A "change the model" skill** with a fixed procedure.

No general-purpose engine.
