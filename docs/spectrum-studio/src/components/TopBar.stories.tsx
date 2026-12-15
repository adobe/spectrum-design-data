// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { createStore, Provider, useAtom } from "jotai";
import { useState } from "react";
import { editModeAtom, VERSION } from "../state/view/editMode";
import { activePageAtom } from "../state/view/navigation";
import { NavSidebar } from "./NavSidebar";
import { TopBar } from "./TopBar";

function NavigationFixture() {
  const [page, setPage] = useAtom(activePageAtom);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <>
      <TopBar />
      <div style={{ width: collapsed ? 56 : 200, height: 600 }}>
        <NavSidebar
          page={page}
          onPageChange={setPage}
          isSidebarCollapsed={collapsed}
          onToggleSidebar={() => setCollapsed((value) => !value)}
        />
      </div>
      <div data-testid="active-page" hidden>
        {page}
      </div>
    </>
  );
}

function Fixture({ isEditMode = false }: { isEditMode?: boolean }) {
  const [store] = useState(() => {
    const store = createStore();
    store.set(editModeAtom, isEditMode);
    store.set(activePageAtom, "rules");
    return store;
  });
  return (
    <Provider store={store}>
      <NavigationFixture />
    </Provider>
  );
}

async function expectSmallSourcePickers(canvasElement: HTMLElement) {
  const group = canvasElement.querySelector(
    '[data-component="SidebarSourcePickers"]',
  )!;
  await expect(getComputedStyle(group).paddingInlineStart).toBe("0px");
  const heights = [...(group?.children ?? [])]
    .filter((row) => row.getAttribute("data-component") !== "SidebarVersion")
    .map((row) => row.getBoundingClientRect().height);
  await expect(heights.length).toBeGreaterThan(0);
  await expect(heights.every((height) => height === 24)).toBe(true);
  for (const button of group?.querySelectorAll("button") ?? []) {
    await expect(button.getBoundingClientRect().height).toBe(24);
    await expect(
      Math.abs(
        button.getBoundingClientRect().left -
          group.getBoundingClientRect().left,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(button.querySelector('[slot="icon"]')).not.toBeNull();
    const background = getComputedStyle(button).backgroundColor;
    await expect(background).not.toBe("transparent");
    await expect(background).not.toBe("rgba(0, 0, 0, 0)");
  }
}

// The two sides hold different content, but the preview controls stay centered on the bar.
async function expectToolbarCentered(canvasElement: HTMLElement) {
  const header = canvasElement.querySelector('[data-component="TopBar"]');
  const toolbar = header?.querySelector(".previewToolbarHeader");
  const center = (element: Element | null | undefined) => {
    const box = element?.getBoundingClientRect();
    return box ? box.left + box.width / 2 : NaN;
  };
  await waitFor(() =>
    expect(Math.abs(center(toolbar) - center(header))).toBeLessThanOrEqual(1),
  );
  // The side buttons keep one line each; only the center controls give up space.
  const actions = header?.querySelector('[data-component="TopBarActions"]');
  const heights = [...(actions?.querySelectorAll("button") ?? [])].map(
    (button) => button.getBoundingClientRect().height,
  );
  await expect(heights.length).toBeGreaterThan(0);
  await expect(Math.max(...heights)).toBeLessThanOrEqual(32);
}

const meta = {
  title: "Components/Top bar",
  component: TopBar,
  parameters: { layout: "fullscreen" },
  render: () => <Fixture />,
} satisfies Meta<typeof TopBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HomeNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const home = canvas.getByRole("button", { name: "Spectrum Studio home" });
    const nav = within(canvas.getByRole("navigation", { name: "Navigation" }));
    const currentPage = canvas.getByTestId("active-page");
    // The version sits under the button in the sidebar, so the button keeps its full height.
    await expect(home.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      32,
    );
    const version = nav.getByText(VERSION);
    await expect(getComputedStyle(version).paddingInlineStart).toBe("8px");
    await expectSmallSourcePickers(canvasElement);
    await expectToolbarCentered(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: /^Branch\b/ }),
    ).toBeNull();
    for (const label of ["Platform", "Preset"]) {
      await userEvent.click(
        canvas.getByRole("button", { name: new RegExp(`^${label}\\b`) }),
      );
      const listbox = await within(canvasElement.ownerDocument.body).findByRole(
        "listbox",
      );
      await expect(listbox.querySelector('[slot="icon"]')).toBeNull();
      await userEvent.keyboard("{Escape}");
    }
    await expect(version.getBoundingClientRect().height).toBeLessThan(32);
    await expect(version.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      home.getBoundingClientRect().bottom,
    );
    await userEvent.click(canvas.getByRole("button", { name: /collapse/i }));
    await expect(nav.queryByText(VERSION)).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: /expand/i }));
    await expect(currentPage).toHaveTextContent("rules");
    await expect(nav.queryByRole("link", { name: "Home" })).toBeNull();
    await userEvent.click(home);
    await expect(currentPage).toHaveTextContent("home");
    await expect(nav.queryByRole("link", { current: "page" })).toBeNull();
    for (const key of ["{Enter}", " "]) {
      await userEvent.click(nav.getByRole("link", { name: /^Rules\b/ }));
      await expect(currentPage).toHaveTextContent("rules");
      home.focus();
      await userEvent.keyboard(key);
      await expect(currentPage).toHaveTextContent("home");
      await expect(home).toHaveFocus();
    }
    canvasElement.dataset.playComplete = "true";
  },
};

