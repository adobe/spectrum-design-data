// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useRef } from "react";
import { ZoomBar } from "./ZoomBar";
import { useCanvasPanZoom } from "../panels/design/useCanvasPanZoom";

function Fixture() {
  const stage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const canvas = useCanvasPanZoom(".sample");
  return (
    <div
      className={style({ backgroundColor: "layer-2", borderRadius: "lg" })}
      style={{ position: "relative", height: 320, overflow: "hidden" }}
    >
      <div
        ref={stage}
        aria-label="Canvas"
        style={{ position: "absolute", inset: 0 }}
        {...canvas.stageProps}
      >
        <div
          ref={content}
          data-testid="viewport"
          style={{ ...canvas.viewportStyle, transformOrigin: "0 0" }}
        >
          <div
            className="sample"
            style={{ width: 1200, height: 600, background: "silver" }}
          />
        </div>
      </div>
      <ZoomBar canvas={canvas} stage={stage} content={content} />
    </div>
  );
}

const meta = {
  title: "Components/Zoom bar",
  parameters: { layout: "padded" },
  render: () => <Fixture />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const zoom = canvas.getByRole("textbox", { name: "Zoom" });
    await expect(zoom).toHaveValue("100%");
    await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(zoom).toHaveValue("125%"));
    await userEvent.click(canvas.getByRole("button", { name: "Zoom out" }));
    await waitFor(() => expect(zoom).toHaveValue("100%"));
    await userEvent.clear(zoom);
    await userEvent.type(zoom, "150{Enter}");
    await waitFor(() => expect(zoom).toHaveValue("150%"));
    await userEvent.click(
      canvas.getByRole("button", { name: "Fit to screen" }),
    );
    await waitFor(() =>
      expect(
        Number.parseInt(String((zoom as HTMLInputElement).value)),
      ).toBeLessThan(100),
    );
    canvasElement.dataset.playComplete = "true";
  },
};
