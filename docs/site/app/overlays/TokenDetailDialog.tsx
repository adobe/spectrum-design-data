// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useState } from "react";
import type { ColorScheme } from "../types";
import { isEditableEvent } from "../keyboard";
import { TokenDetailPanel } from "../components/TokenDetailPanel";
import { oneOf, usePersisted } from "../components/usePersisted";
import {
  loadComponents,
  loadDeprecatedTokens,
  loadTokenTerms,
  loadTokens,
  loadUsage,
  useLoaded,
} from "../data";
import type { ColorFormat } from "../drawings/TokenDrawings";
import { parseLocation, type Navigate } from "../location";
import s from "../site.module.css";
import { formatLocation } from "../router";
import type { TokenEntry } from "../types";
import { TIER_LABEL } from "../utils/tokens";
import { tokenOpenLocation } from "./helpers";
import { ModalDialog } from "./ModalDialog";
import { useOverlays } from "./OverlayContext";
import m from "./TokenDetailDialog.module.css";
import type { TokenDialogRequest } from "./types";

interface Props {
  request: TokenDialogRequest;
  colorScheme: ColorScheme;
  navigate: Navigate;
  onClose: () => void;
}

function shareUrlFor(token: TokenEntry | null, fallbackName: string): string {
  const current = new URL(window.location.href);
  const currentLocation = parseLocation(current);
  const target = token
    ? tokenOpenLocation(token)
    : { scene: "tokens" as const, token: fallbackName };
  const href = formatLocation(
    { ...target, colorScheme: currentLocation.colorScheme },
    import.meta.env.BASE_URL,
  );
  return new URL(href, current.origin).toString();
}

export function TokenDetailDialog({
  request,
  colorScheme,
  navigate,
  onClose,
}: Props) {
  const [currentName, setCurrentName] = useState(request.tokenName);
  const [history, setHistory] = useState<string[]>([]);

  const liveTokens = useLoaded(loadTokens);
  const needDeprecated = Boolean(
    liveTokens && !liveTokens.some((t) => t.name === currentName),
  );
  const deprecatedTokens = useLoaded(loadDeprecatedTokens, needDeprecated);
  const tokens = useMemo(
    () =>
      liveTokens
        ? deprecatedTokens
          ? [...liveTokens, ...deprecatedTokens]
          : liveTokens
        : null,
    [liveTokens, deprecatedTokens],
  );
  const usage = useLoaded(loadUsage);
  const components = useLoaded(loadComponents);
  const tokenTerms = useLoaded(loadTokenTerms);
  const { openComponentPreview } = useOverlays();
  const [format, setFormat] = usePersisted<ColorFormat>(
    "format",
    "hex",
    oneOf<ColorFormat>(["hex", "rgb"]),
  );

  const byName = useMemo(
    () => (tokens ? new Map(tokens.map((x) => [x.name, x])) : null),
    [tokens],
  );
  const componentNames = useMemo(
    () =>
      components
        ? new Map(components.map((c) => [c.name, c.displayName]))
        : null,
    [components],
  );
  const token = byName?.get(currentName) ?? null;
  const stillLoading = !tokens || (needDeprecated && !deprecatedTokens);

  const neighbors = request.neighbors ?? [];
  const neighborIndex = neighbors.indexOf(currentName);
  const canStepNeighbors = neighbors.length > 1 && neighborIndex >= 0;
  const hasPrev = canStepNeighbors && neighborIndex > 0;
  const hasNext = canStepNeighbors && neighborIndex < neighbors.length - 1;
  const previousName =
    history.length > 0 ? history[history.length - 1] : undefined;

  useEffect(() => {
    if (!canStepNeighbors) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (isEditableEvent(event)) return;
      if (event.key === "ArrowLeft" && neighborIndex > 0) {
        event.preventDefault();
        setCurrentName(neighbors[neighborIndex - 1]);
      } else if (
        event.key === "ArrowRight" &&
        neighborIndex < neighbors.length - 1
      ) {
        event.preventDefault();
        setCurrentName(neighbors[neighborIndex + 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canStepNeighbors, neighborIndex, neighbors]);

  const handleBack = () => {
    if (!previousName) return;
    setHistory((prev) => prev.slice(0, -1));
    setCurrentName(previousName);
  };

  const handleDrillToken = (nextName: string) => {
    if (nextName === currentName) return;
    setHistory((prev) => [...prev, currentName]);
    setCurrentName(nextName);
  };

  const handleOpenInIndex = () => {
    if (request.onCommit) {
      request.onCommit(currentName);
      return;
    }
    onClose();
    navigate(
      token
        ? tokenOpenLocation(token)
        : { scene: "tokens", token: currentName },
    );
  };

  const headerMeta = token ? (
    <div className={m.badges}>
      <swc-badge size="s" variant="neutral" subtle>
        {TIER_LABEL[token.tier]}
      </swc-badge>
      {token.private ? (
        <swc-badge size="s" variant="neutral" subtle>
          Internal
        </swc-badge>
      ) : null}
      {token.deprecated ? (
        <swc-badge size="s" variant="notice" subtle>
          Deprecated
        </swc-badge>
      ) : null}
    </div>
  ) : null;

  const headerStart = previousName ? (
    <swc-action-button
      className={m.backButton}
      size="s"
      quiet
      onClick={handleBack}
    >
      Back to {previousName}
    </swc-action-button>
  ) : undefined;

  const footer = (
    <div className={m.footerBar}>
      {canStepNeighbors ? (
        <div className={m.stepper}>
          <swc-action-button
            size="s"
            quiet
            disabled={!hasPrev}
            aria-keyshortcuts="ArrowLeft"
            onClick={() =>
              hasPrev && setCurrentName(neighbors[neighborIndex - 1])
            }
          >
            Previous
          </swc-action-button>
          <span className={m.position}>
            {neighborIndex + 1} of {neighbors.length}
          </span>
          <swc-action-button
            size="s"
            quiet
            disabled={!hasNext}
            aria-keyshortcuts="ArrowRight"
            onClick={() =>
              hasNext && setCurrentName(neighbors[neighborIndex + 1])
            }
          >
            Next
          </swc-action-button>
        </div>
      ) : null}
      <div className={m.commit}>
        <swc-button variant="primary" size="s" onClick={handleOpenInIndex}>
          Open in Index
        </swc-button>
      </div>
    </div>
  );

  return (
    <ModalDialog
      title={currentName}
      titleClassName={s.mono}
      headerStart={headerStart}
      headerMeta={headerMeta}
      footer={footer}
      width="min(54rem, calc(100vw - var(--swc-spacing-400)))"
      dataAttrs={{ "data-site-token-dialog": currentName }}
      onClose={onClose}
    >
      {stillLoading ||
      !usage ||
      !components ||
      !tokenTerms ||
      !byName ||
      !componentNames ? (
        <div className={s.loading}>
          <swc-progress-circle label="Loading token details" />
        </div>
      ) : !token ? (
        <p className={s.note}>
          Token “{currentName}” was not found in this snapshot.
        </p>
      ) : (
        <TokenDetailPanel
          token={token}
          tokens={tokens}
          byName={byName}
          usage={usage}
          componentNames={componentNames}
          tokenTerms={tokenTerms}
          colorScheme={colorScheme}
          format={format}
          setFormat={setFormat}
          onStepToken={setCurrentName}
          onPeekToken={(name) => handleDrillToken(name)}
          onInspectComponent={openComponentPreview}
          hideTitle
          shareUrl={shareUrlFor(token, currentName)}
        />
      )}
    </ModalDialog>
  );
}
