// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { Provider, createStore, useAtomValue } from "jotai";
import { useState } from "react";
import { NotificationProvider } from "../../components/notifications/NotificationProvider";
import { componentsDocumentAtom } from "../../features/components/documentState";
import { ComponentViewPage } from "./ComponentViewPage";

function Page() {
  const component = useAtomValue(componentsDocumentAtom).components.find(
    (entry) => entry.declaration.name === "action-button",
  );
  return component ? (
    <ComponentViewPage
      component={component}
      header={<span>Components / Action button</span>}
    />
  ) : null;
}

function Example() {
  const [store] = useState(() => createStore());
  return (
    <Provider store={store}>
      <NotificationProvider>
        <div
          style={{ height: "100vh", display: "flex", flexDirection: "column" }}
        >
          <Page />
        </div>
      </NotificationProvider>
    </Provider>
  );
}

const meta = {
  title: "Views/Component view page",
  component: Example,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
// The first load draws every option combination before the preview appears.
const FIRST_LOAD = { timeout: 30_000 };

const drawingSource = (canvas: ReturnType<typeof within>) =>
  canvas.getByRole("img", { name: "Action button" }).getAttribute("src");

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Action button" }),
    ).toBeInTheDocument();
    // Preview is first: a switch per boolean and no Interaction control.
    const controls = canvas.getByRole("group", {
      name: "Action button options",
    });
    // Starts at defaults: Action button is not quiet by default.
    await expect(
      within(controls).getByRole("switch", { name: "isQuiet" }),
    ).not.toBeChecked();
    await expect(within(controls).queryByText("Interaction")).toBeNull();
    await waitFor(
      () =>
        expect(
          canvas.getByRole("img", { name: "Action button" }),
        ).toBeVisible(),
      FIRST_LOAD,
    );
  },
};

export const ChangedOption: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("img", { name: "Action button" }, FIRST_LOAD);
    const before = drawingSource(canvas);
    await userEvent.click(canvas.getByRole("switch", { name: "isQuiet" }));
    await expect(canvas.getByRole("switch", { name: "isQuiet" })).toBeChecked();
    await waitFor(() => expect(drawingSource(canvas)).not.toBe(before));
  },
};

export const LiveStates: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("img", { name: "Action button" }, FIRST_LOAD);
    const rest = drawingSource(canvas);
    const target = canvas.getByRole("button", { name: "Try Action button" });
    // Hover and press each swap to that state's drawing; leaving restores it.
    await userEvent.hover(target);
    await waitFor(() => expect(drawingSource(canvas)).not.toBe(rest));
    const hover = drawingSource(canvas);
    await userEvent.pointer({ keys: "[MouseLeft>]", target });
    await waitFor(() => expect(drawingSource(canvas)).not.toBe(hover));
    await userEvent.pointer({ keys: "[/MouseLeft]", target });
    await userEvent.unhover(target);
    await waitFor(() => expect(drawingSource(canvas)).toBe(rest));
    // Keyboard focus shows the focus drawing.
    await userEvent.click(canvasElement.ownerDocument.body);
    for (
      let step = 0;
      step < 20 && canvasElement.ownerDocument.activeElement !== target;
      step++
    )
      await userEvent.tab();
    await expect(target).toHaveFocus();
    await waitFor(() => expect(target).toHaveAttribute("data-focus-visible"));
    await waitFor(() => expect(drawingSource(canvas)).not.toBe(rest));
  },
};

const openSpecs = async (canvas: ReturnType<typeof within>) => {
  await userEvent.click(canvas.getByText("Specs"));
};

export const SpecsTable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("img", { name: "Action button" }, FIRST_LOAD);
    await openSpecs(canvas);
    await expect(
      canvas.getByRole("grid", { name: "Action button properties" }),
    ).toBeInTheDocument();
    const quiet = await canvas.findByLabelText("isQuiet");
    const off = within(quiet).getByText("false").closest("button");
    await expect(
      off?.getAttribute("aria-checked") ?? off?.getAttribute("aria-pressed"),
    ).toBe("true");
    const before = drawingSource(canvas);
    await userEvent.click(within(quiet).getByText("true"));
    await waitFor(() => expect(drawingSource(canvas)).not.toBe(before));
  },
};

export const PartList: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("img", { name: "Action button" }, FIRST_LOAD);
    await openSpecs(canvas);
    const parts = canvas.getByRole(
      canvas.queryByRole("radiogroup", { name: "Action button parts" })
        ? "radiogroup"
        : "toolbar",
      { name: "Action button parts" },
    );
    // Picking a part in the list pins its outline on the drawing.
    await userEvent.click(within(parts).getByText("container"));
    const [outline] = canvas.getAllByRole("button", { name: "Show container" });
    await expect(outline).toHaveAttribute("data-lit");
  },
};

export const PartsOnDrawing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("img", { name: "Action button" }, FIRST_LOAD);
    await openSpecs(canvas);
    const [container] = await canvas.findAllByRole("button", {
      name: "Show container",
    });
    await userEvent.hover(container);
    await expect(container).toHaveAttribute("data-lit");
    await expect(
      canvas.getByText("container", {
        selector: ".componentPartDetail strong",
      }),
    ).toBeVisible();
  },
};
