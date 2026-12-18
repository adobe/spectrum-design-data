// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, waitFor, within } from "@storybook/test";
import { Button } from "@react-spectrum/s2";
import { SystemLoader } from "./SystemLoader";

const meta = {
  title: "Components/System loader",
  component: SystemLoader,
  parameters: { layout: "padded" },
  args: { label: "Loading tokens" },
  render: (args) => (
    <div
      style={{
        display: "flex",
        height: args.variant === "dialog" ? undefined : 480,
        width: args.variant === "dialog" ? 440 : undefined,
      }}
    >
      <SystemLoader {...args} />
    </div>
  ),
} satisfies Meta<typeof SystemLoader>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Page: Story = {
  play: async ({ canvasElement }) => {
    const loader = await within(canvasElement).findByRole("status", {
      name: "Loading tokens",
    });
    await waitFor(
      () =>
        expect(
          loader.querySelectorAll(".systemLoaderNode").length,
        ).toBeGreaterThan(0),
      { timeout: 3000 },
    );
    canvasElement.dataset.playComplete = "true";
  },
};

export const Dialog: Story = {
  args: { variant: "dialog", label: "Loading token details" },
};

export const DarkPage: Story = {
  globals: { colorScheme: "dark" },
};

/** Freezes the page for three seconds, like a slow token load, to show the loader keeps playing. */
export const WhileThePageIsBusy: Story = {
  args: { variant: "dialog", label: "Loading token details" },
  render: (args) => (
    <div style={{ display: "grid", gap: 16, width: 440 }}>
      <Button
        variant="secondary"
        onPress={() => {
          const until = performance.now() + 3000;
          while (performance.now() < until);
        }}
      >
        Freeze the page for 3 seconds
      </Button>
      <SystemLoader {...args} />
    </div>
  ),
};
