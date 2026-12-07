// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { createStore, Provider } from "jotai";
import { useState } from "react";
import { ColorRolesView } from "./ColorRoles";
import { editModeAtom } from "../../state/view/editMode";
import { stylesDocumentAtom } from "../../features/styles/state";
import {
  NotificationContext,
  type Notify,
} from "../../components/notifications/notificationContext";
import "../../views/styles/Styles.css";

function Fixture({
  editing = true,
  empty = false,
}: {
  editing?: boolean;
  empty?: boolean;
}) {
  const [store] = useState(() => {
    const current = createStore();
    current.set(editModeAtom, true);
    if (empty)
      current.set(stylesDocumentAtom, {
        ...current.get(stylesDocumentAtom),
        colorRoles: [],
      });
    current.set(editModeAtom, editing);
    return current;
  });
  const [notifications] = useState<Notify>(() => ({
    added: (_kind, run) => run(),
    edit: (run) => run(),
    quietly: (run) => run(),
    remove: (request) => {
      request.run(store);
    },
    error: fn(),
    info: fn(),
    copied: fn(),
  }));
  return (
    <Provider store={store}>
      <NotificationContext.Provider value={notifications}>
        <div
          className={style({ backgroundColor: "layer-2" })}
          style={{ maxWidth: 960 }}
        >
          <ColorRolesView description="Named roles and the color scale each one uses." />
        </div>
      </NotificationContext.Provider>
    </Provider>
  );
}
const meta = {
  title: "Pages/Styles/Color roles",
  component: Fixture,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Fixture>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(6);
    await expect(
      within(canvas.getByRole("listitem", { name: "Negative" })).getByText(
        /^Current selection: /,
      ),
    ).toBeVisible();
    await expect(
      canvas.getAllByTestId("color-role-gradient")[0].style.backgroundImage,
    ).toContain("linear-gradient");
    await userEvent.click(
      canvas.getByRole("button", { name: "Edit Negative" }),
    );
    const editor = within(canvas.getByRole("group", { name: "Edit Negative" }));
    await expect(editor.getByRole("textbox", { name: /Name/ })).toHaveValue(
      "Negative",
    );
    await expect(
      editor.getByRole("button", { name: /Color scale/ }),
    ).toBeVisible();
    await expect(
      editor.getByRole("textbox", { name: /Description/ }),
    ).toBeVisible();
    await expect(
      body.queryByRole("dialog", { name: "Edit Negative" }),
    ).not.toBeInTheDocument();
    await userEvent.clear(editor.getByRole("textbox", { name: /Name/ }));
    await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        canvas.queryByRole("group", { name: "Edit Negative" }),
      ).not.toBeInTheDocument(),
    );
    await expect(
      canvas.getByRole("heading", { name: "Negative" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Delete Negative" }),
    );
    await waitFor(() =>
      expect(
        canvas.queryByRole("listitem", { name: "Negative" }),
      ).not.toBeInTheDocument(),
    );
    await expect(canvas.getAllByRole("listitem")).toHaveLength(5);
    canvasElement.dataset.playComplete = "true";
  },
};
export const ReadOnly: Story = {
  name: "Read-only",
  args: { editing: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: "Delete Negative" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Add color role" }),
    ).not.toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};
export const Empty: Story = {
  name: "No color roles",
  args: { empty: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No color roles"),
    ).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};
export const Dark: Story = {
  name: "Dark appearance",
  globals: { colorScheme: "dark" },
};
