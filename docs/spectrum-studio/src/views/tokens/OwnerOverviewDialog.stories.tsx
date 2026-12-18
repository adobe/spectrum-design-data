// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { DialogContainer } from "@react-spectrum/s2";
import { expect, fn, userEvent, within } from "@storybook/test";
import { OwnerOverviewDialog, RuleOverviewDialog } from "./OwnerOverviewDialog";

const meta = {
  title: "Views/Token dependency graph/Owner overview",
  component: OwnerOverviewDialog,
  render: (args) => (
    <DialogContainer onDismiss={() => {}}>
      <OwnerOverviewDialog {...args} />
    </DialogContainer>
  ),
  args: {
    owner: { kind: "structure", id: "button", label: "Button" },
    description: "Height and padding shared by button-like components.",
    inputs: [
      { id: "size-100", name: "size-100" },
      { id: "size-200", name: "size-200" },
    ],
    created: [
      { id: "button-height", name: "button-height" },
      { id: "button-padding", name: "button-padding" },
    ],
    components: [
      { id: "action-button", label: "Action button", places: true },
      { id: "picker", label: "Picker", places: false },
    ],
    editorLabel: "Open in Structures",
    onOpenEditor: fn(),
  },
} satisfies Meta<typeof OwnerOverviewDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Structure: Story = {
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", {
      name: "Structure: Button",
    });
    const scope = within(dialog);
    await expect(
      scope.getByRole("region", { name: "Reads from" }),
    ).toHaveTextContent("size-100");
    await expect(
      scope.getByRole("region", { name: "Creates" }),
    ).toHaveTextContent("button-padding");
    await expect(
      scope.getByText("Action button (places this Structure)"),
    ).toBeVisible();
    await userEvent.click(
      scope.getByRole("button", { name: "Open in Structures" }),
    );
    await expect(args.onOpenEditor).toHaveBeenCalled();
    canvasElement.dataset.playComplete = "true";
  },
};

export const ColorRoleWithoutEditor: Story = {
  args: {
    owner: { kind: "color-role", id: "role", label: "Accent" },
    description: undefined,
    inputs: [],
    created: [],
    components: [],
    editorLabel: "Open in Appearance",
    onOpenEditor: undefined,
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", {
      name: "Color role: Accent",
    });
    await expect(
      within(dialog).getByText("No components use this color role yet."),
    ).toBeVisible();
    await expect(
      within(dialog).queryByRole("button", { name: "Open in Appearance" }),
    ).toBeNull();
    canvasElement.dataset.playComplete = "true";
  },
};

export const Rule: StoryObj<typeof RuleOverviewDialog> = {
  render: (args) => (
    <DialogContainer onDismiss={() => {}}>
      <RuleOverviewDialog {...args} />
    </DialogContainer>
  ),
  args: {
    label: "Interaction states",
    description: "Picks the color step each interaction state uses.",
    usedBy: ["Styles › Accent background"],
    shaped: [{ id: "accent-focus", name: "accent-background-color-focus" }],
    onOpenEditor: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", {
      name: "Rule: Interaction states",
    });
    const scope = within(dialog);
    await expect(
      scope.getByRole("region", { name: "Applied by" }),
    ).toHaveTextContent("Accent background");
    await expect(
      scope.getByRole("region", { name: "Shapes" }),
    ).toHaveTextContent("accent-background-color-focus");
    await userEvent.click(scope.getByRole("button", { name: "Open in Rules" }));
    await expect(args.onOpenEditor).toHaveBeenCalled();
    canvasElement.dataset.playComplete = "true";
  },
};
