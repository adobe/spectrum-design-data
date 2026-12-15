// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import { FoundationView } from "./FoundationView";

function Fixture({ id, title }: { id: string; title: string }) {
  const [store] = useState(() => createStore());
  return (
    <Provider store={store}>
      <div style={{ width: "100%", height: 900, overflow: "auto" }}>
        <FoundationView
          id={id}
          header={null}
          title={title}
          description={`${title} description`}
          onNavigate={() => {}}
        />
      </div>
    </Provider>
  );
}

const meta = {
  title: "Views/Foundation view mode",
  component: Fixture,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Fixture>;
export default meta;
type Story = StoryObj<typeof meta>;

const headings = async (canvasElement: HTMLElement, names: string[]) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByRole("heading", { level: 1 })).toBeVisible();
  for (const name of names)
    await expect(
      await canvas.findByRole("heading", { level: 2, name }),
    ).toBeInTheDocument();
  // Each section is listed in "On this page".
  const toc = within(canvas.getByRole("navigation", { name: "On this page" }));
  for (const name of names)
    await expect(toc.getByRole("link", { name })).toBeInTheDocument();
};

export const Color: Story = {
  args: { id: "colors", title: "Color" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, ["Palette"]);
    // Palette and Data vis share one page, switched above the sections.
    await userEvent.click(canvas.getByRole("radio", { name: "Data vis" }));
    await waitFor(() =>
      expect(
        canvas.queryByRole("heading", { level: 2, name: "Palette" }),
      ).toBeNull(),
    );
    await userEvent.click(canvas.getByRole("radio", { name: "Palette" }));
    canvasElement.dataset.playComplete = "true";
  },
};

export const Opacity: Story = {
  args: { id: "opacity", title: "Opacity" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, ["Overview"]);
    const checker = canvas.getByRole("radio", { name: "Checkerboard" });
    await userEvent.click(checker);
    await expect(checker).toBeChecked();
    canvasElement.dataset.playComplete = "true";
  },
};

export const Typography: Story = {
  args: { id: "typography", title: "Typography" },
  play: async ({ canvasElement }) => {
    await headings(canvasElement, [
      "How it works",
      "Font families",
      "Type scale",
    ]);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Icons: Story = {
  args: { id: "icons", title: "Iconography" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, ["How it works", "Icons with text"]);
    // The full icon browser from Edit mode stays available.
    await expect(
      canvas.getAllByRole("searchbox", { name: "Filter icons" }).length,
    ).toBeGreaterThan(0);
    // The demo label follows what the reader types.
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Label" }),
      "Save",
    );
    await waitFor(() =>
      expect(canvas.getAllByText("Save").length).toBeGreaterThan(1),
    );
    canvasElement.dataset.playComplete = "true";
  },
};

export const Spacing: Story = {
  args: { id: "spacing", title: "Spacing" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, [
      "How it works",
      "Spacing scale",
      "Spacing between items",
    ]);
    // The growth chart is drawn from the generated values and the formula line.
    const chart = canvas.getByRole("img", { name: /^Spacing.* values from / });
    await expect(chart.querySelectorAll("rect").length).toBeGreaterThan(2);
    await expect(chart.querySelector("polyline")).not.toBeNull();
    // The formula, its parameters and a worked example sit behind a disclosure.
    await userEvent.click(
      canvas.getAllByRole("button", { name: "Show the formula" })[0],
    );
    await expect(
      await canvas.findAllByRole("button", { name: /Worked example/ }),
    ).not.toHaveLength(0);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Size: Story = {
  args: { id: "size", title: "Size" },
  play: async ({ canvasElement }) => {
    await headings(canvasElement, ["How it works", "Full size scale"]);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Radius: Story = {
  args: { id: "radius", title: "Radius" },
  play: async ({ canvasElement }) => {
    await headings(canvasElement, [
      "How it works",
      "Radius scale",
      "On controls",
    ]);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Elevation: Story = {
  args: { id: "elevation", title: "Elevation" },
  play: async ({ canvasElement }) => {
    await headings(canvasElement, [
      "How it works",
      "Elevation levels",
      "Values",
    ]);
    canvasElement.dataset.playComplete = "true";
  },
};

export const ComingSoon: Story = {
  name: "Foundation without a View mode page",
  args: { id: "unknown", title: "Unknown" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Coming soon")).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};

export const Narrow: Story = {
  name: "Narrow view",
  args: { id: "spacing", title: "Spacing" },
  parameters: { viewport: { defaultViewport: "narrow" } },
};
