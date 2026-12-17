// Copyright 2026 Adobe. All rights reserved.
import { useLayoutEffect, useRef, useState } from "react";
import s from "../site.module.css";

// The rendered inline size of an element, so drawings lay out in real CSS pixels and their
// hairlines and labels stay at token size instead of scaling with a viewBox.
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const style = getComputedStyle(element);
    const padX =
      (parseFloat(style.paddingLeft) || 0) +
      (parseFloat(style.paddingRight) || 0);
    setWidth(Math.max(0, Math.round(element.clientWidth - padX)));
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

// Text width in the drawing's own font, measured from an off-screen SVG text node.
export function useTextWidth(text: string, className: string) {
  const ref = useRef<SVGTextElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    let live = true;
    const measure = () => {
      if (live && node.isConnected) setWidth(node.getComputedTextLength());
    };
    measure();
    void document.fonts?.ready.then(measure);
    return () => {
      live = false;
    };
  }, [text, className]);
  const probe = (
    <svg className={`${s.probe} ${s.drawing}`} aria-hidden="true">
      <text ref={ref} className={className}>
        {text}
      </text>
    </svg>
  );
  return [width, probe] as const;
}
