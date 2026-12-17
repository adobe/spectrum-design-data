// Copyright 2026 Adobe. All rights reserved.
import type * as Wasm from "@adobe/design-data-wasm/web";
import modes from "../../../../../packages/design-data/mode-sets/color-scheme.json";
import scale from "../../../../../packages/design-data/mode-sets/scale.json";
import contrast from "../../../../../packages/design-data/mode-sets/contrast.json";
import ui from "../../../../../packages/design-data/icons/ui.json";
import workflow from "../../../../../packages/design-data/icons/workflow.json";
import { visualObject, type ComponentVisualSample } from "./visualProjection";
import type { JsonObject } from "./model";
import type { PrimitiveReference } from "../tokens/primitiveReferences";

export interface ComponentVisualRender extends Omit<
  ComponentVisualSample,
  "recipe"
> {
  svg: string;
  nodes: JsonObject[];
  measurements: JsonObject[];
  diagnostics: string[];
}
export interface ComponentVisualRenderInput {
  samples: ComponentVisualSample[];
  references: readonly PrimitiveReference[];
  mode: Record<string, string>;
  label: string;
  states: string[];
  icon?: string;
  /**
   * Design-data declarations to load. The first is the component drawn; the
   * rest are components its layers reference (a number field uses field
   * parts).
   */
  components: JsonObject[];
}

/** Preview-only identity for a Studio value injected into the render dataset. */
export const componentVisualTokenId = (id: string) => `studio-preview/${id}`;

type RenderDataset = Pick<Wasm.Dataset, "renderScene" | "renderSvg" | "free">;
interface ComponentRendererModule {
  Dataset: {
    embedded(): {
      query(query: string): { uuid?: string; raw: unknown }[];
      componentRelationships(component: string): unknown[];
      free(): void;
    };
    fromSource(
      input: Parameters<typeof Wasm.Dataset.fromSource>[0],
    ): RenderDataset;
  };
}
const initializeRenderer = async () =>
  (await import("../design-data/wasmResolution")).loadWasm();
export function createComponentVisualRenderer(
  initialize: () => Promise<{
    module: ComponentRendererModule;
  }> = initializeRenderer,
) {
  let baseline: { uuid?: string; raw: unknown }[] | undefined;
  const relationships = new Map<string, unknown[]>();
  let dataset: RenderDataset | undefined;
  let key: string | undefined;
  return {
    async render(
      input: ComponentVisualRenderInput,
    ): Promise<ComponentVisualRender[]> {
      const { module } = await initialize();
      const components = input.components;
      if (!components.length) throw new Error("Choose a component to render.");
      const names = components.map((declaration) => {
        if (typeof declaration.name !== "string" || !declaration.name)
          throw new Error("A component to render has no name.");
        return declaration.name;
      });
      const missing = names.filter((name) => !relationships.has(name));
      if (!baseline || missing.length) {
        const embedded = module.Dataset.embedded();
        try {
          baseline ??= embedded.query("");
          for (const name of missing)
            relationships.set(name, embedded.componentRelationships(name));
        } finally {
          embedded.free();
        }
      }
      const used = new Set(
        input.samples.flatMap((sample) => Object.values(sample.sources).flat()),
      );
      const tokens = input.references
        .filter((reference) => !reference.error && used.has(reference.id))
        .map((reference) => ({
          uuid: componentVisualTokenId(reference.id),
          name: { property: reference.family },
          value: reference.value,
        }));
      const nextKey = JSON.stringify([tokens, components]);
      if (!dataset || key !== nextKey) {
        const all = new Map(
          baseline.map((token) => {
            if (!token.uuid)
              throw new Error(
                "The renderer returned a token without an identity.",
              );
            return [token.uuid, visualObject(token.raw)] as const;
          }),
        );
        for (const token of tokens) all.set(token.uuid, token);
        const next = module.Dataset.fromSource({
          tokens: [...all.values()],
          modeSets: [modes, scale, contrast],
          components,
          relationships: names.flatMap(
            (name) => relationships.get(name)!,
          ) as Record<string, unknown>[],
          icons: [ui, workflow],
        });
        dataset?.free();
        dataset = next;
        key = nextKey;
      }
      const active = dataset;
      if (
        input.icon &&
        input.icon !== "none" &&
        !Object.hasOwn(workflow.icons, input.icon)
      )
        throw new Error("The selected preview icon is unavailable.");
      const mode = { ...input.mode };
      const modeIssues = [modes, scale, contrast].flatMap((axis) => {
        const selected = mode[axis.name];
        const names = (axis.modes as (string | { name: string })[]).map(
          (item) => (typeof item === "string" ? item : item.name),
        );
        if (selected === undefined || names.includes(selected)) return [];
        mode[axis.name] = axis.default;
        return [
          `Repository ${axis.name} values do not support "${selected}"; unbound fields use "${axis.default}". Studio-bound values retain the selected mode.`,
        ];
      });
      return input.samples.map(({ recipe, states, ...sample }) => {
        const request = {
          component: names[0],
          size: sample.size,
          options: sample.options,
          mode,
          label: input.label,
          states: states.length ? states : input.states,
          ...(input.icon && {
            icon:
              input.icon === "none"
                ? "none"
                : { set: workflow.set, name: input.icon },
          }),
        };
        const scene = visualObject(
          JSON.parse(active.renderScene(recipe, request)),
        );
        const nodes = scene.nodes,
          measurements = scene.measurements,
          diagnostics = scene.diagnostics;
        if (
          !Array.isArray(nodes) ||
          !Array.isArray(measurements) ||
          !Array.isArray(diagnostics) ||
          !diagnostics.every((entry) => typeof entry === "string")
        )
          throw new Error("The component renderer returned an invalid scene.");
        return {
          ...sample,
          states,
          nodes: nodes.map(visualObject),
          measurements: measurements.map(visualObject),
          diagnostics: [...sample.issues, ...modeIssues, ...diagnostics],
          svg: active.renderSvg(recipe, request),
        };
      });
    },
    dispose() {
      dataset?.free();
      dataset = undefined;
      key = undefined;
      baseline = undefined;
      relationships.clear();
    },
  };
}
