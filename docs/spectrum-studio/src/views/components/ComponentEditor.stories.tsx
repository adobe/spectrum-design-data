// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { Provider, createStore, useAtomValue } from "jotai";
import { useState } from "react";
import { NotificationProvider } from "../../components/notifications/NotificationProvider";
import { componentsDocumentAtom } from "../../features/components/documentState";
import { editModeAtom } from "../../state/view/editMode";
import { ComponentEditor } from "./ComponentEditor";

function Editor() {
  const component = useAtomValue(componentsDocumentAtom).components.find(
    (entry) => entry.declaration.name === "action-button",
  );
  return component ? (
    <ComponentEditor
      component={component}
      header={<span>Action button</span>}
    />
  ) : null;
}

function Example({ editing }: { editing: boolean }) {
  const [store] = useState(() => {
    const next = createStore();
    if (editing) next.set(editModeAtom, true);
    return next;
  });
  return (
    <Provider store={store}>
      <NotificationProvider>
        <div
          style={{ height: "100vh", display: "flex", flexDirection: "column" }}
        >
          <Editor />
        </div>
      </NotificationProvider>
    </Provider>
  );
}

const meta = {
  title: "Views/Component editor",
  component: Example,
  parameters: { layout: "fullscreen" },
  args: { editing: true },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const tree = canvas.getByRole("treegrid", { name: "Layers" });
    await expect(tree).toBeInTheDocument();
    await expect(
      canvas.getByRole("textbox", { name: "Description" }),
    ).not.toHaveAttribute("readonly");
    await expect(
      canvas.getByRole("button", { name: "Add property" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Add not allowed rule" }),
    ).toBeInTheDocument();
    // Rename happens in the Layers panel, not in Settings.
    const [actions] = canvas.getAllByRole("button", {
      name: / layer actions$/,
    });
    await userEvent.click(actions);
    await userEvent.click(
      await page.findByRole("menuitem", { name: "Rename" }),
    );
    await expect(
      await canvas.findByRole("textbox", { name: "Layer name" }),
    ).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "Cancel rename" }),
    );
    await expect(
      canvas.getByRole("button", { name: /Apply changes to/ }),
    ).toHaveTextContent("All variations");
    // Picking a layer in the drawing selects it in the tree.
    const hit = (
      await canvas.findAllByRole(
        "button",
        { name: /^Select / },
        { timeout: 15000 },
      )
    )[0];
    await userEvent.click(hit);
    await expect(
      within(tree).getAllByRole("row", { selected: true }).length,
    ).toBe(1);
    // An option cell makes that option the target.
    const [cell] = canvas.getAllByRole("button", { name: /: / });
    await userEvent.click(cell);
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: /Apply changes to/ }),
      ).not.toHaveTextContent("All variations"),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Edit all variations" }),
    );
    await expect(
      canvas.getByRole("button", { name: /Apply changes to/ }),
    ).toHaveTextContent("All variations");
    canvasElement.dataset.playComplete = "true";
  },
};

export const Grid: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: "Grid" }));
    const grid = await canvas.findByRole(
      "grid",
      { name: "Every combination" },
      { timeout: 15000 },
    );
    const cells = await within(grid).findAllByRole(
      "gridcell",
      {},
      { timeout: 15000 },
    );
    await userEvent.click(cells[0]);
    await expect(
      await canvas.findByRole(
        "button",
        { name: /Make exception for this combination|Edit this exception/ },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};

export const AddMenu: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = await canvas.findByRole(
      "button",
      { name: "Add layer" },
      { timeout: 15000 },
    );
    await userEvent.click(add);
    const page = within(canvasElement.ownerDocument.body);
    const listed = await page.findByRole(
      "group",
      { name: "Structures" },
      { timeout: 5000 },
    );
    await expect(
      within(listed).getAllByRole("menuitem").length,
    ).toBeGreaterThan(0);
    // Layout groups owned by another structure are not offered on their own.
    await expect(
      page.queryByRole("menuitem", { name: "Vertical padding" }),
    ).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.playComplete = "true";
  },
};

/** At 250% the drawing grows, but labels, outlines and add buttons keep their size. */
export const Zoomed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [hit] = await canvas.findAllByRole(
      "button",
      { name: /^Select / },
      { timeout: 15000 },
    );
    const all = canvas.getByRole("button", { name: "Edit all variations" });
    const drawing = canvas.getByRole("img", { name: /, design$/ });
    const before = {
      label: all.getBoundingClientRect().height,
      drawing: drawing.getBoundingClientRect().width,
      hit: hit.getBoundingClientRect().width,
    };
    for (let step = 0; step < 5; step += 1)
      await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    await waitFor(() =>
      expect(drawing.getBoundingClientRect().width).toBeCloseTo(
        before.drawing * 2.5,
        0,
      ),
    );
    await expect(hit.getBoundingClientRect().width).toBeCloseTo(
      before.hit * 2.5,
      0,
    );
    await expect(all.getBoundingClientRect().height).toBe(before.label);
    await expect(getComputedStyle(hit).borderTopWidth).toBe("1px");
    await expect(
      canvasElement.querySelector(".cedViewport")?.getAttribute("style"),
    ).not.toContain("scale");
    canvasElement.dataset.playComplete = "true";
  },
};

export const ReadOnly: Story = {
  args: { editing: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: / layer actions$/ }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Add property" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("textbox", { name: "Description" }),
    ).toHaveAttribute("readonly");
    canvasElement.dataset.playComplete = "true";
  },
};
