// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef } from "react";
import type { Navigate, SiteLocation } from "../location";
import s from "./Longform.module.css";

export interface LongformHeading {
  id: string;
  depth: number;
  text: string;
}

const imageUrls = import.meta.glob("/src/assets/images/*.svg", {
  query: "?url",
  import: "default",
  eager: true,
}) as Record<string, string>;
const imageUrl = (file: string) => imageUrls[`/src/assets/images/${file}`];

// A heading to scroll to once the next long-form page renders, for links like spec:cascade#layers.
let pendingAnchor: string | null = null;
let lastLongformCopyMessage = "";

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function hydrateImages(html: string): string {
  return html.replace(
    /data-site-img="([a-z0-9-]+\.svg)"/g,
    (match, file: string) => {
      const url = imageUrl(file);
      return url
        ? `${match} src="${url}" loading="lazy" decoding="async"`
        : match;
    },
  );
}

// Turns a `data-site` target written by scripts/site-docs.mjs into a location.
export function qbTarget(target: string): {
  to: SiteLocation;
  anchor?: string;
} {
  const [sheetPart, rest = ""] = target.split(":");
  const [id, anchor] = rest.split("#");
  const slug = id || undefined;
  switch (sheetPart) {
    case "component":
      return { to: { scene: "component", component: slug } };
    case "tokens":
      return { to: { scene: "tokens" } };
    case "vocab":
      return { to: { scene: "vocab", file: slug } };
    case "spec":
      return { to: { scene: "spec", chapter: slug }, anchor };
    case "ai":
      return { to: { scene: "ai" } };
    case "guides":
      return { to: { scene: "guides", guide: slug }, anchor };
    case "platforms":
      return { to: { scene: "platforms" } };
    default:
      return { to: { scene: "home" } };
  }
}

export function scrollToHeading(container: HTMLElement | null, id: string) {
  const target = container?.querySelector<HTMLElement>(
    `[id="${CSS.escape(id)}"]`,
  );
  if (!target) return false;
  target.setAttribute("tabindex", "-1");
  target.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
  target.focus({ preventScroll: true });
  return true;
}

interface LongformProps {
  html: string;
  navigate: Navigate;
  // Called when a SPEC-### button in the text is pressed, with the button as the anchor.
  onRule?: (id: string, anchor: HTMLElement) => void;
  className?: string;
}

// Renders upstream Markdown that the build already turned into HTML. The HTML comes only from the
// pinned snapshot, never from user input. Links to other sheets move in place instead of leaving.
export function Longform({ html, navigate, onRule, className }: LongformProps) {
  const ref = useRef<HTMLDivElement>(null);
  const copyTimersRef = useRef<Map<HTMLElement, number>>(new Map());
  const onRuleRef = useRef(onRule);
  useEffect(() => {
    onRuleRef.current = onRule;
  });

  const renderedHtml = useMemo(() => hydrateImages(html), [html]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const timers = copyTimersRef.current;
    for (const img of root.querySelectorAll<HTMLImageElement>(
      "img[data-site-img]",
    )) {
      img.closest("figure, p")?.classList.add(s.plate);
    }
    const frames: { frame: HTMLElement; pre: HTMLPreElement }[] = [];
    for (const pre of root.querySelectorAll<HTMLPreElement>("pre")) {
      if (pre.parentElement?.classList.contains(s.codeFrame)) continue;
      const frame = document.createElement("div");
      frame.className = s.codeFrame;
      pre.replaceWith(frame);
      frame.append(pre);
      const actions = document.createElement("div");
      actions.className = s.codeCopy;
      const btn = document.createElement("swc-action-button");
      btn.setAttribute("quiet", "");
      btn.setAttribute("size", "s");
      btn.setAttribute("accessible-label", "Copy code");
      btn.dataset.qbCopyCode = "";
      btn.textContent = "Copy";
      const live = document.createElement("span");
      live.setAttribute("role", "status");
      live.setAttribute("aria-live", "polite");
      live.style.cssText =
        "position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
      actions.append(btn, live);
      frame.append(actions);
      frames.push({ frame, pre });
    }
    if (pendingAnchor) {
      const anchor = pendingAnchor;
      pendingAnchor = null;
      requestAnimationFrame(() => scrollToHeading(root, anchor));
    }
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      // Put each <pre> back where it was, so a rerun (StrictMode, or new html) wraps it again.
      for (const { frame, pre } of frames) frame.replaceWith(pre);
    };
  }, [renderedHtml]);

  return (
    <div
      ref={ref}
      className={`${s.longform} ${className ?? ""}`}
      onClick={(event) => {
        const el = event.target as HTMLElement;
        const copyBtn = el.closest<HTMLElement>("[data-site-copy-code]");
        if (copyBtn) {
          event.preventDefault();
          const pre = copyBtn.closest(`.${s.codeFrame}`)?.querySelector("pre");
          const text = pre?.textContent ?? "";
          const live = copyBtn.nextElementSibling as HTMLElement | null;
          const existingTimer = copyTimersRef.current.get(copyBtn);
          if (existingTimer !== undefined) window.clearTimeout(existingTimer);
          void (async () => {
            let ok: boolean;
            try {
              if (!navigator.clipboard?.writeText)
                throw new Error("Clipboard unavailable");
              await navigator.clipboard.writeText(text);
              ok = true;
            } catch {
              ok = false;
            }
            const label = ok ? "Copied" : "Copy failed";
            let announcement = label;
            if (announcement === lastLongformCopyMessage)
              announcement += "\u00A0";
            lastLongformCopyMessage = announcement;
            copyBtn.textContent = label;
            copyBtn.setAttribute("accessible-label", label);
            if (live) live.textContent = announcement;
            const timer = window.setTimeout(() => {
              copyBtn.textContent = "Copy";
              copyBtn.setAttribute("accessible-label", "Copy code");
              if (live) live.textContent = "";
              copyTimersRef.current.delete(copyBtn);
            }, 2000);
            copyTimersRef.current.set(copyBtn, timer);
          })();
          return;
        }
        const rule = el.closest<HTMLElement>("[data-site-rule]");
        if (rule && onRuleRef.current) {
          event.preventDefault();
          onRuleRef.current(rule.dataset.qbRule ?? "", rule);
          return;
        }
        const link = el.closest<HTMLAnchorElement>("a");
        if (!link) return;
        const qb = link.dataset.qb;
        if (qb !== undefined) {
          event.preventDefault();
          const { to, anchor } = qbTarget(qb);
          if (anchor && scrollToHeading(ref.current, anchor)) {
            pendingAnchor = null;
            navigate(to);
            return;
          }
          pendingAnchor = anchor ?? null;
          navigate(to);
          return;
        }
        const href = link.getAttribute("href") ?? "";
        if (href.startsWith("#") && href.length > 1) {
          event.preventDefault();
          scrollToHeading(ref.current, safeDecode(href.slice(1)));
        }
      }}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}

// The "On this page" list for a long-form page.
export function Contents({
  headings,
  containerId,
  label = "On this page",
}: {
  headings: readonly LongformHeading[];
  containerId: string;
  label?: string;
}) {
  if (headings.length < 2) return null;
  return (
    <nav className={s.contents} aria-label={label}>
      <p className={s.contentsTitle}>{label}</p>
      <ol>
        {headings.map((h) => (
          <li key={h.id} className={h.depth === 3 ? s.contentsSub : undefined}>
            <a
              href={`#${h.id}`}
              onClick={(event) => {
                event.preventDefault();
                scrollToHeading(document.getElementById(containerId), h.id);
              }}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
