// Copyright 2026 Adobe. All rights reserved.
// Renders the token headline with interactive decoded segments that open definition popovers on
// hover, keyboard focus, or tap without stealing focus or breaking heading text selection.
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import s from "../site.module.css";
import type { DecodedPart } from "../utils/tokenExplain";
import n from "./TokenNameTitle.module.css";

interface TokenNameTitleProps {
  tokenName: string;
  parts: readonly DecodedPart[];
}

const HOVER_OPEN_DELAY = 150;
const HOVER_CLOSE_DELAY = 180;

export function TokenNameTitle({ tokenName, parts }: TokenNameTitleProps) {
  const [openState, setOpenState] = useState<{
    token: string;
    index: number;
  } | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const activeIndex = openState?.token === tokenName ? openState.index : null;
  const wrapRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pointerFocusingRef = useRef<number | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const cardId = useId();
  buttonRefs.current.length = parts.length;

  const clearTimers = useCallback(() => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    openTimer.current = undefined;
    closeTimer.current = undefined;
  }, []);

  const positionCard = useCallback((index: number) => {
    const wrap = wrapRef.current;
    const btn = buttonRefs.current[index];
    if (!wrap || !btn) return;
    const wrapRect = wrap.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const cardW = Math.min(320, wrapRect.width);
    const rawLeft = btnRect.left - wrapRect.left;
    const left = Math.max(
      0,
      Math.min(rawLeft, Math.max(0, wrapRect.width - cardW)),
    );
    const top = btnRect.bottom - wrapRect.top + 8;
    setCoords({ top, left });
  }, []);

  const openImmediate = useCallback(
    (index: number) => {
      clearTimers();
      positionCard(index);
      setOpenState({ token: tokenName, index });
    },
    [clearTimers, positionCard, tokenName],
  );

  const closeImmediate = useCallback(() => {
    clearTimers();
    setOpenState(null);
  }, [clearTimers]);

  const scheduleOpen = useCallback(
    (index: number) => {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
      if (activeIndex !== null) {
        openImmediate(index);
        return;
      }
      window.clearTimeout(openTimer.current);
      openTimer.current = window.setTimeout(
        () => openImmediate(index),
        HOVER_OPEN_DELAY,
      );
    },
    [activeIndex, openImmediate],
  );

  const scheduleClose = useCallback(() => {
    window.clearTimeout(openTimer.current);
    openTimer.current = undefined;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(
      () => setOpenState(null),
      HOVER_CLOSE_DELAY,
    );
  }, []);

  useEffect(() => clearTimers, [tokenName, clearTimers]);

  // Close when clicking or tapping outside, pressing Escape (even when hover-opened), and reposition on resize.
  useEffect(() => {
    if (activeIndex === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && wrapRef.current?.contains(target)) return;
      closeImmediate();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeImmediate();
      }
    };
    const onResize = () => positionCard(activeIndex);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [activeIndex, closeImmediate, positionCard]);

  const activePart = activeIndex !== null ? parts[activeIndex] : undefined;

  return (
    <div ref={wrapRef} className={n.wrap} data-site-anatomy="">
      <h2 className={`${s.mono} ${n.title}`}>
        {parts.map((part, i) => (
          <Fragment key={`${part.text}-${i}`}>
            {i > 0 ? "-" : null}
            {part.term ? (
              <button
                ref={(el) => {
                  buttonRefs.current[i] = el;
                }}
                type="button"
                className={n.segment}
                data-site-anatomy-part={part.text}
                aria-expanded={activeIndex === i}
                aria-describedby={activeIndex === i ? cardId : undefined}
                onPointerDown={() => {
                  pointerFocusingRef.current = i;
                }}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "touch") scheduleOpen(i);
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType !== "touch") scheduleClose();
                }}
                onFocus={() => {
                  if (pointerFocusingRef.current === i) return;
                  openImmediate(i);
                }}
                onBlur={(event) => {
                  if (pointerFocusingRef.current === i)
                    pointerFocusingRef.current = null;
                  const next = event.relatedTarget as Node | null;
                  if (
                    next &&
                    (wrapRef.current?.contains(next) ||
                      popoverRef.current?.contains(next))
                  )
                    return;
                  closeImmediate();
                }}
                onClick={() => {
                  pointerFocusingRef.current = null;
                  if (activeIndex === i) closeImmediate();
                  else openImmediate(i);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && activeIndex !== null) {
                    event.preventDefault();
                    closeImmediate();
                  }
                }}
              >
                {part.text}
              </button>
            ) : (
              <span className={n.plainSegment}>{part.text}</span>
            )}
          </Fragment>
        ))}
      </h2>

      {activePart?.term ? (
        <div
          ref={popoverRef}
          id={cardId}
          role="tooltip"
          className={n.popover}
          data-site-anatomy-popover={activePart.text}
          style={{
            insetBlockStart: `${coords.top}px`,
            insetInlineStart: `${coords.left}px`,
          }}
          onPointerEnter={() => clearTimers()}
          onPointerLeave={() => scheduleClose()}
        >
          <span className={n.popoverRole}>{activePart.roleLabel}</span>
          <p className={n.popoverTitle}>{activePart.term.label}</p>
          <p className={n.popoverDesc}>{activePart.term.description}</p>
          <p className={n.popoverSource}>{activePart.term.source}</p>
        </div>
      ) : null}
    </div>
  );
}
