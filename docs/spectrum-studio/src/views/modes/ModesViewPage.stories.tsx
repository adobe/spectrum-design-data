// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import { createStore, Provider, useAtomValue } from "jotai";
import { useState } from "react";
import { modeSetsAtom } from "../../features/modes/state";
import { ModesViewPage } from "./ModesViewPage";

function ShippedModes({ empty }: { empty?: boolean }) {
  const modeSets = useAtomValue(modeSetsAtom);
  return <ModesViewPage modeSets={empty ? [] : modeSets} />;
}

/** Draws the page from the shipped mode sets, or with none. */
function Fixture({ empty }: { empty?: boolean }) {
  const [store] = useState(createStore);
  return (
    <Provider store={store}>
      <div
        style={{
          height: 900,
          display: "flex",
          flexDirection: "column",
          padding: 24,
          boxSizing: "border-box",
        }}
      >
        <ShippedModes empty={empty} />
      </div>
    </Provider>
  );
}

const meta = {
  title: "Views/Modes view mode",
  component: Fixture,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Fixture>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toc = within(
      canvas.getByRole("navigation", { name: "On this page" }),
    );
    for (const name of ["Color scheme", "Light", "Dark", "Wireframe"])
      await expect(toc.getByRole("link", { name })).toBeInTheDocument();
    const colorScheme = within(
      canvas.getByRole("region", { name: "Color scheme" }),
    );
    await expect(
      colorScheme.getByRole("list", {
        name: "Foundations Color scheme affects",
      }),
    ).toHaveTextContent("Color");
    // The default mode is labeled; the others say what they change from it.
    const light = within(colorScheme.getByRole("region", { name: "Light" }));
    await expect(light.getByText("Default")).toBeVisible();
    const dark = within(colorScheme.getByRole("region", { name: "Dark" }));
    await expect(dark.queryByText("Default")).toBeNull();
    await expect(dark.getByText(/^Changes Color from/)).toBeVisible();
    await expect(
      dark.getByRole("list", { name: "What Dark changes" }),
    ).toHaveTextContent(/^Sets background lightness to/);
    await expect(
      light.getByRole("list", { name: "Light starting values" }),
    ).toHaveTextContent(/Background lightness is/);
    // Modes hidden from the preview switcher still have their own section,
    // and list only what differs from the default mode.
    const wireframe = within(
      colorScheme.getByRole("region", { name: "Wireframe" }),
    );
    const wireframeChanges = wireframe.getByRole("list", {
      name: "What Wireframe changes",
    });
    await expect(wireframeChanges).toHaveTextContent(
      /Builds every color scale from one color/,
    );
    await expect(wireframeChanges).not.toHaveTextContent(/background/i);
    canvasElement.dataset.playComplete = "true";
  },
};

export const BlankDescriptions: Story = {
  name: "Blank descriptions",
  play: async ({ canvasElement }) => {
    // Scale has no authored description, so its summary comes from its data.
    const scale = within(
      within(canvasElement).getByRole("region", { name: "scale" }),
    );
    await expect(scale.getByText(/^Changes .+\.$/)).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};

export const Empty: Story = {
  args: { empty: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No mode sets yet."),
    ).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};
