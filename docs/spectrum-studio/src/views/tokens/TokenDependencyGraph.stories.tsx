// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { useMemo, useState } from "react";
import {
  buildTokenDependencyGraph,
  tokenReferenceEdges,
  type GraphComponentSource,
  type GraphTokenSource,
} from "../../features/tokens/dependencyGraph";
import {
  TokenDependencyGraph,
  type TokenDependencyGraphProps,
} from "./TokenDependencyGraph";

const tokens: GraphTokenSource[] = [
  { id: "gray-100", name: "gray-100" },
  { id: "background", name: "background-base-color", referenceId: "gray-100" },
  {
    id: "button-bg",
    name: "button-background-color",
    referenceId: "background",
  },
  { id: "card-bg", name: "card-background-color", referenceId: "background" },
  ...Array.from({ length: 30 }, (_, index) => ({
    id: `extra-${index}`,
    name: `extra-alias-${String(index).padStart(2, "0")}`,
    referenceId: "background",
  })),
  { id: "size-100", name: "size-100" },
  { id: "size-200", name: "size-200" },
  ...[
    ["button-height", "size-100"],
    ["button-padding", "size-200"],
  ].map(([id, referenceId]) => ({
    id,
    name: id,
    referenceId,
    owner: { kind: "structure" as const, id: "button", label: "Button" },
  })),
  { id: "blue-800", name: "blue-800" },
  {
    id: "accent-focus",
    name: "accent-background-color-focus",
    referenceId: "blue-800",
    owner: { kind: "style" as const, id: "accent", label: "Accent background" },
    rules: [
      {
        id: "states",
        label: "Interaction states",
        outputId: "focus",
        outputLabel: "Focus",
      },
    ],
  },
];
const components: GraphComponentSource[] = [
  {
    id: "button",
    declaration: { displayName: "Button" },
    assignments: [{ id: "fill", $ref: "button-bg" }],
    structureIds: ["button"],
  },
];
const swatches: Record<string, string> = {
  "gray-100": "rgb(233, 233, 233)",
  background: "rgb(233, 233, 233)",
};

function ControlledGraph(
  args: TokenDependencyGraphProps & { tokenId: string },
) {
  const [focus, setFocus] = useState<{ tokenId?: string; ownerKey?: string }>({
    tokenId: args.tokenId,
  });
  const [expanded, setExpanded] = useState(new Set<string>());
  const graph = useMemo(
    () =>
      buildTokenDependencyGraph({
        ...focus,
        tokens,
        components,
        rowTokenIds: new Map(),
        edges: tokenReferenceEdges([]),
        expanded,
      }),
    [focus, expanded],
  );
  return (
    <TokenDependencyGraph
      {...args}
      graph={args.status ? undefined : graph}
      swatchFor={(id) => swatches[id]}
      onSelectToken={(id) => {
        setFocus({ tokenId: id });
        setExpanded(new Set());
        args.onSelectToken(id);
      }}
      onSelectOwner={(id) => {
        setFocus({ ownerKey: id });
        setExpanded(new Set());
        args.onSelectOwner(id);
      }}
      onExpandColumn={(id) => {
        setExpanded((current) => new Set([...current, id]));
        args.onExpandColumn(id);
      }}
    />
  );
}

const meta = {
  title: "Views/Token dependency graph",
  component: ControlledGraph,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", minHeight: 480, display: "flex" }}>
        <Story />
      </div>
    ),
  ],
  args: {
    tokenId: "background",
    onSelectToken: fn(),
    onOpenComponent: fn(),
    onOpenToken: fn(),
    onExpandColumn: fn(),
    onSelectOwner: fn(),
    onOpenOwner: fn(),
  },
} satisfies Meta<typeof ControlledGraph>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", {
        name: "background-base-color, selected token",
      }),
    ).toHaveAttribute("aria-current", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: /^Show \d+ more$/ }),
    );
    await expect(args.onExpandColumn).toHaveBeenCalled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Select gray-100" }),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "gray-100, selected token" }),
      ).toBeVisible(),
    );
    await expect(args.onSelectToken).toHaveBeenCalledWith("gray-100");
    canvasElement.dataset.playComplete = "true";
  },
};

export const ComponentUsage: Story = {
  args: { tokenId: "button-bg" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Button, component. Show token usage",
      }),
    );
    await expect(args.onOpenComponent).toHaveBeenCalledWith("button");
    await userEvent.click(canvas.getByRole("button", { name: /^Open / }));
    await expect(args.onOpenToken).toHaveBeenCalledWith("button-bg");
    canvasElement.dataset.playComplete = "true";
  },
};

export const CreatedByStructure: Story = {
  args: { tokenId: "button-height" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const owner = await canvas.findByRole("button", {
      name: "Button, Structure that creates 2 tokens",
    });
    await expect(
      canvas.queryByRole("button", { name: "Select button-padding" }),
    ).toBeNull();
    await userEvent.click(owner);
    await expect(args.onSelectOwner).toHaveBeenCalledWith("structure:button");
    // Centering the Structure shows every token it creates.
    await waitFor(() =>
      expect(
        canvas.getByRole("button", {
          name: "Button, Structure that creates 2 tokens, selected",
        }),
      ).toHaveAttribute("aria-current", "true"),
    );
    await expect(
      canvas.getByRole("button", { name: "Select button-padding" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Open Structure Button" }),
    );
    await expect(args.onOpenOwner).toHaveBeenCalledWith("structure:button");
    await expect(args.onOpenToken).not.toHaveBeenCalled();
    canvasElement.dataset.playComplete = "true";
  },
};

export const ShapedByRule: Story = {
  args: { tokenId: "accent-focus" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const rule = await canvas.findByRole("button", {
      name: "Interaction states rule, Focus, shapes 1 token",
    });
    await userEvent.click(rule);
    await expect(args.onSelectOwner).toHaveBeenCalledWith("rule:states");
    await waitFor(() =>
      expect(
        canvas.getByRole("button", {
          name: "Interaction states rule, shapes 1 token, selected",
        }),
      ).toHaveAttribute("aria-current", "true"),
    );
    canvasElement.dataset.playComplete = "true";
  },
};

export const Loading: Story = { args: { status: { kind: "loading" } } };
export const Unavailable: Story = {
  args: {
    status: { kind: "error", message: "Token usage could not be loaded." },
  },
};
