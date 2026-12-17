// Copyright 2026 Adobe. All rights reserved.
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { ColorScheme } from "../types";
import {
  AnimatedSelect,
  type AnimatedSelectOption,
} from "../components/AnimatedSelect";
import { Choice } from "../components/Choice";
import { Cell } from "../components/Sheet";
import { TokenDetailPanel } from "../components/TokenDetailPanel";
import {
  ColorsGallery,
  SizesGallery,
  TypographyGallery,
} from "../components/TokenGalleries";
import { TokenGraph } from "../components/TokenGraph";
import g from "../components/TokenGraph.module.css";
import { TokenPrimer } from "../components/TokenPrimer";
import { scrollWithin } from "../components/scrollWithin";
import { oneOf, usePersisted } from "../components/usePersisted";
import { useStepShortcut } from "../components/useStepShortcut";
import {
  loadComponents,
  loadDeprecatedTokens,
  loadTokenTerms,
  loadTokens,
  loadUsage,
  stats,
  useLoaded,
} from "../data";
import type { ColorFormat } from "../drawings/TokenDrawings";
import type {
  Navigate,
  SiteLocation,
  TokenFilter,
  TokenView,
} from "../location";
import { useOverlays } from "../overlays/OverlayContext";
import type { OverlayAnchor } from "../overlays/types";
import s from "../site.module.css";
import type {
  ComponentInfo,
  TokenEntry,
  TokenTerms,
  UsageIndex,
} from "../types";
import { nearestColors, parseColorQuery } from "../utils/colorMath";
import {
  JOB_LABEL,
  JOB_ORDER,
  KIND_LABEL,
  TIER_LABEL,
  TIER_ORDER,
  compactModeLabel,
  filterTokens,
  groupByTier,
  primaryMode,
} from "../utils/tokens";
import t from "./TokensScene.module.css";

type TokensLocation = Extract<SiteLocation, { scene: "tokens" }>;

interface Props {
  location: TokensLocation;
  navigate: Navigate;
  colorScheme: ColorScheme;
}

const DEFAULT_TOKEN = "accent-background-color-hover";

function FilterGlyph() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 4.5h14l-5.25 6v4.75l-3.5-1.75v-3L3 4.5Z"
      />
    </svg>
  );
}

export default function TokensScene(props: Props) {
  const liveTokens = useLoaded(loadTokens);
  const missingTarget = Boolean(
    props.location.token &&
    liveTokens &&
    !liveTokens.some((t) => t.name === props.location.token),
  );
  const needDeprecated = Boolean(
    props.location.filter?.deprecated || missingTarget,
  );
  const deprecatedTokens = useLoaded(loadDeprecatedTokens, needDeprecated);
  const usage = useLoaded(loadUsage);
  const components = useLoaded(loadComponents);
  const tokenTerms = useLoaded(loadTokenTerms);
  const tokens = useMemo(
    () =>
      liveTokens
        ? deprecatedTokens
          ? [...liveTokens, ...deprecatedTokens]
          : liveTokens
        : null,
    [liveTokens, deprecatedTokens],
  );
  if (
    !tokens ||
    !usage ||
    !components ||
    !tokenTerms ||
    (missingTarget && !deprecatedTokens)
  ) {
    return (
      <div className={s.loading}>
        <swc-progress-circle label="Loading tokens" />
      </div>
    );
  }
  return (
    <TokensSheet
      {...props}
      tokens={tokens}
      usage={usage}
      components={components}
      tokenTerms={tokenTerms}
    />
  );
}

