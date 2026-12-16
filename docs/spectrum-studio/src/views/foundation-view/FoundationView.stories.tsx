// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import { NotificationProvider } from "../../components/notifications/NotificationProvider";
import { FoundationView } from "./FoundationView";
import { RelatedPages } from "./parts";

function Fixture({
  id,
  title,
  related,
}: {
  id: string;
  title: string;
  /** Draws these foundations' overview cards instead of a page. */
  related?: string[];
}) {
  const [store] = useState(() => createStore());
  return (
    <Provider store={store}>
      <NotificationProvider>
        <div style={{ width: "100%", height: 900, overflow: "auto" }}>
          {related ? (
            <RelatedPages ids={related} onNavigate={() => {}} />
          ) : (
            <FoundationView
              id={id}
              header={null}
              title={title}
              description={`${title} description`}
              onNavigate={() => {}}
            />
          )}
        </div>
      </NotificationProvider>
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

// Each named "How <scale> works" heading sits directly before its scale.
const expectPairedScales = async (canvasElement: HTMLElement) => {
  const order = [...canvasElement.querySelectorAll<HTMLElement>("h2")].map(
    (heading) => heading.textContent ?? "",
  );
  const how = order.filter((name) => /^How .+ works?$/.test(name));
  await expect(how.length).toBeGreaterThan(0);
  for (const name of how) {
    if (name === "How it works") continue;
    const subject = name.replace(/^How /, "").replace(/ works?$/, "");
    await expect(order[order.indexOf(name) + 1]).toBe(subject);
  }
};

// A scale item opens the Tokens page's details dialog for its token, then closes it.
const openToken = async (
  canvasElement: HTMLElement,
  control: HTMLElement,
  name: string,
) => {
  await userEvent.click(control);
  const body = within(canvasElement.ownerDocument.body);
  const dialog = await body.findByRole("dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  await expect(
    await within(dialog).findByRole("heading", { name }),
  ).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
};

// Every row uses the Tokens page's preview of the given kind.
const expectPreviewKind = async (table: HTMLElement, kind: string) => {
  const rows = within(table).getAllByRole("row").slice(1);
  const previews = table.querySelectorAll(`[data-value-preview="${kind}"]`);
  await expect(previews).toHaveLength(rows.length);
};

export const Color: Story = {
  args: { id: "colors", title: "Color" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, ["Palette"]);
    // A selected swatch opens the same token details dialog as the Tokens page.
    const swatch = canvasElement.querySelector<HTMLElement>(".fvSwatch")!;
    await userEvent.click(swatch);
    // Selection is drawn like S2's ColorSwatchPicker: a dark border with a light ring inside it.
    await expect(swatch).toHaveAttribute("aria-pressed", "true");
    const ring = getComputedStyle(
      swatch.querySelector(':scope > [aria-hidden="true"]')!,
    );
    await expect([
      ring.borderTopWidth,
      ring.borderTopStyle,
      ring.outlineWidth,
      ring.outlineStyle,
      ring.outlineOffset,
    ]).toEqual(["2px", "solid", "2px", "solid", "-4px"]);
    await expect(ring.borderTopColor).not.toBe(ring.outlineColor);
    await userEvent.click(
      await canvas.findByRole("button", { name: "View details" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await userEvent.click(swatch);
    await expect(swatch).toHaveAttribute("aria-pressed", "false");
    await expect(swatch.querySelector('[aria-hidden="true"]')).toBeNull();
    // Palette and Data vis share one page, switched by tabs above the sections.
    await userEvent.click(canvas.getByRole("tab", { name: "Data vis" }));
    await waitFor(() =>
      expect(
        canvas.queryByRole("heading", { level: 2, name: "Palette" }),
      ).toBeNull(),
    );
    await userEvent.click(canvas.getByRole("tab", { name: "Palette" }));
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
    // Each type row's font-size name and line-height value open their own tokens.
    const row = canvasElement.querySelector<HTMLElement>(".fvTypeRow")!;
    const [fontSize, lineHeight] = within(row).getAllByRole("button");
    await expect(fontSize).toHaveTextContent(/^[a-z]+(-[a-z]+)*-\d+$/);
    // Token names use the shared pill (TokenNameTag), as in the token picker.
    await expect(fontSize!.querySelector(".tokenNameTag")).not.toBeNull();
    await openToken(canvasElement, fontSize!, fontSize!.textContent!);
    const lineHeightName = lineHeight!
      .getAttribute("aria-label")!
      .split(",")[0]!;
    await expect(lineHeightName).not.toBe(fontSize!.textContent);
    await openToken(canvasElement, lineHeight!, lineHeightName);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Icons: Story = {
  args: { id: "icons", title: "Iconography" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Each scale's "How it works" sits directly before that scale; names come from the Registry.
    await headings(canvasElement, [
      "How workflow icons work",
      "workflow icons",
      "How ui icons work",
      "ui icons",
      "Icons with text",
    ]);
    const order = [...canvasElement.querySelectorAll<HTMLElement>("h2")].map(
      (heading) => heading.textContent,
    );
    await expect(order.indexOf("workflow icons")).toBe(
      order.indexOf("How workflow icons work") + 1,
    );
    // Workflow sizes are labeled with their token names, which open the token details.
    const sizes = canvas.getAllByRole("list", { name: /sizes$/ })[0]!;
    const step = within(sizes).getAllByRole("listitem")[0]!;
    const token = within(step).getByRole("button");
    await expect(token.textContent).toMatch(/[a-z]+-\d+$/);
    await openToken(canvasElement, token, token.textContent!);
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
    // The scale picker swaps which icon sizes sit next to the text.
    const textRows = () => canvasElement.querySelectorAll(".fvIconTextRow");
    const workflowRows = textRows().length;
    const scalePicker = canvas.getByRole("button", { name: /Icon scale/ });
    await expect(scalePicker.textContent).toContain("Workflow icons");
    await userEvent.click(scalePicker);
    const options = await within(document.body).findAllByRole("option");
    await expect(options.map((option) => option.textContent)).toEqual([
      "Workflow icons",
      "Ui icons",
    ]);
    await userEvent.click(
      await within(document.body).findByRole("option", { name: "Ui icons" }),
    );
    await waitFor(() => expect(textRows().length).not.toBe(workflowRows));
    await expect(textRows().length).toBeGreaterThan(0);
    const body = within(canvasElement.ownerDocument.body);
    const textSection = canvas
      .getByRole("heading", { name: "Icons with text" })
      .closest<HTMLElement>("section")!;
    const chooseSample = async (container: HTMLElement, name: string) => {
      const picker = within(container).getByRole("combobox", {
        name: "Sample icon",
      });
      await userEvent.click(picker);
      await userEvent.clear(picker);
      await userEvent.type(picker, name, { skipClick: true });
      await expect(picker).toHaveValue(name);
      await userEvent.click(await body.findByRole("option", { name }));
    };
    const expectSample = async (container: Element, name: string) => {
      await waitFor(() => {
        const samples = container.querySelectorAll("[data-icon-name]");
        expect(samples.length).toBeGreaterThan(0);
        for (const sample of samples)
          expect(sample).toHaveAttribute("data-icon-name", name);
      });
    };
    const workflowRamp = canvas.getByRole("list", {
      name: /^workflow icons sizes$/i,
    });
    const uiRamp = canvas.getByRole("list", { name: /^ui icons sizes$/i });
    const workflowChart = canvas.getByRole("img", {
      name: /^Workflow icons values from /i,
    });
    const uiChart = canvas.getByRole("img", {
      name: /^Ui icons values from /i,
    });
    await chooseSample(textSection, "Chevron Down");
    await expectSample(textSection, "ChevronDown");
    await expectSample(uiRamp, "ChevronDown");
    await expectSample(uiChart, "ChevronDown");
    await expectSample(workflowRamp, "Home");
    await expectSample(workflowChart, "Home");

    await chooseSample(workflowRamp.closest<HTMLElement>("section")!, "Star");
    await expectSample(workflowRamp, "Star");
    await expectSample(workflowChart, "Star");
    await expectSample(uiRamp, "ChevronDown");
    await expectSample(uiChart, "ChevronDown");
    await expectSample(textSection, "ChevronDown");

    await userEvent.click(scalePicker);
    await userEvent.click(
      await body.findByRole("option", { name: "Workflow icons" }),
    );
    await expectSample(textSection, "Star");
    await userEvent.click(scalePicker);
    await userEvent.click(
      await body.findByRole("option", { name: "Ui icons" }),
    );
    await expectSample(textSection, "ChevronDown");
    canvasElement.dataset.playComplete = "true";
  },
};

export const Spacing: Story = {
  args: { id: "spacing", title: "Spacing" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headings(canvasElement, [
      "How spacing scale works",
      "spacing scale",
      "Spacing between items",
    ]);
    await expectPairedScales(canvasElement);
    // The growth chart is drawn from the generated values and the formula line.
    const chart = canvas.getAllByRole("img", {
      name: /^Spacing.* values from /i,
    })[0];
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
    await expectPairedScales(canvasElement);
    // Tables match the Tokens page and open the same token details dialog.
    const body = within(canvasElement.ownerDocument.body);
    const table = within(canvasElement).getAllByRole("grid")[0];
    await expectPreviewKind(table, "block");
    await expect(
      within(table).getByRole("columnheader", { name: "Release status" }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(table).getAllByRole("button", { name: /^Open / })[0],
    );
    const dialog = await body.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    canvasElement.dataset.playComplete = "true";
  },
};

export const Radius: Story = {
  args: { id: "radius", title: "Radius" },
  play: async ({ canvasElement }) => {
    await headings(canvasElement, ["Radius scale", "On controls"]);
    // Each scale tile opens its token's details.
    const tile =
      canvasElement.querySelector<HTMLElement>(".viewModeTokenLink")!;
    const name = tile.querySelector(".tokenNameTag")!.textContent!;
    await openToken(canvasElement, tile, name);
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
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Unknown" }),
    ).toBeVisible();
    await expect(canvas.getByText("Coming soon")).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};

export const OverviewCards: Story = {
  name: "Overview cards",
  args: { id: "", title: "", related: ["typography", "icons"] },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findAllByRole("button"),
    ).toHaveLength(2);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Narrow: Story = {
  name: "Narrow view",
  args: { id: "spacing", title: "Spacing" },
  parameters: { viewport: { defaultViewport: "narrow" } },
};
