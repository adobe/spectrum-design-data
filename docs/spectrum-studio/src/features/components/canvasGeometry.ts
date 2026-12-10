// Copyright 2026 Adobe. All rights reserved.

export interface CanvasBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const attribute = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`))?.[1];

/** The drawing's natural size in CSS pixels, from its width/height or viewBox. */
export function svgSize(svg: string): { width: number; height: number } | null {
  const tag = svg.match(/<svg\b[^>]*>/i)?.[0];
  if (!tag) return null;
  const width = Number.parseFloat(attribute(tag, "width") ?? "");
  const height = Number.parseFloat(attribute(tag, "height") ?? "");
  if (width > 0 && height > 0) return { width, height };
  const box = attribute(tag, "viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  return box && box.length === 4 && box[2] > 0 && box[3] > 0
    ? { width: box[2], height: box[3] }
    : null;
}

/**
 * Converts a box in drawing pixels to screen pixels at `zoom`. Only the
 * drawing scales; canvas controls placed at these points keep their own size.
 */
export const zoomBox = (box: CanvasBox, zoom: number): CanvasBox => ({
  x: box.x * zoom,
  y: box.y * zoom,
  w: box.w * zoom,
  h: box.h * zoom,
});