function TokensSheet({
  location,
  navigate,
  colorScheme,
  tokens,
  usage,
  components,
  tokenTerms,
}: Props & {
  tokens: TokenEntry[];
  usage: UsageIndex;
  components: ComponentInfo[];
  tokenTerms: TokenTerms;
}) {
  const {
    openTokenPopover,
    openComponentPreview,
    openTokenDetail,
    closeOverlay,
  } = useOverlays();
  const byName = useMemo(
    () => new Map(tokens.map((x) => [x.name, x])),
    [tokens],
  );
  const componentNames = useMemo(
    () => new Map(components.map((c) => [c.name, c.displayName])),
    [components],
  );
  const filter = location.filter ?? {};
  const view: TokenView = location.view ?? "list";
  const selectedGraphToken = location.token
    ? byName.get(location.token)
    : undefined;
  const token =
    byName.get(location.token ?? "") ?? byName.get(DEFAULT_TOKEN) ?? tokens[0];
  const currentName =
    view === "graph" ? (selectedGraphToken?.name ?? "") : token.name;
  const [format, setFormat] = usePersisted<ColorFormat>(
    "format",
    "hex",
    oneOf<ColorFormat>(["hex", "rgb"]),
  );

  const listRef = useRef<HTMLDivElement>(null);
  const go = (patch: Partial<TokensLocation>, replace = false) =>
    navigate(
      {
        scene: "tokens",
        token: view === "graph" ? selectedGraphToken?.name : token.name,
        view: location.view,
        filter: location.filter,
        ...patch,
      } as TokensLocation,
      { replace },
    );
  const setFilter = (patch: TokenFilter) => {
    if (listRef.current) listRef.current.scrollTop = 0;
    const next = Object.fromEntries(
      Object.entries({ ...filter, ...patch }).filter(
        ([, v]) => v !== undefined && v !== "" && v !== false,
      ),
    );
    go({ filter: Object.keys(next).length ? next : undefined }, true);
  };

  const deferred = useDeferredValue(filter);
  const hidePrivate = !deferred.includePrivate && deferred.tier !== "palette";
  const results = useMemo(
    () => filterTokens(tokens, { ...deferred, hidePrivate }, usage),
    [tokens, deferred, hidePrivate, usage],
  );
  // In Colors gallery, include palette families alongside semantic/layer tokens so all color ramps render.
  const galleryTokens = useMemo(
    () =>
      view === "ramps"
        ? filterTokens(tokens, { ...deferred, hidePrivate: false }, usage)
        : results,
    [view, tokens, deferred, usage, results],
  );
  const hiddenPrivateMatches = useMemo(() => {
    if (!hidePrivate || results.length > 0 || !deferred.query?.trim()) return 0;
    return filterTokens(tokens, { ...deferred, hidePrivate: false }, usage)
      .length;
  }, [hidePrivate, results.length, deferred, tokens, usage]);
  const nearest = useMemo(() => {
    if (results.length > 0 || !deferred.query?.trim()) return null;
    const parsed = parseColorQuery(deferred.query);
    if (!parsed) return null;
    return {
      query: deferred.query.trim(),
      css: `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${parsed.a})`,
      matches: nearestColors(parsed, tokens, colorScheme, 5),
    };
  }, [results.length, deferred.query, tokens, colorScheme]);
  const groups = useMemo(() => groupByTier(results), [results]);
  const flat = useMemo(() => groups.flatMap((g) => g.tokens), [groups]);
  const position = flat.findIndex((x) => x.name === currentName);
  const [indexOpen, setIndexOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const step = (delta: number) => {
    if ((view !== "list" && view !== "graph") || flat.length === 0) return;
    const next =
      flat[(Math.max(position, 0) + delta + flat.length) % flat.length];
    if (next) go({ token: next.name }, true);
  };
  useStepShortcut(rootRef, step);
  const componentOptions = useMemo<AnimatedSelectOption[]>(() => {
    const bySlug = new Map(components.map((c) => [c.name, c]));
    const used = [
      ...new Set(
        Object.values(usage).flatMap((u) => u.usedBy.map((x) => x.component)),
      ),
    ];
    used.sort((a, b) =>
      (componentNames.get(a) ?? a).localeCompare(componentNames.get(b) ?? b),
    );
    const formatGroup = (cat: string | undefined) => {
      if (!cat) return "Other";
      const words = cat.replace(/-/g, " ");
      return words.charAt(0).toUpperCase() + words.slice(1);
    };
    return [
      { value: "", label: "Any" },
      ...used.map((name) => ({
        value: name,
        label: componentNames.get(name) ?? name,
        group: formatGroup(bySlug.get(name)?.category),
      })),
    ];
  }, [usage, components, componentNames]);
  const searchId = useId();
  const filtersPanelId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const advancedCount = [
    filter.tier,
    filter.kind,
    filter.component,
    filter.deprecated,
  ].filter(Boolean).length;
  const panelFilterCount =
    (filter.job ? 1 : 0) + (filter.includePrivate ? 1 : 0) + advancedCount;
  const filterToggleLabel = filtersOpen
    ? "Hide filters"
    : panelFilterCount > 0
      ? `Show filters (${panelFilterCount} active)`
      : "Show filters";
  const [moreOpen, setMoreOpen] = useState(true);
  const prevAdvancedCountRef = useRef(advancedCount);
  useEffect(() => {
    if (advancedCount > 0 && prevAdvancedCountRef.current === 0)
      setMoreOpen(true);
    prevAdvancedCountRef.current = advancedCount;
  }, [advancedCount]);
  const active =
    filter.query ||
    filter.job ||
    filter.kind ||
    filter.tier ||
    filter.component ||
    filter.deprecated ||
    filter.includePrivate;
  const livePublicCount = useMemo(
    () => tokens.filter((x) => !x.deprecated && !x.private).length,
    [tokens],
  );
  const total = filter.deprecated
    ? stats.tokens
    : hidePrivate
      ? livePublicCount
      : stats.live;

  const pickToken = (name: string, includePrivate?: boolean) => {
    const target = byName.get(name);
    const nextFilter: TokenFilter = { ...filter };
    if (target?.deprecated) nextFilter.deprecated = true;
    if (includePrivate || target?.private) nextFilter.includePrivate = true;
    const clean = Object.fromEntries(
      Object.entries(nextFilter).filter(
        ([, v]) => v !== undefined && v !== "" && v !== false,
      ),
    );
    setIndexOpen(false);
    go({ token: name, filter: Object.keys(clean).length ? clean : undefined });
  };

  const openInIndex = (name: string) => {
    closeOverlay();
    const target = byName.get(name);
    const nextFilter: TokenFilter = { ...filter };
    if (target?.deprecated) nextFilter.deprecated = true;
    if (target?.private) nextFilter.includePrivate = true;
    const clean = Object.fromEntries(
      Object.entries(nextFilter).filter(
        ([, v]) => v !== undefined && v !== "" && v !== false,
      ),
    );
    setIndexOpen(false);
    go({
      token: name,
      view: undefined,
      filter: Object.keys(clean).length ? clean : undefined,
    });
  };

  const pickFromPrimer = (name: string, includePrivate?: boolean) => {
    if (view === "list" || view === "graph") {
      pickToken(name, includePrivate);
      return;
    }
    openTokenDetail({ tokenName: name, onCommit: openInIndex });
  };

  const pickFromGallery = (name: string, neighbors: readonly string[]) => {
    openTokenDetail({ tokenName: name, neighbors, onCommit: openInIndex });
  };

  const peekInIndex = (
    name: string,
    anchor: OverlayAnchor,
    commitLabel: string,
  ) => {
    openTokenPopover({
      tokenName: name,
      anchor,
      commitLabel,
      onCommit: () => {
        closeOverlay();
        pickToken(name);
      },
    });
  };

  const activeSwatch =
    view === "graph" && !selectedGraphToken
      ? undefined
      : token.kind === "color"
        ? token.modes[primaryMode(token, colorScheme)]?.value
        : undefined;

  const switchView = (next: TokenView) => {
    const isGallery = next !== "list" && next !== "graph";
    const nextFilter =
      isGallery && (filter.job || filter.kind)
        ? Object.fromEntries(
            Object.entries({
              ...filter,
              job: undefined,
              kind: undefined,
            }).filter(([, v]) => v !== undefined && v !== "" && v !== false),
          )
        : location.filter;
    go(
      {
        token:
          next === "graph"
            ? location.token
              ? selectedGraphToken?.name
              : token.name
            : token.name,
        view: next === "list" ? undefined : next,
        filter:
          nextFilter && Object.keys(nextFilter).length ? nextFilter : undefined,
      },
      true,
    );
  };

  const moreFilters = (
    <details
      className={t.moreFilters}
      open={moreOpen}
      onToggle={(e) =>
        setMoreOpen((e.currentTarget as HTMLDetailsElement).open)
      }
    >
      <summary className={t.moreFiltersSummary}>
        More filters{advancedCount > 0 ? ` (${advancedCount})` : ""}
      </summary>
      <div className={t.moreFiltersBody}>
        <div className={s.field}>
          <span id={`${searchId}-component-label`} className={s.fieldLabel}>
            Component
          </span>
          <AnimatedSelect
            id={`${searchId}-component`}
            label="Component"
            labelledBy={`${searchId}-component-label`}
            options={componentOptions}
            value={filter.component ?? ""}
            onChange={(next) => setFilter({ component: next || undefined })}
            placeholder="Any"
            searchPlaceholder="Filter components..."
            emptyText="No matching components"
          />
        </div>
        <Choice
          legend="Tier"
          size="xs"
          value={filter.tier ?? "all"}
          options={[
            { value: "all", label: "All" },
            ...TIER_ORDER.map((tier) => ({
              value: tier,
              label: TIER_LABEL[tier],
            })),
          ]}
          onChange={(tier) =>
            setFilter({ tier: tier === "all" ? undefined : tier })
          }
        />
        <Choice
          legend="Kind"
          size="xs"
          value={filter.kind ?? "all"}
          options={[
            { value: "all", label: "All" },
            ...["color", "dimension", "number", "typography", "shadow"].map(
              (k) => ({ value: k, label: KIND_LABEL[k] }),
            ),
          ]}
          onChange={(kind) =>
            setFilter({ kind: kind === "all" ? undefined : kind })
          }
        />
        <Choice
          legend="Deprecated"
          size="xs"
          value={filter.deprecated ? "show" : "hide"}
          options={[
            { value: "hide", label: "Hide" },
            { value: "show", label: "Show" },
          ]}
          onChange={(value) =>
            setFilter({ deprecated: value === "show" || undefined })
          }
        />
      </div>
    </details>
  );

  const tokenListContent = (
    <div className={t.listSticky}>
      {results.length === 0 ? (
        <div className={t.empty}>
          <p className={s.note}>
            No token matches{" "}
            {filter.query ? `“${filter.query}”` : "these filters"}
            {hidePrivate
              ? " among UI-ready tokens"
              : filter.deprecated
                ? ""
                : " among live tokens"}
            .
          </p>
          <div className={s.actions}>
            {hiddenPrivateMatches > 0 ? (
              <swc-button
                size="s"
                variant="secondary"
                fill-style="outline"
                onClick={() => setFilter({ includePrivate: true })}
              >
                Include internal palette ({hiddenPrivateMatches})
              </swc-button>
            ) : null}
            {!filter.deprecated ? (
              <swc-button
                size="s"
                variant="secondary"
                fill-style="outline"
                onClick={() => setFilter({ deprecated: true })}
              >
                Include deprecated
              </swc-button>
            ) : null}
            <swc-button
              size="s"
              variant="secondary"
              fill-style="outline"
              onClick={() => go({ filter: undefined }, true)}
            >
              Clear filters
            </swc-button>
          </div>
          {nearest ? (
            <div className={t.nearest} data-site-nearest="">
              <p className={t.nearestTitle}>
                <span
                  className={t.nearestChip}
                  style={{ background: nearest.css }}
                  aria-hidden="true"
                />
                Closest Spectrum tokens to {nearest.query} ({colorScheme})
              </p>
              <ul className={t.nearestList}>
                {nearest.matches.map((match) => (
                  <li key={match.token.name}>
                    <button
                      type="button"
                      className={t.nearestItem}
                      onClick={() =>
                        pickToken(match.token.name, match.token.private)
                      }
                    >
                      <span className={`${s.mono} ${t.name}`}>
                        {match.token.name}
                        {match.token.private ? (
                          <span className={t.deprecatedTag}> palette</span>
                        ) : null}
                      </span>
                      <span className={t.nearestPair}>
                        <span
                          className={t.nearestChip}
                          style={{ background: nearest.css }}
                          aria-hidden="true"
                        />
                        <span
                          className={t.nearestChip}
                          style={{ background: match.value }}
                          aria-hidden="true"
                        />
                        <span className={s.tag}>{match.hex}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <TokenList
          listRef={listRef}
          groups={groups}
          current={currentName}
          colorScheme={colorScheme}
          format={format}
          onPick={(name, replace) => {
            if (!replace) setIndexOpen(false);
            go({ token: name }, replace);
          }}
        />
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={t.sheetStack}>
      <h1 className={s.srOnly}>Tokens</h1>
      <TokenPrimer
        tokens={tokens}
        colorScheme={colorScheme}
        onPickToken={pickFromPrimer}
      />
      <Cell
        className={t.viewBarCell}
        as="section"
        label="Tokens toolbar"
        order={1}
      >
        <div className={t.viewBar} data-site-view-bar="">
          <div className={`${s.field} ${t.viewSearch}`}>
            <label htmlFor={searchId} className={s.fieldLabel}>
              Filter tokens
            </label>
            <input
              id={searchId}
              className={s.input}
              type="search"
              value={filter.query ?? ""}
              placeholder="error text, rounded, #274DEA, 32px"
              onChange={(event) => setFilter({ query: event.target.value })}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <div className={t.viewControls}>
            <Choice<TokenView>
              legend="View"
              value={view}
              options={[
                { value: "list", label: "Index" },
                { value: "ramps", label: "Colors" },
                { value: "scale", label: "Sizes & space" },
                { value: "type", label: "Typography" },
                { value: "graph", label: "Graph" },
              ]}
              onChange={switchView}
            />
            <span className={t.filterToggleWrap}>
              <swc-action-button
                className={`${t.filterToggle} ${filtersOpen ? t.filterToggleActive : ""}`}
                quiet
                size="m"
                aria-expanded={filtersOpen ? "true" : "false"}
                aria-controls={filtersPanelId}
                accessibleLabel={filterToggleLabel}
                title={filterToggleLabel}
                data-site-token-filters-toggle=""
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <swc-icon slot="icon">
                  <FilterGlyph />
                </swc-icon>
              </swc-action-button>
              {!filtersOpen && panelFilterCount > 0 ? (
                <span className={t.filterActiveDot} aria-hidden="true" />
              ) : null}
            </span>
          </div>
          <p className={`${s.tag} ${t.viewCount}`} aria-live="polite">
            {results.length.toLocaleString("en-US")} of{" "}
            {total.toLocaleString("en-US")}
            {hidePrivate ? " UI-ready" : ""}
          </p>
        </div>
      </Cell>
      <div
        className={t.layout}
        data-view={view}
        data-filters-open={filtersOpen ? "" : undefined}
        data-index-open={indexOpen ? "" : undefined}
      >
        {filtersOpen ? (
          <Cell
            className={t.indexCell}
            as="section"
            label="Token filters"
            order={2}
          >
            <div
              id={filtersPanelId}
              className={t.index}
              data-site-token-filters=""
            >
              <div className={t.indexBody}>
                {view === "list" || view === "graph" ? (
                  <Choice
                    legend="Design job"
                    size="xs"
                    help="tokens.job"
                    value={filter.job ?? "all"}
                    options={[
                      { value: "all", label: "All" },
                      ...JOB_ORDER.map((job) => ({
                        value: job,
                        label: JOB_LABEL[job],
                      })),
                    ]}
                    onChange={(job) =>
                      setFilter({ job: job === "all" ? undefined : job })
                    }
                  />
                ) : null}
                {view !== "ramps" ? (
                  <Choice
                    legend="Scope"
                    size="xs"
                    help="tokens.scope"
                    value={filter.includePrivate ? "all" : "ui"}
                    options={[
                      { value: "ui", label: "UI-ready" },
                      { value: "all", label: "All (with palette)" },
                    ]}
                    onChange={(scope) =>
                      setFilter({
                        includePrivate: scope === "all" || undefined,
                      })
                    }
                  />
                ) : null}
                {moreFilters}
              </div>
            </div>
          </Cell>
        ) : null}

        {view === "list" || view === "graph" ? (
          <Cell
            className={t.mobileToggleCell}
            as="section"
            label="Token selector"
            order={2}
          >
            <button
              type="button"
              className={t.indexToggle}
              aria-expanded={indexOpen}
              data-site-token-index-toggle=""
              onClick={() => setIndexOpen((open) => !open)}
            >
              <span className={t.indexToggleName}>
                {activeSwatch ? (
                  <span
                    className={s.swatch}
                    style={{ background: activeSwatch }}
                    aria-hidden="true"
                  />
                ) : null}
                {view === "graph" && !selectedGraphToken
                  ? "Pick a token"
                  : token.name}
              </span>
              <span className={s.tag}>
                {position >= 0
                  ? `${position + 1} of ${flat.length.toLocaleString("en-US")}`
                  : `${flat.length.toLocaleString("en-US")} tokens`}{" "}
                · {indexOpen ? "Hide" : "Index"}
              </span>
            </button>
          </Cell>
        ) : null}

        {view === "list" ? (
          <Cell
            className={t.listCell}
            as="section"
            label="Token index"
            order={3}
          >
            {tokenListContent}
          </Cell>
        ) : null}

        {view === "graph" ? (
          <div className={`${t.chart} ${g.graphSplit}`}>
            <Cell
              className={`${g.listPane} ${indexOpen ? "" : g.listPaneClosed}`}
              as="section"
              label="Token index"
              order={3}
            >
              {tokenListContent}
            </Cell>
            <Cell
              className={`${s.figure} ${g.graphCell}`}
              as="figure"
              label={
                selectedGraphToken
                  ? `Dependency graph for ${selectedGraphToken.name}`
                  : "Dependency graph"
              }
              order={2}
            >
              <TokenGraph
                token={selectedGraphToken}
                byName={byName}
                usage={usage}
                componentNames={componentNames}
                colorScheme={colorScheme}
                onSelectToken={(name) =>
                  go({ token: name, view: "graph" }, true)
                }
              />
            </Cell>
          </div>
        ) : null}

        {view === "ramps" ? (
          <div className={t.chart}>
            <ColorsGallery
              tokens={galleryTokens}
              current={token.name}
              onPick={pickFromGallery}
              onClearFilters={() => go({ filter: undefined }, true)}
              hasFilter={Boolean(active)}
            />
          </div>
        ) : null}
        {view === "scale" ? (
          <div className={t.chart}>
            <SizesGallery
              tokens={galleryTokens}
              current={token.name}
              onPick={pickFromGallery}
              onClearFilters={() => go({ filter: undefined }, true)}
              hasFilter={Boolean(active)}
            />
          </div>
        ) : null}
        {view === "type" ? (
          <div className={t.chart}>
            <TypographyGallery
              tokens={galleryTokens}
              current={token.name}
              onPick={pickFromGallery}
              onClearFilters={() => go({ filter: undefined }, true)}
              hasFilter={Boolean(active)}
            />
          </div>
        ) : null}

        {view === "list" ? (
          <Cell
            className={t.detail}
            as="section"
            label={`Token ${token.name}`}
            order={2}
          >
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
              onStepToken={(name) => go({ token: name }, true)}
              onPeekToken={peekInIndex}
              onInspectComponent={openComponentPreview}
            />
          </Cell>
        ) : null}
      </div>
    </div>
  );
}

function TokenList({
  listRef,
  groups,
  current,
  colorScheme,
  format,
  onPick,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  groups: { tier: string; tokens: TokenEntry[] }[];
  current: string;
  colorScheme: ColorScheme;
  format: ColorFormat;
  onPick: (name: string, replace: boolean) => void;
}) {
  const id = useId();
  const flat = groups.flatMap((g) => g.tokens);
  const optionId = (name: string) => `${id}-${name}`;
  useEffect(() => {
    scrollWithin(
      listRef.current,
      listRef.current?.querySelector<HTMLElement>(
        `[id="${CSS.escape(optionId(current))}"]`,
      ) ?? null,
    );
  }, [current, id]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = flat.findIndex((x) => x.name === current);
    const to = (i: number) => {
      event.preventDefault();
      const next = flat[Math.min(flat.length - 1, Math.max(0, i))];
      if (next) onPick(next.name, true);
    };
    if (event.key === "ArrowDown") to(index + 1);
    else if (event.key === "ArrowUp") to(index - 1);
    else if (event.key === "Home") to(0);
    else if (event.key === "End") to(flat.length - 1);
  };
  return (
    <div
      ref={listRef}
      className={`${s.listbox} ${t.list}`}
      role="listbox"
      tabIndex={0}
      aria-label="Tokens"
      aria-activedescendant={
        flat.some((x) => x.name === current) ? optionId(current) : undefined
      }
      onKeyDown={onKeyDown}
      data-site-token-list=""
      data-scroll-fade="y"
    >
      {groups.map((group) => (
        <div
          key={group.tier}
          role="group"
          aria-labelledby={`${id}-${group.tier}`}
          className={t.group}
        >
          <p id={`${id}-${group.tier}`} className={s.groupLabel}>
            {TIER_LABEL[group.tier as keyof typeof TIER_LABEL]}{" "}
            <span className={s.tag}>{group.tokens.length}</span>
          </p>
          {group.tokens.map((x) => {
            const mode = x.modes[primaryMode(x, colorScheme)];
            return (
              <div
                key={x.name}
                id={optionId(x.name)}
                role="option"
                aria-selected={x.name === current}
                className={`${s.option} ${t.option}`}
                onClick={() => onPick(x.name, false)}
              >
                <span className={`${s.optionName} ${s.mono} ${t.name}`}>
                  {x.name}
                  {x.deprecated ? (
                    <span className={t.deprecatedTag}> deprecated</span>
                  ) : null}
                </span>
                <span className={s.optionMeta}>
                  {x.kind === "color" && mode ? (
                    <span
                      className={s.swatch}
                      style={{ background: mode.value }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className={s.optionMetaText}>
                    {mode ? compactModeLabel(mode, format) : ""}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
