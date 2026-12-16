// Copyright 2026 Adobe. All rights reserved.
import { useState } from "react";
import { ActionButton } from "@react-spectrum/s2";
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { TokenInspector, type TokenInspectorProps } from "./TokenInspector";
import {
  inspectorModeKey,
  inspectorModeSets,
  inspectorRows,
  inspectorTaxonomy,
  inspectorContrastDocument,
} from "../../../tests/fixtures/token-inspector";
import { DEFAULT_COLOR_OUTPUT } from "../../features/color-system/outputSettings";
import { commitDialogDraft } from "../../features/tokens/dialogModel";
import { createColorDefaults } from "../../data/defaults";
import { createStore, Provider } from "jotai";
import { analysisReferenceStateAtom } from "../../features/design-data/referenceState";
import { browserReleaseRecord } from "../../features/tokens/releaseStatus";

function ControlledInspector(args: TokenInspectorProps) {
  const [store] = useState(() => {
    const store = createStore();
    store.set(analysisReferenceStateAtom, {
      status: "live",
      generation: 0,
      error: "",
      reference: {
        source: {
          kind: "reference",
          referenceOrigin: "fetched-main",
          root: "Story fixture",
          revision: "a".repeat(40),
          hash: "fixture",
          dirty: false,
          version: "fixture",
          validator: "fixture",
        },
        records: args.rows.map((row) =>
          browserReleaseRecord(
            { ...row.token, rowId: row.rowId },
            args.edits,
            row.context,
          ),
        ),
        categories: ["tokens"],
        schemas: [],
        errors: [],
        limitations: [],
        inventoryStatus: "complete",
      },
    });
    return store;
  });
  const [open, setOpen] = useState(true);
  const [edits, setEdits] = useState(args.edits);
  const rows = inspectorRows(
    edits,
    args.taxonomy,
    args.token.classificationScope,
  );
  const token = rows.find(
    (row) => row.token.id === args.token.id && row.context === inspectorModeKey,
  )!.token;
  return (
    <Provider store={store}>
      <ActionButton onPress={() => setOpen(true)}>Open token</ActionButton>
      {open && (
        <TokenInspector
          {...args}
          token={token}
          rows={rows}
          edits={edits}
          onSave={(draft) => {
            setEdits(commitDialogDraft(draft, rows, edits, args.taxonomy));
            args.onSave(draft);
          }}
          onClose={() => {
            setOpen(false);
            args.onClose();
          }}
        />
      )}
    </Provider>
  );
}
const rows = inspectorRows();
const meta = {
  title: "Panels/Token inspector",
  component: TokenInspector,
  render: (args) => <ControlledInspector {...args} />,
  args: {
    token: rows[0].token,
    rows,
    edits: {},
    taxonomy: inspectorTaxonomy,
    modeSets: inspectorModeSets,
    modeKey: inspectorModeKey,
    isEditing: false,
    settings: DEFAULT_COLOR_OUTPUT,
    colorSystem: createColorDefaults(),
    aliases: [],
    components: [{ id: "button", label: "Button", count: 4 }],
    onSave: fn(),
    onClose: fn(),
    onOpenToken: fn(),
    onOpenComponent: fn(),
  },
} satisfies Meta<typeof TokenInspector>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {
  args: {
    modeSets: inspectorModeSets.map((set) =>
      set.id === "contrast"
        ? {
            ...set,
            modes: set.modes
              .filter((mode) => mode.id !== "low")
              .map((mode) => ({ ...mode, iconId: "contrast" as const })),
          }
        : set,
    ),
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
    await expect(
      body.queryByRole("combobox", { name: "Mode value" }),
    ).not.toBeInTheDocument();
    await expect(
      body.queryByRole("textbox", { name: "Description" }),
    ).not.toBeInTheDocument();
    await expect(body.getByText("Released", { exact: true })).toBeVisible();
    const contrast = within(body.getByRole("radiogroup", { name: "Contrast" }));
    await expect(
      contrast.getByRole("radio", { name: "Regular" }),
    ).toHaveTextContent("Regular");
    await expect(
      contrast.getByRole("radio", { name: "High" }),
    ).toHaveTextContent("High");
    await userEvent.click(contrast.getByRole("radio", { name: "High" }));
    await expect(contrast.getByRole("radio", { name: "High" })).toBeChecked();
    await userEvent.click(body.getByRole("radio", { name: "Dark" }));
    await expect(body.getByText("#7abaff", { exact: true })).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};
export const Editing: Story = {
  args: { isEditing: true },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(body.getByRole("combobox", { name: "Mode value" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(body.getByText("Value generated by formula")).toBeVisible(),
    );
    await expect(
      body.getByRole("textbox", { name: "Description" }),
    ).toBeVisible();
    await userEvent.click(
      within(body.getByRole("grid", { name: "Classification" })).getByText(
        "action-background",
        { exact: true },
      ),
    );
    const termSearch = await body.findByLabelText("Search Token");
    await expect(termSearch).toBeVisible();
    await expect(body.getByText("Change Token")).toBeVisible();
    await expect(
      await body.findByRole("menuitem", { name: /replacement.background/i }),
    ).toBeVisible();
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.playComplete = "true";
  },
};
export const Reference: Story = {
  args: {
    edits: {
      primary: {
        values: {},
        authoring: {
          assignments: { "[]": { kind: "reference", targetId: "replacement" } },
        },
      },
    },
  },
};
export const Overridden: Story = {
  args: {
    isEditing: true,
    edits: {
      primary: {
        values: {},
        authoring: {
          assignments: {
            [inspectorModeKey]: { kind: "literal", value: "#ff0000" },
          },
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(body.getByRole("link", { name: "Reset value" }));
    await waitFor(() =>
      expect(body.getByText("Value generated by formula")).toBeVisible(),
    );
    await userEvent.click(body.getByRole("button", { name: "Cancel" }));
    await userEvent.click(body.getByRole("button", { name: "Open token" }));
    await waitFor(() =>
      expect(body.getByText(/Value overrides formula output\./)).toBeVisible(),
    );
    canvasElement.dataset.playComplete = "true";
  },
};
export const Deprecated: Story = {
  args: {
    isEditing: true,
    edits: {
      primary: {
        values: {},
        status: "deprecated",
        authoring: {
          assignments: {},
          lifecycle: {
            deprecatedComment: "Use the replacement for new designs.",
            replacementIds: ["replacement"],
            frozen: { "[]": { kind: "literal", value: "#1473e6" } },
          },
        },
      },
    },
  },
};
export const MultipleReplacements: Story = {
  args: {
    isEditing: true,
    edits: {
      primary: {
        values: {},
        status: "deprecated",
        authoring: {
          assignments: {},
          lifecycle: {
            deprecatedComment:
              "Use the replacement on light backgrounds and the alternative on dark backgrounds.",
            replacementIds: ["replacement", "alternative"],
            frozen: { "[]": { kind: "literal", value: "#1473e6" } },
          },
        },
      },
    },
  },
};
export const Spacing: Story = {
  args: {
    isEditing: true,
    token: rows.find((row) => row.token.id === "spacing")!.token,
  },
};
export const Shadow: Story = {
  args: {
    isEditing: true,
    token: rows.find((row) => row.token.id === "shadow")!.token,
  },
};

export const AliasSave: Story = {
  args: {
    isEditing: true,
    token: {
      ...rows[0].token,
      tier: "semantic",
      classificationScope: "styles",
    },
    taxonomy: {
      ...inspectorTaxonomy,
      categories: inspectorTaxonomy.categories.map((category) => ({
        ...category,
        scopes: ["styles"],
      })),
    },
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole("button", { name: "Create new alias" }),
    );
    const aliasDialog = body.getByRole("dialog", { name: "Create new alias" });
    await userEvent.click(
      within(aliasDialog).getByRole("button", { name: "Add term" }),
    );
    const terms = await body.findByLabelText("Search terms");
    await userEvent.type(terms, "new-alias");
    await userEvent.click(
      await body.findByRole("menuitem", { name: /new.alias/i }),
    );
    await userEvent.click(
      within(aliasDialog).getByRole("button", { name: "Create alias" }),
    );
    await expect(
      body.queryByRole("dialog", { name: "Create new alias" }),
    ).not.toBeInTheDocument();
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(args.onSave).toHaveBeenCalled();
    await expect(args.onClose).toHaveBeenCalled();
    await userEvent.click(body.getByRole("button", { name: "Open token" }));
    await expect(
      await body.findByRole("gridcell", { name: /new-alias/ }),
    ).toBeVisible();
    canvasElement.dataset.playComplete = "true";
  },
};

export const ContrastWarning: Story = {
  args: { isEditing: true, colorSystem: inspectorContrastDocument() },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const field = await body.findByRole("combobox", { name: "Mode value" });
    await userEvent.click(field);
    await userEvent.clear(field);
    await userEvent.type(field, "#dddddd");
    await userEvent.keyboard("{Enter}");
    const warning = await body.findByText(
      /Override value does not meet system defined contrast for red 900 of 4.5:1/,
    );
    await expect(warning).toBeVisible();
    await expect(body.getByRole("button", { name: "Save" })).toBeEnabled();
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(args.onSave).toHaveBeenCalled();
    await userEvent.click(body.getByRole("button", { name: "Open token" }));
    await expect(
      await body.findByText(
        /Override value does not meet system defined contrast/,
      ),
    ).toBeVisible();
    await userEvent.click(body.getByRole("link", { name: "Reset value" }));
    await expect(
      body.queryByText(/Override value does not meet system defined contrast/),
    ).not.toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};
export const Opacity: Story = {
  args: {
    token: rows.find((row) => row.token.id === "opacity")!.token,
  },
};
export const OpacityEditing: Story = {
  args: {
    isEditing: true,
    token: rows.find((row) => row.token.id === "opacity")!.token,
  },
};
export const OpacityDeprecated: Story = {
  args: {
    token: rows.find((row) => row.token.id === "opacity")!.token,
    edits: {
      opacity: {
        values: {},
        status: "deprecated",
        authoring: {
          assignments: {},
          lifecycle: {
            deprecatedComment: "Use the replacement opacity.",
            replacementIds: ["opacity-replacement"],
            frozen: { "[]": { kind: "literal", value: 0.4 } },
          },
        },
      },
    },
  },
};
export const Unavailable: Story = {
  args: {
    usageError: "Component references are unavailable.",
  },
};
export const Loading: Story = {
  args: { isLoading: true, rows: [] },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      within(dialog).queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
    await expect(
      dialog.querySelector('[aria-busy="true"]'),
    ).toBeInTheDocument();
    canvasElement.dataset.playComplete = "true";
  },
};
export const Narrow: Story = {
  args: { isEditing: true },
  parameters: { viewport: { defaultViewport: "narrow" } },
};
