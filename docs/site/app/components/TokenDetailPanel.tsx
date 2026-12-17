// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import { TIER_EXPLAINERS } from "../content/tierExplainers";
import { loadTokenTypes, useLoaded } from "../data";
import type { ColorScheme } from "../types";
import { CascadeElevation, type ColorFormat } from "../drawings/TokenDrawings";
import type { ComponentDialogRequest, OverlayAnchor } from "../overlays/types";
import s from "../site.module.css";
import t from "../scenes/TokensScene.module.css";
import type { TokenEntry, TokenTerms, TokenUse, UsageIndex } from "../types";
import { decodeTokenName, explainToken } from "../utils/tokenExplain";
import {
  TIER_LABEL,
  compactModeLabel,
  primaryMode,
  siblingGroup,
} from "../utils/tokens";
import { Choice } from "./Choice";
import { InfoTip } from "./InfoTip";
import { oneOf, usePersisted } from "./usePersisted";
import { TokenNameTitle } from "./TokenNameTitle";
import { TokenSpecimen } from "./TokenSpecimen";
import { useWidth } from "./useWidth";

export interface TokenDetailPanelProps {
  token: TokenEntry;
  tokens: readonly TokenEntry[];
  byName: Map<string, TokenEntry>;
  usage: UsageIndex;
  componentNames: Map<string, string>;
  tokenTerms: TokenTerms;
  colorScheme: ColorScheme;
  format: ColorFormat;
  setFormat: (format: ColorFormat) => void;
  onStepToken: (name: string) => void;
  onPeekToken: (
    name: string,
    anchor: OverlayAnchor,
    commitLabel: string,
  ) => void;
  onInspectComponent: (request: Omit<ComponentDialogRequest, "kind">) => void;
  hideTitle?: boolean;
  shareUrl?: string;
}

type CopyFormat = "spectrum" | "swc" | "json";

function copyText(token: TokenEntry, format: CopyFormat) {
  if (format === "spectrum") return `var(--spectrum-${token.name})`;
  if (format === "swc") return `var(--swc-${token.name})`;
  const values = Object.fromEntries(
    Object.entries(token.modes).map(([mode, value]) => [mode, value!.value]),
  );
  if (token.wireframe) values.wireframe = token.wireframe.value;
  return JSON.stringify(
    { name: token.name, type: token.type, values },
    null,
    2,
  );
}

// Components that reach this token through aliases, with the alias they come through.
function indirectUses(name: string, usage: UsageIndex) {
  const out: { via: string; use: TokenUse }[] = [];
  const seen = new Set([name]);
  let frontier = usage[name]?.referencedBy ?? [];
  for (let depth = 0; depth < 8 && frontier.length; depth++) {
    const next: string[] = [];
    for (const alias of frontier) {
      if (seen.has(alias)) continue;
      seen.add(alias);
      for (const use of usage[alias]?.usedBy ?? [])
        out.push({ via: alias, use });
      next.push(...(usage[alias]?.referencedBy ?? []));
    }
    frontier = next;
  }
  return out;
}

function groupUses<T extends { use: TokenUse }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    let bucket = map.get(row.use.component);
    if (!bucket) {
      bucket = [];
      map.set(row.use.component, bucket);
    }
    bucket.push(row);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

let lastDetailCopyMessage = "";

