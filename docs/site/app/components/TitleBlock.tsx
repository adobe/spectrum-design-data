// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef } from "react";
import type { ColorScheme } from "../contract";
import type { QbSheet } from "../location";
import s from "../qb.module.css";
import { Shortcut } from "./Shortcut";

export const SHEETS: readonly { id: QbSheet; label: string; title: string }[] =
  [
    { id: "home", label: "Overview", title: "Spectrum Design Data" },
    { id: "component", label: "Components", title: "Components" },
    { id: "tokens", label: "Tokens", title: "Tokens" },
    { id: "vocab", label: "Vocabulary", title: "Vocabulary" },
    { id: "platforms", label: "Platforms", title: "Platforms" },
    { id: "guides", label: "Guides and tools", title: "Guides and tools" },
    { id: "ai", label: "AI setup", title: "AI setup" },
    { id: "spec", label: "Specification", title: "Specification" },
  ];

export const REPO_URL = "https://github.com/adobe/spectrum-design-data";

interface TitleBlockProps {
  sheet: QbSheet;
  onSheetChange: (sheet: QbSheet) => void;
  colorScheme: ColorScheme;
  onColorSchemeChange: (scheme: ColorScheme) => void;
  onSearch: () => void;
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);
export const SEARCH_SHORTCUT = isMac ? "⌘K" : "Ctrl+K";

// The Adobe mark, as the live site's favicon draws it, in the header's ink: black in the light
// theme and white in the dark theme.
export function AdobeMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 501.71 444.05"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="m297.58 444.05-36.45-101.4h-91.46l76.87-193.53 116.65 294.93h138.52L316.8 0H186.23L0 444.05Z"
      />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
      />
    </svg>
  );
}

// The drawing's title block: name, sheet tabs, search, the theme switch, and the repository.
export function TitleBlock({
  sheet,
  onSheetChange,
  colorScheme,
  onColorSchemeChange,
  onSearch,
}: TitleBlockProps) {
  const tabsRef = useRef<HTMLElementTagNameMap["swc-tabs"]>(null);
  const onSheetRef = useRef(onSheetChange);
  useEffect(() => {
    onSheetRef.current = onSheetChange;
  });
  useEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;
    const handle = () => onSheetRef.current(tabs.selected as QbSheet);
    tabs.addEventListener("change", handle);
    return () => tabs.removeEventListener("change", handle);
  }, []);

  const next: ColorScheme = colorScheme === "light" ? "dark" : "light";
  return (
    <header className={s.titleBlock}>
      <div className={s.tbBrand}>
        <a
          className={s.brand}
          href={import.meta.env.BASE_URL}
          aria-current={sheet === "home" ? "page" : undefined}
          onClick={(event) => {
            event.preventDefault();
            onSheetChange("home");
          }}
        >
          <AdobeMark className={s.brandMark} />
          <span>Spectrum Design Data</span>
        </a>
      </div>
      <nav className={s.tbNav} aria-label="Sheets">
        <swc-tabs
          ref={tabsRef}
          accessibleLabel="Sheets"
          selected={sheet}
          density="compact"
          data-scroll-fade="x"
        >
          {SHEETS.map((item) => (
            <swc-tab key={item.id} tab-id={item.id}>
              {item.label}
            </swc-tab>
          ))}
        </swc-tabs>
      </nav>
      <div className={s.tbSearch}>
        <button
          type="button"
          className={s.searchTrigger}
          onClick={onSearch}
          aria-keyshortcuts={isMac ? "Meta+K /" : "Control+K /"}
        >
          <span>Search everything</span>
          <Shortcut keys="mod+k" variant="subtle" size="M" />
        </button>
      </div>
      <div className={s.tbTheme}>
        <swc-action-button quiet onClick={() => onColorSchemeChange(next)}>
          {next === "dark" ? "Dark theme" : "Light theme"}
        </swc-action-button>
        <a
          className={`swc-ActionButton swc-ActionButton--quiet swc-ActionButton--iconOnly ${s.repoLink}`}
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Spectrum Design Data on GitHub (opens in new tab)"
          title="Spectrum Design Data on GitHub"
        >
          <GitHubMark />
        </a>
      </div>
    </header>
  );
}
