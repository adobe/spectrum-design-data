// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, waitFor } from "@storybook/test";
import { LazySpectrumIcon } from "./fields/IconSamplePicker";
import {
  GlyphGuides,
  GuideScope,
  IconKeylines,
  TypeGuides,
} from "./ViewGuideOverlays";

const meta = {
  title: "Components/View guides",
  component: GuideScope,
  parameters: { layout: "padded" },
} satisfies Meta<typeof GuideScope>;
export default meta;
type Story = StoryObj<typeof meta>;

const guideIds = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-guide]")].map((node) =>
    node.getAttribute("data-guide"),
  );

export const Typography: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 24 }}>
      <GuideScope visibility="faint" data-testid="faint">
        <TypeGuides style={{ fontSize: 56, lineHeight: 1 }}>Aa</TypeGuides>
      </GuideScope>
      <GuideScope visibility="hover" data-testid="hover">
        <TypeGuides style={{ fontSize: 24, lineHeight: "32px" }}>
          The quick brown fox jumps over the lazy dog
        </TypeGuides>
      </GuideScope>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const faint = canvasElement.querySelector<HTMLElement>(
      '[data-testid="faint"]',
    )!;
    await waitFor(() =>
      expect(guideIds(faint)).toEqual([
        "line-top",
        "cap-height",
        "x-height",
        "baseline",
        "line-bottom",
      ]),
    );
    await expect(faint).toHaveAttribute("data-guide-visibility", "faint");
    for (const overlay of canvasElement.querySelectorAll("svg"))
      await expect(overlay).toHaveAttribute("aria-hidden", "true");
  },
};

export const Icons: Story = {
  render: () => (
    <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
      {[18, 24, 48].map((size) => (
        <IconKeylines key={size} size={size} visibility="hover">
          <LazySpectrumIcon name="Star" size={size} />
        </IconKeylines>
      ))}
      <GuideScope as="span" visibility="hover" data-testid="icon-text">
        <TypeGuides
          as="span"
          style={{ display: "inline-flex", gap: 6, alignItems: "center" }}
        >
          <IconKeylines size={20} keylines={["view-box"]}>
            <LazySpectrumIcon name="Star" size={20} inheritColor />
          </IconKeylines>
          <span data-guide-line="">Favorite</span>
        </TypeGuides>
      </GuideScope>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(guideIds(canvasElement)).toContain("baseline"));
    // Icons with text show every text line plus the icon's viewBox only.
    await expect(guideIds(canvasElement)).toContain("x-height");
    await expect(
      guideIds(canvasElement).filter((id) => id === "circle"),
    ).toHaveLength(3);
    await expect(
      guideIds(canvasElement).filter((id) => id === "view-box"),
    ).toHaveLength(4);
    // Text lines run across the icon and the label with no gap.
    const pair = canvasElement.querySelector<HTMLElement>(
      '[data-testid="icon-text"]',
    )!;
    const baseline = pair.querySelector('[data-guide="baseline"]')!;
    const label = pair.querySelector<HTMLElement>("[data-guide-line]")!;
    await expect(Number(baseline.getAttribute("x1"))).toBe(0);
    await expect(Number(baseline.getAttribute("x2"))).toBeGreaterThanOrEqual(
      label.offsetLeft + label.offsetWidth - 1,
    );
  },
};

export const GrowthGlyphs: Story = {
  render: () => (
    <GuideScope visibility="hover" style={{ position: "relative", width: 320 }}>
      <svg viewBox="0 0 120 40" style={{ width: "100%", display: "block" }} />
      <GlyphGuides
        viewBox="0 0 120 40"
        preserveAspectRatio="xMidYMax meet"
        boxes={[
          { x: 0, y: 24, size: 16 },
          { x: 30, y: 0, size: 40 },
        ]}
        glyph={{ kind: "icon" }}
      />
    </GuideScope>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        guideIds(canvasElement).filter((id) => id === "view-box"),
      ).toHaveLength(2),
    );
  },
};

export const Dark: Story = { ...Typography, globals: { colorScheme: "dark" } };
