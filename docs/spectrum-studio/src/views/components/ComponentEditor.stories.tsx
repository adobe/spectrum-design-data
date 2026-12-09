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
    await expect(
      canvas.getByRole("treegrid", { name: "Layers" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getAllByRole("button", { name: /^Delete / }).length,
    ).toBeGreaterThan(0);
    await expect(
      canvas.getByText("Changes apply to: All variations"),
    ).toBeInTheDocument();
    // Picking a layer in the drawing selects it and shows its settings.
    const hit = (
      await canvas.findAllByRole(
        "button",
        { name: /^Select / },
        { timeout: 15000 },
      )
    )[0];
    await userEvent.click(hit);
    await expect(canvas.getByLabelText("Name")).toBeInTheDocument();
    // An option cell makes that option the target.
    const [cell] = canvas.getAllByRole("button", { name: /: / });
    await userEvent.click(cell);
    await waitFor(() =>
      expect(
        canvas.queryByText("Changes apply to: All variations"),
      ).not.toBeInTheDocument(),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Edit all variations" }),
    );
    await expect(
      canvas.getByText("Changes apply to: All variations"),
    ).toBeInTheDocument();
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
    const [add] = await canvas.findAllByRole(
      "button",
      { name: /^Add element at position/ },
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

export const ReadOnly: Story = {
  args: { editing: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: /^Delete / }),
    ).not.toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};
