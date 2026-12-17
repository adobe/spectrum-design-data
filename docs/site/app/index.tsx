// Copyright 2026 Adobe. All rights reserved.
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { ColorScheme } from "./types";
import { isEditableEvent } from "./keyboard";
import { ExternalLink } from "./components/ExternalLink";
import { InfoTip } from "./components/InfoTip";
import { REPO_URL, SHEETS, TitleBlock } from "./components/TitleBlock";
import { buildProvenance, stats } from "./data";
import { useSiteLocation, type Navigate, type SiteSheet } from "./location";
import {
  OverlayProvider,
  type OverlayActions,
} from "./overlays/OverlayContext";
import type {
  ComponentDialogRequest,
  OverlayAnchor,
  OverlayState,
  TokenDialogRequest,
  TokenPopoverRequest,
} from "./overlays/types";
import { formatLocation } from "./router";
import s from "./site.module.css";
import { OverviewScene } from "./scenes/OverviewScene";
import "./swc";

const AiSetupScene = lazy(() =>
  import("./scenes/AiSetupScene").then((module) => ({
    default: module.AiSetupScene,
  })),
);
const ComponentsScene = lazy(() => import("./scenes/ComponentsScene"));
const TokensScene = lazy(() => import("./scenes/TokensScene"));
const VocabularyScene = lazy(() => import("./scenes/VocabularyScene"));
const PlatformsScene = lazy(() => import("./scenes/PlatformsScene"));
const GuidesScene = lazy(() => import("./scenes/GuidesScene"));
const SpecScene = lazy(() => import("./scenes/SpecScene"));
const SearchDialog = lazy(() => import("./search/SearchDialog"));
const TokenQuickPopover = lazy(() =>
  import("./overlays/TokenQuickPopover").then((m) => ({
    default: m.TokenQuickPopover,
  })),
);
const ComponentPreviewDialog = lazy(() =>
  import("./overlays/ComponentPreviewDialog").then((m) => ({
    default: m.ComponentPreviewDialog,
  })),
);
const TokenDetailDialog = lazy(() =>
  import("./overlays/TokenDetailDialog").then((m) => ({
    default: m.TokenDetailDialog,
  })),
);

const sheetTitle = (sheet: SiteSheet) => {
  const title =
    SHEETS.find((item) => item.id === sheet)?.title ?? "Spectrum Design Data";
  return sheet === "home" ? title : `${title} · Spectrum Design Data`;
};

const ECOSYSTEM_LINKS = [
  { label: "spectrum.adobe.com", href: "https://spectrum.adobe.com" },
  { label: "React Spectrum", href: "https://react-spectrum.adobe.com" },
  {
    label: "Spectrum Web Components",
    href: "https://spectrum-web-components.adobe.com",
  },
  { label: "GitHub", href: REPO_URL },
];

const MAX_OVERLAY_STACK = 4;

