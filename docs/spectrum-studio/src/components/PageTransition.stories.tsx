// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { Button, Text } from "@react-spectrum/s2";
import { useState } from "react";
import { PageHeader } from "./PageHeader";
import { PageSkeleton } from "./PageSkeleton";
import { PageTransition } from "./PageTransition";

function DemoPage({ title, raised }: { title: string; raised?: boolean }) {
  return (
    <div className="studioPageBody">
      {/* `raised` copies Home's hero, which lifts its heading above the page. */}
      <div style={raised ? { position: "relative", zIndex: 1 } : undefined}>
        <PageHeader title={title} description={`${title} page description`} />
      </div>
      <Text>{title} content</Text>
    </div>
  );
}

/** Mimics BrowsingContext: the open page changes now, the displayed page when loading ends. */
function Navigation({
  raised,
  loadTime,
}: {
  raised?: boolean;
  loadTime?: number;
}) {
  const [displayed, setDisplayed] = useState("Home");
  const [page, setPage] = useState("Home");
  const [detail, setDetail] = useState(false);
  const go = (next: string) => {
    setPage(next);
    if (loadTime !== undefined) setTimeout(() => setDisplayed(next), loadTime);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8 }}>
        <Button variant="secondary" onPress={() => go("Foundations")}>
          Open Foundations
        </Button>
        <Button variant="secondary" onPress={() => setDisplayed(page)}>
          Finish loading
        </Button>
        <Button variant="secondary" onPress={() => setDetail(!detail)}>
          Toggle detail
        </Button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", minHeight: 360 }}>
        <PageTransition
          pageKey={displayed}
          viewKey={detail ? "detail" : ""}
          isPending={page !== displayed}
        >
          <DemoPage
            title={detail ? `${displayed} detail` : displayed}
            raised={raised}
          />
        </PageTransition>
      </div>
    </div>
  );
}

const meta = {
  title: "Components/Page transition",
  component: Navigation,
  parameters: { layout: "padded" },
  args: {},
} satisfies Meta<typeof Navigation>;
export default meta;
type Story = StoryObj<typeof meta>;

const content = (canvasElement: HTMLElement) =>
  canvasElement.querySelector<HTMLElement>(".pageTransitionContent")!;

export const SlowLoad: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Open Foundations" }),
    );
    const skeleton = await canvas.findByRole("status", {
      name: "Loading page",
    });
    await waitFor(() => expect(getComputedStyle(skeleton).opacity).toBe("1"), {
      timeout: 2000,
    });
    await waitFor(() =>
      expect(getComputedStyle(content(canvasElement)).opacity).toBe("0"),
    );
    await expect(
      canvasElement.querySelector("[data-derived-state]"),
    ).toHaveAttribute("aria-busy", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: "Finish loading" }),
    );
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Foundations" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(getComputedStyle(content(canvasElement)).opacity).toBe("1"),
    );
    canvasElement.dataset.playComplete = "true";
  },
};

/** Home's raised heading used to stay above the loading layer; now it fades with its page. */
export const RaisedHeading: Story = {
  args: { raised: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(content(canvasElement)).isolation).toBe(
      "isolate",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Open Foundations" }),
    );
    await canvas.findByRole("status", { name: "Loading page" });
    await waitFor(() =>
      expect(getComputedStyle(content(canvasElement)).opacity).toBe("0"),
    );
    canvasElement.dataset.playComplete = "true";
  },
};

/** Loads that finish within the fade never show the skeleton; the new page only fades in. */
export const FastLoad: Story = {
  args: { loadTime: 300 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Open Foundations" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    const skeleton = canvas.queryByRole("status");
    if (skeleton) await expect(getComputedStyle(skeleton).opacity).toBe("0");
    await canvas.findByRole("heading", { level: 1, name: "Foundations" });
    await expect(canvas.queryByRole("status")).toBeNull();
    canvasElement.dataset.playComplete = "true";
  },
};

export const DarkSlowLoad: Story = {
  ...SlowLoad,
  globals: { colorScheme: "dark" },
};

/** Opening a drill-in fades the view like a page change, without rebuilding the page. */
export const DrillIn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(content(canvasElement).getAnimations()).toHaveLength(0),
    );
    const before = content(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Toggle detail" }),
    );
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Home detail" }),
    ).toBeInTheDocument();
    await expect(content(canvasElement)).toBe(before);
    await expect(before.getAnimations().length).toBeGreaterThan(0);
    canvasElement.dataset.playComplete = "true";
  },
};

export const ContentSkeleton: Story = {
  render: () => (
    <div style={{ display: "flex", width: 420, minHeight: 300 }}>
      <PageSkeleton variant="content" label="Loading color analysis" />
    </div>
  ),
};
