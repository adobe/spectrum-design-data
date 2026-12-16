// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import { NotificationProvider } from "../../components/notifications/NotificationProvider";
import type { TaxonomyDocument } from "../../features/taxonomy/model";
import {
  EMPTY_REGISTRY_VIEW_FILTERS,
  type RegistryViewFilters,
} from "../../features/taxonomy/registryFilters";
import { indexRegistryReferences } from "../../features/taxonomy/registryReferences";
import {
  registryViewFiltersAtom,
  registryViewSearchAtom,
} from "../../state/view/registryFilters";
import { TaxonomyView } from "./TaxonomyView";
import { TaxonomyViewPage } from "./TaxonomyViewPage";

const id = (n: number) =>
  `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const category = (
  n: number,
  name: string,
  description: string,
  scopes: TaxonomyDocument["categories"][number]["scopes"],
  allowedTokenTiers?: ("primitive" | "semantic" | "component")[],
) => ({
  id: id(n),
  key: name.toLowerCase(),
  name,
  description,
  valueType: "string" as const,
  cardinality: "one" as const,
  scopes,
  required: false,
  includeInProjections: true,
  allowedTokenTiers,
});
const document: TaxonomyDocument = {
  schemaVersion: 1,
  categories: [
    category(1, "Hue", "The color family.", ["colors"]),
    category(
      2,
      "Size",
      "How big the thing is.",
      ["spacing", "colors"],
      ["semantic"],
    ),
  ],
  terms: [
    {
      id: id(11),
      categoryId: id(1),
      value: "blue",
      description: "A cool hue.",
    },
    {
      id: id(12),
      categoryId: id(1),
      value: "illustrator-orange",
      description: "Retired orange.",
      lifecycle: { deprecated: true, replacedBy: id(11) },
    },
    // No size term has a description, so that table has no Description column.
    { id: id(21), categoryId: id(2), value: "small", description: "" },
    { id: id(22), categoryId: id(2), value: "large", description: "" },
  ],
  order: [id(2), id(1)],
  classifications: { token: { [id(2)]: id(21), [id(1)]: id(11) } },
};
const references = indexRegistryReferences([
  {
    id: "token:small-blue",
    label: "small-blue",
    group: "Token uses",
    owner: "Tokens",
    href: "#tokens",
    classification: { [id(2)]: id(21), [id(1)]: id(11) },
  },
]);

function Fixture({
  filters,
  search,
  realData,
}: {
  filters?: Partial<RegistryViewFilters>;
  search?: string;
  /** Draws the Registry's Token terms view with the shipped data instead of the fixture. */
  realData?: boolean;
}) {
  const [store] = useState(() => {
    const next = createStore();
    next.set(registryViewFiltersAtom, {
      ...EMPTY_REGISTRY_VIEW_FILTERS,
      ...filters,
    });
    next.set(registryViewSearchAtom, search ?? "");
    return next;
  });
  return (
    <Provider store={store}>
      <NotificationProvider>
        <div
          style={{
            height: 900,
            display: "flex",
            flexDirection: "column",
            padding: 24,
            boxSizing: "border-box",
          }}
        >
          {realData ? (
            <TaxonomyView />
          ) : (
            <div className="taxonomyViewPage">
              <TaxonomyViewPage
                document={document}
                references={references}
                onOpenTerm={() => {}}
              />
            </div>
          )}
        </div>
      </NotificationProvider>
    </Provider>
  );
}

const meta = {
  title: "Views/Registry view mode",
  component: Fixture,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Fixture>;
export default meta;
type Story = StoryObj<typeof meta>;

const table = (canvasElement: HTMLElement, name: string) =>
  within(canvasElement).getByRole("grid", { name: `${name} terms` });

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Naming order comes from document.order, not the category list.
    const order = canvas.getByRole("list", { name: "Naming order" });
    await expect(
      within(order)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Size", "Hue"]);
    await expect(canvas.getByText("small-blue")).toBeVisible();
    // Categories are listed under "Terms by category" in "On this page".
    const toc = within(
      canvas.getByRole("navigation", { name: "On this page" }),
    );
    for (const name of ["Terms by category", "Size", "Hue"])
      await expect(toc.getByRole("link", { name })).toBeInTheDocument();
    await expect(canvas.getByText("4 terms")).toBeVisible();
    // Used by shows each term's count.
    await expect(
      canvas.getByRole("button", { name: "Small, used by 1 item" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Large, used by 0 items" }),
    ).toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};

export const DeprecatedTerm: Story = {
  name: "Deprecated term",
  play: async ({ canvasElement }) => {
    const hue = within(table(canvasElement, "Hue"));
    await expect(hue.getByText("Deprecated")).toBeInTheDocument();
    await expect(hue.getByText(/instead/)).toHaveTextContent(
      "Use blue instead",
    );
    canvasElement.dataset.playComplete = "true";
  },
};

export const NoDescriptions: Story = {
  name: "Category without descriptions",
  play: async ({ canvasElement }) => {
    const headers = (name: string) =>
      within(table(canvasElement, name))
        .getAllByRole("columnheader")
        .map((header) => header.textContent);
    await expect(headers("Size")).toEqual(["Term", "Used by"]);
    await expect(headers("Hue")).toEqual(["Term", "Description", "Used by"]);
    canvasElement.dataset.playComplete = "true";
  },
};

export const Filtered: Story = {
  args: { filters: { status: ["deprecated"] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("1 of 4 terms")).toBeVisible();
    await expect(canvas.queryByRole("grid", { name: "Size terms" })).toBeNull();
    // The active filter shows as a chip; removing it shows every term again.
    const chips = canvas.getByRole("grid", { name: "Active filters" });
    await expect(within(chips).getByText("Status: Deprecated")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await waitFor(() => expect(canvas.getByText("4 terms")).toBeVisible());
    // The filter menu lists each option with its count.
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    const body = within(canvasElement.ownerDocument.body);
    const menu = await body.findByRole("dialog", { name: "Filter terms" });
    await userEvent.click(
      within(menu).getByRole("checkbox", { name: /^Spacing \(2\)$/ }),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(canvas.queryByRole("grid", { name: "Hue terms" })).toBeNull(),
    );
    canvasElement.dataset.playComplete = "true";
  },
};

export const NoResults: Story = {
  name: "No results",
  args: { search: "zzz" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("No terms match. Change the search or filters."),
    ).toBeVisible();
    await expect(canvas.queryAllByRole("grid")).toHaveLength(0);
    canvasElement.dataset.playComplete = "true";
  },
};

export const ShippedData: Story = {
  name: "Shipped data, term dialog",
  args: { realData: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const used = (
      await canvas.findAllByRole("button", { name: /, used by \d+ items?$/ })
    )[0]!;
    await userEvent.click(used);
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    // View mode shows the summary, not the edit fields.
    await expect(
      within(dialog).getByRole("region", { name: "Term summary" }),
    ).toBeVisible();
    await expect(within(dialog).queryByRole("textbox")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    canvasElement.dataset.playComplete = "true";
  },
};