// Quiet blueprint: Blueprint's construction drawings without the marks that carry no information.
export default function SiteShell({
  colorScheme,
  onColorSchemeChange,
}: {
  colorScheme: ColorScheme;
  onColorSchemeChange: (scheme: ColorScheme) => void;
}) {
  const [location, navigate] = useSiteLocation();
  const sheet: SiteSheet = location.scene;
  const locationKey = formatLocation(location, import.meta.env.BASE_URL);
  const [overlayStack, setOverlayStack] = useState<{
    locationKey: string;
    items: Exclude<OverlayState, null>[];
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastDismissedRef = useRef<{
    tokenName: string;
    anchor: OverlayAnchor;
    at: number;
  } | null>(null);
  const originInvokerRef = useRef<HTMLElement | null>(null);
  const hadOverlayRef = useRef(false);

  const activeItems =
    overlayStack && overlayStack.locationKey === locationKey
      ? overlayStack.items
      : [];
  const overlay: OverlayState =
    activeItems.length > 0 ? activeItems[activeItems.length - 1] : null;
  const previousOverlay: OverlayState =
    activeItems.length > 1 ? activeItems[activeItems.length - 2] : null;

  const rememberInvoker = useCallback(() => {
    if (originInvokerRef.current) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      rootRef.current?.contains(active)
    ) {
      originInvokerRef.current = active;
    }
  }, []);

  // Native <dialog> returns focus to its invoker automatically. When stacked modals unmount
  // the intermediate invoker, rescue focus back to the original page control if it fell to body.
  useEffect(() => {
    const hasOverlay = overlay !== null;
    if (hadOverlayRef.current && !hasOverlay) {
      const invoker = originInvokerRef.current;
      originInvokerRef.current = null;
      if (invoker?.isConnected) {
        queueMicrotask(() => {
          const active = document.activeElement;
          if (!active || active === document.body) {
            invoker.focus({ preventScroll: true });
          }
        });
      }
    }
    hadOverlayRef.current = hasOverlay;
  }, [overlay]);

  const navigateWithTransition: Navigate = useCallback(
    (to, options) => {
      if (to.scene === sheet) {
        navigate(to, options);
        return;
      }
      // Sheet switch invalidates any saved overlay invoker on the old sheet.
      originInvokerRef.current = null;
      const focusMain = () => {
        const main = rootRef.current?.querySelector<HTMLElement>("#site-main");
        main?.focus({ preventScroll: true });
      };
      const prefersReduced =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false;
      const doc = document as Document & {
        startViewTransition?: (update: () => void) => {
          finished: Promise<void>;
        };
      };
      if (!prefersReduced && typeof doc.startViewTransition === "function") {
        const transition = doc.startViewTransition(() => {
          flushSync(() => navigate(to, options));
        });
        void transition.finished.catch(() => {}).finally(focusMain);
        return;
      }
      navigate(to, options);
      requestAnimationFrame(focusMain);
    },
    [navigate, sheet],
  );

  const closeOverlay = useCallback(() => {
    setOverlayStack(null);
  }, []);

  const popOverlay = useCallback(() => {
    setOverlayStack((current) => {
      if (
        !current ||
        current.locationKey !== locationKey ||
        current.items.length <= 1
      )
        return null;
      return { locationKey, items: current.items.slice(0, -1) };
    });
  }, [locationKey]);

  const openTokenPopover = useCallback(
    (request: Omit<TokenPopoverRequest, "kind">) => {
      const last = lastDismissedRef.current;
      if (last && performance.now() - last.at < 250) {
        const sameTrigger =
          request.anchor instanceof HTMLElement
            ? last.anchor === request.anchor
            : last.tokenName === request.tokenName;
        if (sameTrigger) {
          lastDismissedRef.current = null;
          return;
        }
      }
      lastDismissedRef.current = null;
      rememberInvoker();
      setOverlayStack({
        locationKey,
        items: [{ kind: "token-popover", ...request }],
      });
    },
    [locationKey, rememberInvoker],
  );

  const openComponentPreview = useCallback(
    (request: Omit<ComponentDialogRequest, "kind">) => {
      lastDismissedRef.current = null;
      rememberInvoker();
      setOverlayStack((current) => {
        const base =
          current && current.locationKey === locationKey
            ? current.items.filter((item) => item.kind !== "token-popover")
            : [];
        const next: Exclude<OverlayState, null> = {
          kind: "component-dialog",
          ...request,
        };
        return {
          locationKey,
          items: [...base, next].slice(-MAX_OVERLAY_STACK),
        };
      });
    },
    [locationKey, rememberInvoker],
  );

  const openTokenDetail = useCallback(
    (request: Omit<TokenDialogRequest, "kind">) => {
      lastDismissedRef.current = null;
      rememberInvoker();
      setOverlayStack((current) => {
        const base =
          current && current.locationKey === locationKey
            ? current.items.filter((item) => item.kind !== "token-popover")
            : [];
        const next: Exclude<OverlayState, null> = {
          kind: "token-dialog",
          ...request,
        };
        return {
          locationKey,
          items: [...base, next].slice(-MAX_OVERLAY_STACK),
        };
      });
    },
    [locationKey, rememberInvoker],
  );

  const openSearch = useCallback(() => {
    lastDismissedRef.current = null;
    rememberInvoker();
    setOverlayStack({ locationKey, items: [{ kind: "search" }] });
  }, [locationKey, rememberInvoker]);

  const overlayActions = useMemo<OverlayActions>(
    () => ({
      openTokenPopover,
      openComponentPreview,
      openTokenDetail,
      openSearch,
      popOverlay,
      closeOverlay,
      navigate: navigateWithTransition,
    }),
    [
      openTokenPopover,
      openComponentPreview,
      openTokenDetail,
      openSearch,
      popOverlay,
      closeOverlay,
      navigateWithTransition,
    ],
  );

  // Warm the search index after first paint, so the first search answers at once.
  useEffect(() => {
    const idle =
      window.requestIdleCallback ??
      ((run: () => void) => window.setTimeout(run, 1500));
    const handle = idle(
      () => void import("./search/docs").then((m) => m.loadSearchDocs()),
    );
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(handle);
  }, []);

  const openSearchRef = useRef(openSearch);
  useEffect(() => {
    openSearchRef.current = openSearch;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root || event.defaultPrevented) return;
      const isShortcut =
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k";
      const isSlash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isEditableEvent(event);
      if (isShortcut || isSlash) {
        event.preventDefault();
        openSearchRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      document.title = sheetTitle(sheet);
    });
    return () => {
      cancelled = true;
    };
  }, [sheet]);

  const changeColorScheme = useCallback(
    (next: ColorScheme) => {
      onColorSchemeChange(next);
      navigate({ ...location, colorScheme: next }, { replace: true });
    },
    [location, navigate, onColorSchemeChange],
  );

  const loading = (
    <div className={s.loading}>
      <swc-progress-circle label="Loading sheet" />
    </div>
  );

  return (
    <OverlayProvider value={overlayActions}>
      <div
        ref={rootRef}
        className={`${s.root} swc-theme swc-theme--${colorScheme}`}
        data-site-root=""
      >
        <div className={s.sheet}>
          <a
            href="#site-main"
            className={s.skipLink}
            onClick={(event) => {
              event.preventDefault();
              rootRef.current
                ?.querySelector<HTMLElement>("#site-main")
                ?.focus();
            }}
          >
            Skip to main content
          </a>
          <TitleBlock
            sheet={sheet}
            onSheetChange={(next) => {
              closeOverlay();
              navigateWithTransition({ scene: next });
            }}
            colorScheme={colorScheme}
            onColorSchemeChange={changeColorScheme}
            onSearch={openSearch}
          />
          <main id="site-main" tabIndex={-1} className={s.main} key={sheet}>
            <Suspense fallback={loading}>
              {location.scene === "home" && (
                <OverviewScene
                  navigate={navigateWithTransition}
                  onSearch={openSearch}
                />
              )}
              {location.scene === "component" && (
                <ComponentsScene
                  location={location}
                  navigate={navigateWithTransition}
                  colorScheme={colorScheme}
                />
              )}
              {location.scene === "tokens" && (
                <TokensScene
                  location={location}
                  navigate={navigateWithTransition}
                  colorScheme={colorScheme}
                />
              )}
              {location.scene === "ai" && (
                <AiSetupScene
                  location={location}
                  navigate={navigateWithTransition}
                />
              )}
              {location.scene === "vocab" && (
                <VocabularyScene
                  location={location}
                  navigate={navigateWithTransition}
                />
              )}
              {location.scene === "platforms" && (
                <PlatformsScene
                  location={location}
                  navigate={navigateWithTransition}
                />
              )}
              {location.scene === "guides" && (
                <GuidesScene
                  location={location}
                  navigate={navigateWithTransition}
                />
              )}
              {location.scene === "spec" && (
                <SpecScene
                  location={location}
                  navigate={navigateWithTransition}
                />
              )}
            </Suspense>
          </main>
          <footer className={s.footer}>
            <ul className={s.footerLinks} aria-label="Spectrum sites">
              {ECOSYSTEM_LINKS.map((link) => (
                <li key={link.href}>
                  <ExternalLink href={link.href}>{link.label}</ExternalLink>
                </li>
              ))}
            </ul>
            <p className={s.footerData}>
              <span>
                Build · adobe/spectrum-design-data {buildProvenance.commit} ·{" "}
                {buildProvenance.date} · tokens {stats.tokensVersion}
              </span>
              <InfoTip id="shell.dataSnapshot" label="Build provenance" />
            </p>
          </footer>
        </div>
        {overlay?.kind === "token-popover" ? (
          <Suspense fallback={null}>
            <TokenQuickPopover
              request={overlay}
              colorScheme={colorScheme}
              navigate={navigate}
              onClose={(source) => {
                if (source === "outside") {
                  lastDismissedRef.current = {
                    tokenName: overlay.tokenName,
                    anchor: overlay.anchor,
                    at: performance.now(),
                  };
                }
                closeOverlay();
              }}
            />
          </Suspense>
        ) : overlay?.kind === "component-dialog" ? (
          <Suspense fallback={null}>
            <ComponentPreviewDialog
              key={overlay.componentName}
              request={overlay}
              colorScheme={colorScheme}
              navigate={navigate}
              backLabel={
                previousOverlay?.kind === "token-dialog"
                  ? `Back to ${previousOverlay.tokenName}`
                  : previousOverlay?.kind === "component-dialog"
                    ? `Back to ${previousOverlay.componentName}`
                    : undefined
              }
              onBack={previousOverlay ? popOverlay : undefined}
              onClose={closeOverlay}
            />
          </Suspense>
        ) : overlay?.kind === "token-dialog" ? (
          <Suspense fallback={null}>
            <TokenDetailDialog
              key={overlay.tokenName}
              request={overlay}
              colorScheme={colorScheme}
              navigate={navigate}
              onClose={closeOverlay}
            />
          </Suspense>
        ) : overlay?.kind === "search" ? (
          <Suspense fallback={null}>
            <SearchDialog
              onClose={closeOverlay}
              onPick={(to) => {
                closeOverlay();
                navigateWithTransition(to);
              }}
            />
          </Suspense>
        ) : null}
      </div>
    </OverlayProvider>
  );
}
