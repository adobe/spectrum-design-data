// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { Button } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ConditionalRule } from "../../features/logic/model";
import type { StyleRow } from "../../features/styles/generation";
import { StyleRuleDialog, type StyleRuleDialogProps } from "./StyleRuleDialog";

const surfaceStyles = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "layer-1",
  minHeight: "[100vh]",
  padding: 16,
});
const rule: ConditionalRule = {
  id: "c0000000-0000-4000-8000-000000000101",
  type: "conditional",
  name: "Interaction states",
  description: "",
  when: { id: "when", kind: "group", operator: "and", children: [] },
  branches: [],
  otherwise: { offset: 0 },
  outputs: [
    { id: "hover", classification: { interaction: "hover" } },
    { id: "down", classification: { interaction: "down" } },
  ],
};
const row = (outputId: string, value: string) =>
  ({
    conceptId: `accent-background-${outputId}`,
    name: `accent-background-color-${outputId}`,
    outputId,
    value,
    unit: "",
    token: { uuid: outputId, name: {}, value },
  }) as unknown as StyleRow;
const preview: StyleRuleDialogProps["preview"] = (draft) => ({
  rows: draft.outputIds.map((id) =>
    row(id, id === "hover" ? "#274dea" : "#1d3ecf"),
  ),
  issues: [],
});
const meta = {
  title: "Panels/Style interaction rule",
  component: StyleRuleDialog,
  args: {
    rules: [rule],
    trigger: <Button variant="secondary">Add interaction rule</Button>,
    outputLabel: (output) => String(output.classification.interaction),
    preview,
    onApply: fn(),
  },
  decorators: [
    (Story) => (
      <div className={surfaceStyles}>
        <Story />
      </div>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StyleRuleDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("button", { name: "Add interaction rule" }),
    );
    const element = await body.findByRole("dialog");
    await waitFor(() => expect(element).toBeVisible());
    const dialog = within(element);
    await expect(
      dialog.getByText("accent-background-color-hover"),
    ).toBeVisible();
    await userEvent.click(dialog.getByRole("checkbox", { name: "down" }));
    await waitFor(() =>
      expect(
        dialog.queryByText("accent-background-color-down"),
      ).not.toBeInTheDocument(),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));
    await expect(args.onApply).toHaveBeenCalledWith({
      ruleId: rule.id,
      outputIds: ["hover"],
    });
    canvasElement.dataset.playComplete = "true";
  },
};
export const NoRules: Story = { args: { rules: [] } };
export const NoGeneratedTokens: Story = {
  args: { preview: () => ({ rows: [], issues: [] }) },
};
export const PreviewIssue: Story = {
  args: {
    preview: () => ({
      rows: [],
      issues: ["Interaction offsets require a scale reference."],
    }),
  },
};
export const ApplyError: Story = {
  render: (args) => (
    <StyleRuleDialog
      {...args}
      onApply={(draft) => {
        args.onApply(draft);
        throw new Error("This rule is no longer available.");
      }}
    />
  ),
};
export const Dark: Story = { globals: { colorScheme: "dark" } };