export const EditModeBranchPicker: Story = {
  render: () => <Fixture isEditMode />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await expect(canvas.queryByText(VERSION)).toBeNull();
    const branch = canvas.getByRole("button", { name: /^Branch\b/ });
    await expect(branch).toHaveTextContent("main");
    await expect(canvas.queryByRole("combobox", { name: "Branch" })).toBeNull();
    await expectSmallSourcePickers(canvasElement);
    await expect(
      canvas.getByRole("button", { name: /^Platform\b/ }),
    ).toBeDisabled();
    await expectToolbarCentered(canvasElement);
    const icon = canvasElement.querySelector(
      '[data-component="SidebarSourcePickers"] svg',
    );
    const middle = (rect?: DOMRect) => (rect ? rect.top + rect.height / 2 : 0);
    await expect(
      Math.abs(
        middle(icon?.getBoundingClientRect()) -
          middle(branch.getBoundingClientRect()),
      ),
    ).toBeLessThanOrEqual(1);
    await userEvent.click(branch);
    const branchMenu = await page.findByRole("listbox");
    await expect(branchMenu.querySelector('[slot="icon"]')).toBeNull();
    await expect(page.queryByRole("searchbox")).toBeNull();
    await userEvent.keyboard("typo{Enter}");
    await expect(branch).toHaveTextContent("typography-scale-update");

    await userEvent.click(branch);
    await page.findByRole("listbox");
    await expect(page.getAllByRole("option")).toHaveLength(5);
    await userEvent.keyboard("zzzz");
    await expect(branch).toHaveTextContent("typography-scale-update");
    await userEvent.keyboard("{Escape}");
    await expect(page.queryByRole("listbox")).toBeNull();
    await expect(branch).toHaveFocus();
    await expect(branch).toHaveTextContent("typography-scale-update");
    await userEvent.click(branch);
    await userEvent.click(
      await page.findByRole("option", { name: "Create new branch" }),
    );
    const dialog = await page.findByRole("dialog");
    await expect(dialog).toHaveTextContent("FPO: Feature not implemented");
    const create = within(dialog).getByRole("button", { name: "Create" });
    await expect(create).toBeDisabled();
    const nameField = within(dialog).getByRole("textbox", {
      name: "Branch name",
    });
    await userEvent.type(nameField, "My New Branch");
    await expect(nameField).toHaveValue("my-new-branch");
    await expect(create).toBeEnabled();
    await userEvent.type(nameField, "?");
    await expect(dialog).toHaveTextContent("Branch names can't include “?”.");
    await expect(create).toBeDisabled();
    await userEvent.type(nameField, "{Backspace}");
    await expect(create).toBeEnabled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    await expect(page.queryByRole("dialog")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: /collapse/i }));
    await userEvent.click(
      canvas.getByRole("button", { name: "Branch: typography-scale-update" }),
    );
    await userEvent.click(
      await page.findByRole("menuitemradio", { name: "main" }),
    );
    await expect(
      canvas.getByRole("button", { name: "Branch: main" }),
    ).toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};