export function TokenDetailPanel({
  token,
  tokens,
  byName,
  usage,
  componentNames,
  tokenTerms,
  colorScheme,
  format,
  setFormat,
  onStepToken,
  onPeekToken,
  onInspectComponent,
  hideTitle = false,
  shareUrl,
}: TokenDetailPanelProps) {
  const [figRef, figWidth] = useWidth<HTMLDivElement>();
  const [copyFeedback, setCopyFeedback] = useState<{
    token: string;
    text: string;
  }>({ token: "", text: "" });
  const copyTimerRef = useRef<number | undefined>(undefined);
  const [previewScale, setPreviewScale] = usePersisted<"desktop" | "mobile">(
    "scale",
    "desktop",
    oneOf(["desktop", "mobile"] as const),
  );
  const [copyAs, setCopyAs] = usePersisted<CopyFormat>(
    "copyAs",
    "spectrum",
    oneOf(["spectrum", "swc", "json"] as const),
  );
  const [usesState, setUsesState] = useState<{
    token: string;
    keys: Set<string>;
  }>(() => ({ token: token.name, keys: new Set() }));
  const showAllUses =
    usesState.token === token.name ? usesState.keys : EMPTY_SET;
  const setShowAllUses = (updater: (prev: Set<string>) => Set<string>) =>
    setUsesState((prev) => ({
      token: token.name,
      keys: updater(prev.token === token.name ? prev.keys : new Set()),
    }));
  const tokenTypes = useLoaded(loadTokenTypes);
  const typeInfo = tokenTypes?.find((info) => info.type === token.type);
  const status = copyFeedback.token === token.name ? copyFeedback.text : "";

  useEffect(
    () => () => window.clearTimeout(copyTimerRef.current),
    [token.name],
  );

  const direct = useMemo(
    () =>
      groupUses(
        (usage[token.name]?.usedBy ?? []).map((use) => ({
          use,
          via: undefined as string | undefined,
        })),
      ),
    [token.name, usage],
  );
  const through = useMemo(
    () => groupUses(indirectUses(token.name, usage)),
    [token.name, usage],
  );
  const referencedBy = usage[token.name]?.referencedBy ?? [];
  const current =
    token.modes.desktop && token.modes.mobile
      ? previewScale
      : primaryMode(token, colorScheme);
  const tierOf = (name: string) => byName.get(name)?.tier;
  const anatomy = useMemo(
    () => decodeTokenName(token, tokenTerms),
    [token, tokenTerms],
  );
  const siblings = useMemo(() => siblingGroup(token, tokens), [token, tokens]);
  const hasChain = Object.values(token.modes).some((m) => m.chain.length > 0);
  const publicRefs = referencedBy.filter((name) => {
    const ref = byName.get(name);
    return ref && !ref.deprecated && !ref.private;
  });

  const copy = async (label: string, text: string) => {
    window.clearTimeout(copyTimerRef.current);
    const targetToken = token.name;
    let message = `Copied ${label}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      message = "Copy isn’t available here. Select the text instead.";
    }
    if (message === lastDetailCopyMessage) message += "\u00A0";
    lastDetailCopyMessage = message;
    setCopyFeedback({ token: targetToken, text: message });
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback((prev) =>
        prev.token === targetToken ? { token: targetToken, text: "" } : prev,
      );
    }, 2000);
  };

  const useRow = ({ use, via }: { use: TokenUse; via?: string }, i: number) => {
    const displayName = componentNames.get(use.component) ?? use.component;
    const contextNote = via
      ? `${displayName} reaches ${token.name} through ${via} (${use.context}).`
      : `${displayName} uses ${token.name} on ${use.part ?? "component"} (${use.context}).`;
    return (
      <li key={i}>
        <button
          type="button"
          className={s.textButton}
          onClick={() =>
            onInspectComponent({
              componentName: use.component,
              part: use.part,
              hotToken: token.name,
              drawOptions: use.options,
              contextNote,
            })
          }
        >
          {use.part ?? "component"}
        </button>{" "}
        <span>{use.context}</span>
        {use.options ? (
          <span className={s.tag}>
            {" "}
            {Object.entries(use.options)
              .map(([k, v]) => `${k} ${v}`)
              .join(", ")}
          </span>
        ) : null}
        {via ? <span className={s.tag}> via {via}</span> : null}
      </li>
    );
  };

  const hasScaleControl = Boolean(token.modes.desktop && token.modes.mobile);

  const copyActions = (
    <div className={t.detailActions}>
      <Choice<CopyFormat>
        legend="Copy as"
        size="xs"
        help="tokens.copyAs"
        value={copyAs === "swc" && !token.swcVar ? "spectrum" : copyAs}
        options={[
          { value: "spectrum", label: "--spectrum-*" },
          { value: "swc", label: "--swc-*", disabled: !token.swcVar },
          { value: "json", label: "JSON" },
        ]}
        onChange={setCopyAs}
      />
      <swc-button
        size="s"
        variant="secondary"
        fill-style="outline"
        onClick={() => {
          const fmt = copyAs === "swc" && !token.swcVar ? "spectrum" : copyAs;
          void copy(
            fmt === "json" ? "JSON" : "CSS variable",
            copyText(token, fmt),
          );
        }}
      >
        {copyAs === "json" ? "Copy JSON" : "Copy CSS var"}
      </swc-button>
      <swc-button
        size="s"
        variant="secondary"
        fill-style="outline"
        onClick={() => copy("name", token.name)}
      >
        Copy name
      </swc-button>
      {hideTitle ? (
        <swc-button
          size="s"
          variant="secondary"
          fill-style="outline"
          onClick={() => copy("link", shareUrl ?? window.location.href)}
        >
          Copy link
        </swc-button>
      ) : null}
      <span className={s.status} role="status">
        {status}
      </span>
    </div>
  );

  return (
    <div className={t.detailBody}>
      <div className={t.detailIntro}>
        {!hideTitle ? (
          <div className={t.detailHead}>
            <TokenNameTitle tokenName={token.name} parts={anatomy} />
            <swc-button
              className={t.copyLinkBtn}
              size="s"
              variant="secondary"
              fill-style="outline"
              onClick={() => copy("link", shareUrl ?? window.location.href)}
            >
              {status.startsWith("Copied link") ? "Copied link" : "Copy link"}
            </swc-button>
          </div>
        ) : null}
        <div className={t.detailAbout} data-site-token-about="">
          <p className={s.note}>
            {token.description
              ? token.description
              : explainToken(token, tokenTerms)}
          </p>
          <p className={t.detailMeta}>
            <span>
              {TIER_LABEL[token.tier]}
              <InfoTip
                label={`${TIER_LABEL[token.tier]} tier`}
                explainer={TIER_EXPLAINERS[token.tier]}
              />
            </span>
            {token.type ? (
              <>
                <span className={t.metaSep} aria-hidden="true">
                  ·
                </span>
                <span>
                  <code>{token.type}</code>
                  {typeInfo ? (
                    <InfoTip
                      label={`Type ${token.type}`}
                      explainer={{
                        title: typeInfo.title ?? token.type,
                        body: typeInfo.description ?? "",
                        link: {
                          label: "Read the schema on GitHub",
                          href: `https://github.com/adobe/spectrum-design-data/blob/main/${typeInfo.file}`,
                        },
                        source: typeInfo.file,
                      }}
                    />
                  ) : null}
                </span>
              </>
            ) : null}
          </p>
        </div>

        {token.deprecated ? (
          <p className={t.deprecated} data-site-deprecated="">
            Deprecated.{" "}
            {token.deprecated.renamed ? (
              <>
                Use{" "}
                <button
                  type="button"
                  className={`${s.textButton} ${s.mono}`}
                  onClick={(event) =>
                    onPeekToken(
                      token.deprecated!.renamed!,
                      event.currentTarget,
                      "Switch to replacement",
                    )
                  }
                >
                  {token.deprecated.renamed}
                </button>
                .{" "}
              </>
            ) : null}
            {token.deprecated.note ??
              (token.deprecated.renamed
                ? ""
                : "Deprecated with no replacement.")}
          </p>
        ) : null}

        {token.private ? (
          <div className={t.privateGuidance} data-site-private-guidance="">
            <span>
              <strong>Internal building block.</strong> Prefer a semantic or
              alias token in product UI so colors adapt cleanly across light and
              dark themes.
            </span>
            {publicRefs.length > 0 ? (
              <div className={t.privateLinks}>
                <span className={s.tag}>Semantic tokens using this:</span>
                {publicRefs.slice(0, 6).map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`${s.textButton} ${s.mono}`}
                    onClick={(event) =>
                      onPeekToken(
                        name,
                        event.currentTarget,
                        "Use this semantic token",
                      )
                    }
                  >
                    {name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {siblings ? (
          <div className={t.siblings} data-site-siblings={siblings.kind}>
            <h3 className={t.siblingsLabel}>
              {siblings.label}{" "}
              <span className={s.count}>{siblings.items.length}</span>
            </h3>
            <div className={t.siblingStrip}>
              {siblings.items.map((item) => {
                const mv =
                  item.token.modes[primaryMode(item.token, colorScheme)];
                return (
                  <button
                    key={item.token.name}
                    type="button"
                    className={t.siblingChip}
                    aria-pressed={item.token.name === token.name}
                    onClick={() => onStepToken(item.token.name)}
                  >
                    {item.token.kind === "color" && mv ? (
                      <span
                        className={s.swatch}
                        style={{ background: mv.value }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>{item.label}</span>
                    {item.token.kind !== "color" && mv ? (
                      <span className={t.siblingVal}>
                        {compactModeLabel(mv, format)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className={t.detailStage}>
        {hasScaleControl ? (
          <div className={t.detailControls}>
            <Choice<"desktop" | "mobile">
              legend="Preview scale"
              size="xs"
              help="tokens.scale"
              value={previewScale}
              options={[
                { value: "desktop", label: "Desktop" },
                { value: "mobile", label: "Mobile" },
              ]}
              onChange={setPreviewScale}
            />
          </div>
        ) : null}

        <TokenSpecimen
          token={token}
          byName={byName}
          colorScheme={colorScheme}
          scale={previewScale}
          format={format}
          setFormat={setFormat}
          onSelectLayer={onStepToken}
          onPeekToken={(name, anchor) =>
            onPeekToken(name, anchor, "Inspect full token")
          }
          actions={copyActions}
        />
      </div>

      <div className={t.cascadeSection}>
        <h3 className={t.subTitle}>
          How this token resolves{" "}
          <span className={s.count}>
            {hasChain
              ? "Specific intent to shared meaning to raw value · click any station to inspect"
              : "Direct value"}
          </span>
        </h3>
        <div className={t.figure} ref={figRef}>
          {figWidth > 0 ? (
            <CascadeElevation
              key={token.name}
              token={token}
              width={figWidth}
              current={current}
              tierOf={tierOf}
              format={format}
              onSelect={(name, anchor) =>
                onPeekToken(name, anchor, "Inspect full token")
              }
            />
          ) : null}
        </div>
      </div>

      <div className={t.uses}>
        <h3 className={t.subTitle}>
          Used by
          <InfoTip id="tokens.usedBy" label="Used by" />{" "}
          <span className={s.count}>
            {direct.length} direct
            {through.length > 0 ? ` · ${through.length} via aliases` : ""}
            {referencedBy.length > 0
              ? ` · ${referencedBy.length} referencing tokens`
              : ""}
          </span>
        </h3>
        {direct.length ? (
          <ul className={t.useList} data-site-used-by="">
            {direct.map(([component, rows]) => {
              const displayName = componentNames.get(component) ?? component;
              return (
                <li key={component}>
                  <button
                    type="button"
                    className={`${s.textButton} ${t.useComponent}`}
                    onClick={() =>
                      onInspectComponent({
                        componentName: component,
                        hotToken: token.name,
                        contextNote: `${displayName} binds ${token.name} across ${rows.length} ${rows.length === 1 ? "binding" : "bindings"}.`,
                      })
                    }
                  >
                    {displayName}
                  </button>
                  <ul className={t.useParts}>
                    {(showAllUses.has(`d:${component}`)
                      ? rows
                      : rows.slice(0, 12)
                    ).map(useRow)}
                  </ul>
                  {rows.length > 12 ? (
                    <ShowAll
                      shown={showAllUses.has(`d:${component}`)}
                      total={rows.length}
                      onToggle={() =>
                        setShowAllUses((prev) =>
                          toggled(prev, `d:${component}`),
                        )
                      }
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={s.note}>
            No component relationship points at this token directly.
          </p>
        )}
        {through.length ? (
          <swc-accordion quiet size="s" className={s.more}>
            <swc-accordion-item>
              <span slot="label">
                Through aliases{" "}
                <span className={s.tag}>{through.length} components</span>
              </span>
              <p className={s.note}>
                Reached through another token that aliases this one.
                <InfoTip id="tokens.throughAliases" label="Through aliases" />
              </p>
              <ul className={t.useList}>
                {through.map(([component, rows]) => {
                  const displayName =
                    componentNames.get(component) ?? component;
                  const vias = [...new Set(rows.map((r) => r.via))];
                  return (
                    <li key={component}>
                      <button
                        type="button"
                        className={`${s.textButton} ${t.useComponent}`}
                        onClick={() =>
                          onInspectComponent({
                            componentName: component,
                            hotToken: token.name,
                            contextNote: `${displayName} reaches ${token.name} through ${vias.join(", ")}.`,
                          })
                        }
                      >
                        {displayName}
                      </button>
                      <ul className={t.useParts}>
                        {(showAllUses.has(`t:${component}`)
                          ? rows
                          : rows.slice(0, 6)
                        ).map(useRow)}
                      </ul>
                      {rows.length > 6 ? (
                        <ShowAll
                          shown={showAllUses.has(`t:${component}`)}
                          total={rows.length}
                          onToggle={() =>
                            setShowAllUses((prev) =>
                              toggled(prev, `t:${component}`),
                            )
                          }
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </swc-accordion-item>
          </swc-accordion>
        ) : null}
        <h3 className={t.subTitle}>
          Referenced by{" "}
          <span className={s.count}>{referencedBy.length} tokens</span>
        </h3>
        {referencedBy.length ? (
          <ul className={t.refList}>
            {referencedBy.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className={`${s.textButton} ${s.mono}`}
                  onClick={(event) =>
                    onPeekToken(name, event.currentTarget, "Inspect full token")
                  }
                >
                  {name}
                </button>
                {byName.get(name)?.deprecated ? (
                  <span className={s.tag}> deprecated</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.note}>No token aliases this one.</p>
        )}
      </div>
    </div>
  );
}

const EMPTY_SET = new Set<string>();

const toggled = (set: Set<string>, key: string) => {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

function ShowAll({
  shown,
  total,
  onToggle,
}: {
  shown: boolean;
  total: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={s.textButton}
      aria-expanded={shown}
      onClick={onToggle}
    >
      {shown ? "Show fewer" : `Show all ${total} bindings`}
    </button>
  );
}
