// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import { StructureLoader } from "./StructureLoader";

const meta = {
  title: "Components/Structure loader",
  component: StructureLoader,
  parameters: { layout: "padded" },
  args: { kind: "base", label: "Drawing Action button" },
  render: (args) => (
    <div style={{ position: "relative", height: 340, maxWidth: 760 }}>
      <StructureLoader {...args} />
    </div>
  ),
} satisfies Meta<typeof StructureLoader>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Base: Story = {
  play: async ({ canvasElement }) => {
    const loader = await within(canvasElement).findByRole("status", {
      name: "Drawing Action button",
    });
    await expect(loader.dataset.kind).toBe("base");
    await expect(
      loader.querySelectorAll(".structureLoaderLine").length,
    ).toBeGreaterThan(0);
    canvasElement.dataset.playComplete = "true";
  },
};

export const List: Story = {
  args: { kind: "list", label: "Drawing Menu" },
};

export const DarkList: Story = {
  args: { kind: "list", label: "Drawing Menu" },
  globals: { colorScheme: "dark" },
};
