// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { Provider } from "@react-spectrum/s2";
import { expect, waitFor } from "@storybook/test";
import { BentoCard } from "../../components/BentoCard";
import { HeroDots } from "./HeroDots";
import "./Home.css";

const meta = {
  title: "Views/Home hero dots",
  component: HeroDots,
  args: { colorScheme: "light" },
  decorators: [
    (Story, { args }) => (
      <Provider colorScheme={args.colorScheme}>
        <BentoCard className="homeHero">
          <Story />
          <h1>Explore Spectrum's system in real time.</h1>
        </BentoCard>
      </Provider>
    ),
  ],
  parameters: { layout: "padded" },
} satisfies Meta<typeof HeroDots>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = canvasElement.querySelector("canvas");
    await expect(canvas?.getAttribute("aria-hidden")).toBe("true");
    await waitFor(() => {
      expect(canvas!.width).toBeGreaterThan(0);
      const pixels = canvas!
        .getContext("2d")!
        .getImageData(0, 0, canvas!.width, canvas!.height).data;
      expect(pixels.some((value, index) => index % 4 === 3 && value > 0)).toBe(
        true,
      );
    });
    const before = canvas!.toDataURL();
    const host = canvas!.parentElement!;
    const rect = host.getBoundingClientRect();
    host.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        pointerType: "mouse",
      }),
    );
    await waitFor(() => expect(canvas!.toDataURL()).not.toBe(before));
    host.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        detail: 1,
      }),
    );
    host.dispatchEvent(new PointerEvent("pointerleave"));
  },
};

export const DarkTheme: Story = { args: { colorScheme: "dark" } };
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};
