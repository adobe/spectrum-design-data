// Copyright 2026 Adobe. All rights reserved.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { ColorScheme } from "../types";
import { Choice } from "../components/Choice";
import { InfoTip } from "../components/InfoTip";
import { U } from "../components/marks";
import { scrollWithin } from "../components/scrollWithin";
import { Cell } from "../components/Sheet";
import { useStepShortcut } from "../components/useStepShortcut";
import { useWidth } from "../components/useWidth";
import { loadBehaviors, loadComponents, useLoaded } from "../data";
import { ComponentPlan } from "../drawings/ComponentPlan";
import { solve } from "../engine/loadEngine";
import type {
  ComponentSection,
  DrawConfig,
  Navigate,
  SiteLocation,
} from "../location";
import { useOverlays } from "../overlays/OverlayContext";
import { ResponsivePopover } from "../overlays/ResponsivePopover";
import s from "../site.module.css";
import type { Behavior, ComponentInfo } from "../types";
import {
  defaultDraw,
  isAllowed,
  optionControls,
  optionLabel,
  repair,
  sceneRequest,
  sizeLabel,
  sizesOf,
  stateLabel,
  statesOf,
  type DrawState,
} from "../utils/componentOptions";
import {
  componentSections,
  hasAccessibilityFacts,
  partitionGuidelines,
} from "../utils/componentSummary";
import { sceneToPlan, type Scene } from "../utils/plan";
import {
  baselineDrawForDiff,
  diffSpecRows,
  type SpecRow,
} from "../utils/specDiff";
import { mergeSymmetricSpecRows } from "../utils/specTokens";
import { ComponentHeader } from "./components/ComponentHeader";
import {
  AccessibilitySection,
  OptionsSchedule,
} from "./components/ComponentReference";
import { GuidelinesTab } from "./components/GuidelinesTab";
import {
  InspectorTabs,
  type InspectorTabPanel,
} from "./components/InspectorTabs";
import { TokensTab } from "./components/TokensTab";
import c from "./ComponentsScene.module.css";

type ComponentLocation = Extract<SiteLocation, { scene: "component" }>;

interface Props {
  location: ComponentLocation;
  navigate: Navigate;
  colorScheme: ColorScheme;
}

const CATEGORY_ORDER = [
  "actions",
  "inputs",
  "navigation",
  "containers",
  "feedback",
  "status",
  "typography",
  "data-visualization",
];
const WIDE_SCENE_THRESHOLD_PX = 460;
const PARTS_COLLAPSE_THRESHOLD = 8;

const categoryLabel = (category: string) => {
  const words = category.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function matchesQuery(component: ComponentInfo, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    component.name,
    component.displayName,
    component.category,
    ...component.anatomy.map((a) => a.name),
    ...component.states,
    ...Object.entries(component.options).flatMap(([key, spec]) => [
      key,
      ...(spec.values ?? []).map((v) => v.value),
    ]),
  ].some((word) => String(word).toLowerCase().includes(q));
}

function toDraw(
  component: ComponentInfo,
  config: DrawConfig | undefined,
): DrawState {
  const base = defaultDraw(component);
  const draw: DrawState = {
    size:
      config?.size && sizesOf(component).includes(config.size)
        ? config.size
        : base.size,
    scale: config?.scale ?? base.scale,
    state:
      config?.state && statesOf(component).includes(config.state)
        ? config.state
        : base.state,
    options: config?.options ?? {},
  };
  return repair(component, draw);
}

function toConfig(
  component: ComponentInfo,
  draw: DrawState,
): DrawConfig | undefined {
  const base = defaultDraw(component);
  const config: DrawConfig = {};
  if (draw.size !== base.size) config.size = draw.size;
  if (draw.scale !== base.scale) config.scale = draw.scale;
  if (draw.state !== base.state) config.state = draw.state;
  if (Object.keys(draw.options).length) config.options = draw.options;
  return Object.keys(config).length ? config : undefined;
}

export default function ComponentsScene({
  location,
  navigate,
  colorScheme,
}: Props) {
  const components = useLoaded(loadComponents);
  if (!components) {
    return (
      <div className={s.loading}>
        <swc-progress-circle label="Loading components" />
      </div>
    );
  }
  return (
    <ComponentsSheet
      components={components}
      location={location}
      navigate={navigate}
      colorScheme={colorScheme}
    />
  );
}

const isArchived = (component: ComponentInfo) =>
  Boolean(component.lifecycle?.deprecatedIn);

function ComponentsSheet({
  components,
  location,
  navigate,
  colorScheme,
}: Props & { components: ComponentInfo[] }) {
  const behaviors = useLoaded(loadBehaviors);
  const byName = useMemo(
    () => new Map(components.map((x) => [x.name, x])),
    [components],
  );
  const component =
    byName.get(location.component ?? "") ??
    byName.get("button") ??
    components[0];
  const behavior = behaviors?.[component.name];
  const query = location.query ?? "";
  const showArchived = Boolean(location.archived || isArchived(component));
  const draw = toDraw(component, location.draw);
  const [indexOpen, setIndexOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const partsStripRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const go = (patch: Partial<ComponentLocation>, replace = false) =>
    navigate(
      {
        scene: "component",
        component: component.name,
        query: query || undefined,
        archived: location.archived,
        section: location.section,
        ...patch,
      } as ComponentLocation,
      { replace },
    );

  const setDraw = (next: DrawState, keep?: string) =>
    go(
      {
        part: location.part,
        draw: toConfig(component, repair(component, next, keep)),
      },
      true,
    );

  const onArchived = (next: boolean) => {
    if (!next && isArchived(component)) {
      go(
        {
          component: "button",
          archived: undefined,
          part: undefined,
          draw: undefined,
        },
        true,
      );
    } else {
      go({ archived: next || undefined }, true);
    }
  };

  const openComponentFull = (name: string) => {
    const target = byName.get(name);
    const keepQuery =
      query && target && matchesQuery(target, query) ? query : undefined;
    const nextArchived =
      target && isArchived(target) ? true : location.archived;
    navigate({
      scene: "component",
      component: name,
      query: keepQuery,
      archived: nextArchived,
    });
  };

  // Index order: drawn categories, live undrawn components, then archived entries when shown.
  const groups = useMemo(() => {
    const visible = components.filter(
      (x) => matchesQuery(x, query) && (showArchived || !isArchived(x)),
    );
    const drawnGroups = CATEGORY_ORDER.map((category) => ({
      id: category,
      label: categoryLabel(category),
      items: visible.filter(
        (x) => x.hasVisual && !isArchived(x) && x.category === category,
      ),
    }));
    const other = visible.filter(
      (x) =>
        x.hasVisual && !isArchived(x) && !CATEGORY_ORDER.includes(x.category),
    );
    if (other.length)
      drawnGroups.push({ id: "other", label: "Other", items: other });
    drawnGroups.push({
      id: "undrawn",
      label: "Not drawn yet",
      items: visible.filter((x) => !x.hasVisual && !isArchived(x)),
    });
    if (showArchived)
      drawnGroups.push({
        id: "archived",
        label: "Archived",
        items: visible.filter((x) => isArchived(x)),
      });
    return drawnGroups.filter((g) => g.items.length > 0);
  }, [components, query, showArchived]);

  const hasArchivedMatches = useMemo(
    () =>
      !showArchived &&
      query.trim() !== "" &&
      components.some((x) => isArchived(x) && matchesQuery(x, query)),
    [components, query, showArchived],
  );
  const flat = groups.flatMap((g) => g.items);
  const position = flat.indexOf(component);

  const step = (delta: number) => {
    if (flat.length === 0) return;
    const next =
      flat[(Math.max(position, 0) + delta + flat.length) % flat.length];
    go(
      {
        component: next.name,
        part: undefined,
        draw: undefined,
        guideline: undefined,
      },
      true,
    );
  };

  useStepShortcut(rootRef, step);

  const selectSection = (section: ComponentSection) => {
    navigate(
      {
        ...location,
        component: component.name,
        section: section === "drawing" ? undefined : section,
        guideline: undefined,
      },
      { replace: true },
    );
  };

  const selectPart = (part: string | undefined) =>
    go({ part, draw: location.draw }, true);

  return (
    <div
      ref={rootRef}
      className={c.layout}
      data-index-open={indexOpen || undefined}
      data-rail-collapsed={railCollapsed || undefined}
    >
      <Cell as="aside" className={c.indexCell} label="Components" order={0}>
        <div className={c.indexSticky}>
          <button
            type="button"
            className={c.indexToggle}
            aria-expanded={indexOpen}
            onClick={() => setIndexOpen((open) => !open)}
          >
            <span className={c.indexToggleName}>{component.displayName}</span>
            <span className={s.tag}>
              {position >= 0
                ? `${position + 1} of ${flat.length}`
                : `${flat.length} matching`}
            </span>
          </button>
          <div className={c.indexBody}>
            <IndexList
              groups={groups}
              current={component.name}
              query={query}
              showArchived={showArchived}
              hasArchivedMatches={hasArchivedMatches}
              onQuery={(q) =>
                navigate(
                  {
                    ...location,
                    component: component.name,
                    query: q || undefined,
                  },
                  { replace: true },
                )
              }
              onArchived={onArchived}
              onPick={(name, replace) => {
                go(
                  {
                    component: name,
                    part: undefined,
                    draw: undefined,
                    guideline: undefined,
                  },
                  replace,
                );
                if (!replace) setIndexOpen(false);
              }}
            />
          </div>
        </div>
      </Cell>

      <div className={c.body}>
        <ComponentHeader
          component={component}
          byName={byName}
          canStep={flat.length > 1}
          onStep={step}
          railCollapsed={railCollapsed}
          onToggleRail={() => setRailCollapsed((prev) => !prev)}
          onSelectSection={selectSection}
          draw={component.hasVisual ? draw : undefined}
          onChangeDraw={component.hasVisual ? setDraw : undefined}
          selectedPart={location.part}
          onSelectPart={component.hasVisual ? selectPart : undefined}
          onOpenFull={openComponentFull}
          onOpenCalendar={() =>
            navigate({ scene: "component", component: "calendar" })
          }
        />

        {component.hasVisual ? (
          <DrawnWorkspace
            key={component.name}
            component={component}
            behavior={behavior}
            draw={draw}
            setDraw={setDraw}
            selectedPart={location.part}
            onPart={(part) => go({ part, draw: location.draw }, true)}
            colorScheme={colorScheme}
            onOpenFull={openComponentFull}
            byName={byName}
            locationSection={location.section}
            onSelectSection={selectSection}
            guideline={location.guideline}
            partsStripRef={partsStripRef}
          />
        ) : (
          <UndrawnWorkspace
            key={component.name}
            component={component}
            behavior={behavior}
            colorScheme={colorScheme}
            scale={location.draw?.scale ?? "desktop"}
            onScale={(scale) =>
              go(
                {
                  part: location.part,
                  draw: scale === "desktop" ? undefined : { scale },
                },
                true,
              )
            }
            selectedPart={location.part}
            onPart={(part) => go({ part, draw: location.draw }, true)}
            onOpenFull={openComponentFull}
            byName={byName}
            locationSection={location.section}
            onSelectSection={selectSection}
            guideline={location.guideline}
            partsStripRef={partsStripRef}
          />
        )}
      </div>
    </div>
  );
}

interface IndexListProps {
  groups: { id: string; label: string; items: ComponentInfo[] }[];
  current: string;
  query: string;
  showArchived: boolean;
  hasArchivedMatches: boolean;
  onQuery: (query: string) => void;
  onArchived: (show: boolean) => void;
  onPick: (name: string, replace: boolean) => void;
}

// A listbox where selection follows focus, so arrow keys step the drawing one component at a time.
function IndexList({
  groups,
  current,
  query,
  showArchived,
  hasArchivedMatches,
  onQuery,
  onArchived,
  onPick,
}: IndexListProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const flat = groups.flatMap((g) => g.items);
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
    <>
      <div className={s.field}>
        <label className={s.fieldLabel} htmlFor={`${id}-filter`}>
          Filter components
        </label>
        <input
          id={`${id}-filter`}
          className={s.input}
          type="search"
          value={query}
          placeholder="Name, part, or option"
          onChange={(event) => {
            if (listRef.current) listRef.current.scrollTop = 0;
            onQuery(event.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {flat.length === 0 ? (
        <div className={c.empty}>
          <p className={s.note}>
            No component matches “{query}”
            {showArchived ? "" : " among live components"}.
          </p>
          <div className={s.actions}>
            {hasArchivedMatches ? (
              <swc-button
                size="s"
                variant="secondary"
                fill-style="outline"
                onClick={() => onArchived(true)}
              >
                Include archived
              </swc-button>
            ) : null}
            <swc-button
              size="s"
              variant="secondary"
              fill-style="outline"
              onClick={() => onQuery("")}
            >
              Clear filter
            </swc-button>
          </div>
        </div>
      ) : (
        <div
          ref={listRef}
          className={`${s.listbox} ${c.listbox}`}
          role="listbox"
          tabIndex={0}
          aria-label="Components"
          aria-activedescendant={
            flat.some((x) => x.name === current) ? optionId(current) : undefined
          }
          onKeyDown={onKeyDown}
          data-site-index=""
          data-scroll-fade="y"
        >
          {groups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={`${id}-${group.id}`}
            >
              <p id={`${id}-${group.id}`} className={s.groupLabel}>
                {group.label}{" "}
                <span className={s.tag}>{group.items.length}</span>
              </p>
              {group.items.map((x) => (
                <div
                  key={x.name}
                  id={optionId(x.name)}
                  role="option"
                  aria-selected={x.name === current}
                  className={s.option}
                  onClick={() => onPick(x.name, false)}
                >
                  <span className={s.optionName}>{x.displayName}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

interface DrawnWorkspaceProps {
  component: ComponentInfo;
  behavior: Behavior | undefined;
  draw: DrawState;
  setDraw: (next: DrawState, keep?: string) => void;
  selectedPart?: string;
  onPart: (part: string | undefined) => void;
  colorScheme: ColorScheme;
  onOpenFull: (name: string) => void;
  byName: Map<string, ComponentInfo>;
  locationSection?: ComponentSection;
  onSelectSection: (section: ComponentSection) => void;
  guideline?: number;
  partsStripRef: React.RefObject<HTMLDivElement | null>;
}

function DrawnWorkspace({
  component,
  behavior,
  draw,
  setDraw,
  selectedPart,
  onPart,
  colorScheme,
  onOpenFull,
  byName,
  locationSection,
  onSelectSection,
  guideline,
  partsStripRef,
}: DrawnWorkspaceProps) {
  const { openTokenPopover } = useOverlays();
  const request = sceneRequest(component, draw, colorScheme);
  const requestKey = JSON.stringify(request);
  const baseline = useMemo(
    () => baselineDrawForDiff(component, draw),
    [component, draw],
  );
  const baselineKey = useMemo(
    () =>
      baseline
        ? JSON.stringify(sceneRequest(component, baseline.draw, colorScheme))
        : null,
    [component, baseline, colorScheme],
  );
  const [result, setResult] = useState<
    { key: string; scene: Scene } | { key: string; error: string } | null
  >(null);
  const [baselineResult, setBaselineResult] = useState<{
    key: string;
    scene: Scene;
  } | null>(null);
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();
  const [hoverPart, setHoverPart] = useState<string | undefined>();
  const [hotToken, setHotToken] = useState<string | undefined>();
  const [fontSize, setFontSize] = useState(12);
  const [stageOverride, setStageOverride] = useState<boolean | null>(null);
  const [configAnchor, setConfigAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let live = true;
    const started = performance.now();
    solve(JSON.parse(requestKey)).then(
      (scene) => {
        if (!live) return;
        setResult({ key: requestKey, scene });
        performance.measure("site-draw", {
          start: started,
          end: performance.now(),
        });
      },
      (error: Error) =>
        live && setResult({ key: requestKey, error: error.message }),
    );
    return () => {
      live = false;
    };
  }, [requestKey]);

  useEffect(() => {
    if (!baselineKey) return;
    let live = true;
    solve(JSON.parse(baselineKey)).then(
      (scene) => live && setBaselineResult({ key: baselineKey, scene }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [baselineKey]);

  useEffect(() => {
    const value = parseFloat(
      getComputedStyle(frameRef.current ?? document.body).getPropertyValue(
        "--swc-font-size-75",
      ),
    );
    if (value > 0) setFontSize(value);
  }, [frameRef]);

  const currentError =
    result && "error" in result && result.key === requestKey
      ? result.error
      : null;
  const scene = result && "scene" in result ? result.scene : null;
  const isUpdating = Boolean(
    scene && result?.key !== requestKey && !currentError,
  );
  const plan = useMemo(
    () =>
      scene && frameWidth > 0
        ? sceneToPlan(scene, {
            frameWidth,
            unit: U,
            fontSize,
            anatomy: component.anatomy.map((a) => a.name),
          })
        : null,
    [scene, frameWidth, fontSize, component],
  );
  const autoWide = Boolean(scene && scene.width > WIDE_SCENE_THRESHOLD_PX);
  const stageExpanded = stageOverride ?? autoWide;

  const drawnParts = useMemo(
    () => new Set(scene?.nodes.map((n) => n.part) ?? []),
    [scene],
  );
  const shownPart = hoverPart ?? selectedPart;
  const sizes = useMemo(() => sizesOf(component), [component]);
  const controls = useMemo(() => optionControls(component), [component]);
  const controlKeys = useMemo(
    () => new Set(controls.map((control) => control.key)),
    [controls],
  );
  const activeOptionEntries = useMemo(
    () => Object.entries(draw.options),
    [draw.options],
  );

  const diagnostics = (scene?.diagnostics ?? []).map(String);
  const rows = useMemo(() => specRows(scene), [scene]);
  const baselineScene =
    baselineKey && baselineResult?.key === baselineKey
      ? baselineResult.scene
      : null;
  const baselineRows = useMemo(
    () => (baselineScene ? specRows(baselineScene) : null),
    [baselineScene],
  );
  const specDiff = useMemo(
    () => (baselineRows ? diffSpecRows(rows, baselineRows) : null),
    [rows, baselineRows],
  );
  const annotatedRows = useMemo(
    () =>
      specDiff
        ? specDiff.rows
        : rows.map((row) => ({ ...row, diff: "same" as const })),
    [specDiff, rows],
  );
  const mergedCount = useMemo(
    () => mergeSymmetricSpecRows(annotatedRows).length,
    [annotatedRows],
  );

  const partitioned = useMemo(
    () => partitionGuidelines(component.guidelines),
    [component.guidelines],
  );
  const sections = useMemo(
    () =>
      componentSections(component, behavior, scene ? mergedCount : undefined),
    [component, behavior, scene, mergedCount],
  );

  const guidelineTab: ComponentSection | null = useMemo(() => {
    if (guideline === undefined) return null;
    if (partitioned.accessibility.some((g) => g.index === guideline))
      return "accessibility";
    return "guidelines";
  }, [guideline, partitioned.accessibility]);

  const activeTab: ComponentSection =
    guidelineTab && sections.some((sec) => sec.id === guidelineTab)
      ? guidelineTab
      : locationSection && sections.some((sec) => sec.id === locationSection)
        ? locationSection
        : "drawing";

  const applyGridOptions = (
    rowOptions: Record<string, string | boolean>,
    clearKeys: string[],
  ) => {
    const nextOptions = { ...draw.options };
    for (const key of clearKeys) {
      if (controlKeys.has(key)) delete nextOptions[key];
    }
    for (const [key, value] of Object.entries(rowOptions)) {
      if (!controlKeys.has(key)) continue;
      if (component.optionDefaults?.[key] === value) delete nextOptions[key];
      else nextOptions[key] = value;
    }
    setDraw({ ...draw, options: nextOptions });
  };

  const clearOption = (key: string) => {
    const nextOptions = { ...draw.options };
    delete nextOptions[key];
    setDraw({ ...draw, options: nextOptions });
  };

  const summary = `${sizeLabel(draw.size)} · ${stateLabel(draw.state)} · ${draw.scale === "desktop" ? "Desktop" : "Mobile"}`;

  const panels: InspectorTabPanel[] = useMemo(() => {
    const out: InspectorTabPanel[] = [
      {
        id: "drawing",
        label: "Tokens",
        content: (
          <TokensTab
            component={component}
            colorScheme={colorScheme}
            scale={draw.scale}
            hasVisual
            rows={annotatedRows}
            specDiff={specDiff}
            baseline={baseline}
            shownPart={shownPart}
            selectedPart={selectedPart}
            onClearPartFilter={() => onPart(undefined)}
            onHotToken={setHotToken}
            onApplyOptions={applyGridOptions}
          />
        ),
      },
    ];
    if (Object.keys(component.options).length > 0 || component.slots?.length) {
      out.push({
        id: "options",
        label: "Options",
        content: (
          <OptionsSchedule
            component={component}
            byName={byName}
            onOpenFull={onOpenFull}
            draw={draw}
            onChangeDraw={setDraw}
          />
        ),
      });
    }
    if (
      hasAccessibilityFacts(component) ||
      behavior ||
      partitioned.accessibility.length > 0
    ) {
      out.push({
        id: "accessibility",
        label: "Accessibility",
        content: (
          <AccessibilitySection
            component={component}
            behavior={behavior}
            draw={draw}
            onSyncDraw={(next) => setDraw(next)}
            onHoverPart={setHoverPart}
            onPickPart={onPart}
            selectedPart={selectedPart}
            accessibilityGuidelines={partitioned.accessibility}
            guideline={guideline}
          />
        ),
      });
    }
    if (partitioned.generalCount > 0) {
      out.push({
        id: "guidelines",
        label: "Guidelines",
        content: (
          <GuidelinesTab
            component={component}
            partitioned={partitioned}
            guideline={guideline}
          />
        ),
      });
    }
    return out;
  }, [
    component,
    colorScheme,
    draw,
    annotatedRows,
    specDiff,
    baseline,
    shownPart,
    selectedPart,
    byName,
    behavior,
    partitioned,
    guideline,
  ]);

  return (
    <div
      className={c.workspace}
      data-stage-expanded={stageExpanded || undefined}
      data-site-workspace=""
    >
      <div className={c.stageCol}>
        <div className={c.stageSticky} data-site-stage="" data-scroll-fade="y">
          <div className={c.stageToolbar} aria-label="Drawing controls">
            <div className={c.toolbarRow}>
              {sizes.length > 1 ? (
                <Choice
                  legend="Size"
                  size="xs"
                  value={draw.size}
                  options={sizes.map((x) => ({
                    value: x,
                    label: sizeLabel(x),
                  }))}
                  onChange={(size) => setDraw({ ...draw, size })}
                />
              ) : null}
              <Choice<"desktop" | "mobile">
                legend="Scale"
                size="xs"
                value={draw.scale}
                options={[
                  { value: "desktop", label: "Desktop" },
                  { value: "mobile", label: "Mobile" },
                ]}
                onChange={(scale) => setDraw({ ...draw, scale })}
              />
              {controls.length > 0 ? (
                <button
                  type="button"
                  className={c.configBtn}
                  aria-haspopup="dialog"
                  aria-expanded={Boolean(configAnchor)}
                  data-site-configure-btn=""
                  onClick={(event) =>
                    setConfigAnchor((prev) =>
                      prev ? null : event.currentTarget,
                    )
                  }
                >
                  Configure
                  {activeOptionEntries.length > 0
                    ? ` (${activeOptionEntries.length})`
                    : ""}
                </button>
              ) : null}
            </div>
            <div className={c.toolbarRow}>
              <Choice
                legend="State"
                size="xs"
                value={draw.state}
                options={statesOf(component).map((x) => ({
                  value: x,
                  label: stateLabel(x),
                }))}
                onChange={(state) => setDraw({ ...draw, state })}
              />
            </div>
            {activeOptionEntries.length > 0 ? (
              <div
                className={c.overrideRow}
                aria-label="Active drawing overrides"
                data-site-active-overrides=""
              >
                {activeOptionEntries.map(([key, value]) => (
                  <button
                    key={key}
                    type="button"
                    className={c.overrideChip}
                    title={`Reset ${optionLabel(key)}`}
                    onClick={() => clearOption(key)}
                  >
                    <span>
                      {optionLabel(key)}:{" "}
                      {typeof value === "boolean"
                        ? value
                          ? "Yes"
                          : "No"
                        : String(value)}
                    </span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <figure className={`${s.figure} ${c.figure}`}>
            <div
              className={`${s.drawingFrame} ${c.frame}`}
              ref={frameRef}
              data-scroll-fade="x"
              data-updating={isUpdating ? "" : undefined}
              aria-busy={isUpdating || undefined}
            >
              {currentError ? (
                <p className={s.note}>
                  The drawing didn’t load: {currentError}
                </p>
              ) : plan && plan.outlines.length ? (
                <ComponentPlan
                  plan={plan}
                  label={`${component.displayName}, ${summary}`}
                  selectedPart={shownPart}
                  hotToken={hotToken}
                  onHoverPart={setHoverPart}
                  onPickPart={onPart}
                  onPickToken={(tokenName, anchor) =>
                    openTokenPopover({ tokenName, anchor })
                  }
                />
              ) : plan ? (
                <p className={s.note} data-site-empty-plan="">
                  The recipe produced no parts to draw for this combination.
                </p>
              ) : (
                <div className={s.loading}>
                  <swc-progress-circle
                    label={`Drawing ${component.displayName}`}
                  />
                </div>
              )}
            </div>
            <figcaption className={c.captionBar}>
              <span className={c.captionMeta}>
                {plan ? (
                  <>
                    Scale {plan.scale} : 1
                    <InfoTip
                      id="component.drawing"
                      label="Reading the drawing"
                    />
                  </>
                ) : null}
                {diagnostics.length ? (
                  <span className={s.note}>
                    {" "}
                    The recipe reports: {[...new Set(diagnostics)].join("; ")}.
                  </span>
                ) : null}
              </span>
              <swc-action-button
                size="s"
                quiet
                className={c.expandToggle}
                aria-pressed={stageExpanded}
                onClick={() => setStageOverride((prev) => !(prev ?? autoWide))}
              >
                {stageExpanded ? "Show beside tabs" : "Expand stage"}
              </swc-action-button>
            </figcaption>
          </figure>

          {component.anatomy.length ? (
            <PartsStrip
              ref={partsStripRef}
              component={component}
              drawn={drawnParts}
              selectedPart={selectedPart}
              hoverPart={hoverPart}
              onHover={setHoverPart}
              onPick={onPart}
            />
          ) : null}
        </div>
      </div>

      <div className={c.deckCol}>
        <InspectorTabs
          sections={sections}
          active={activeTab}
          onSelect={onSelectSection}
          panels={panels}
        />
      </div>

      {configAnchor && controls.length > 0 ? (
        <ResponsivePopover
          anchor={configAnchor}
          anchorKey={`config-${component.name}`}
          accessibleLabel={`${component.displayName} visual options`}
          placement="bottom-start"
          modalTitle={`Configure ${component.displayName}`}
          onClose={() => setConfigAnchor(null)}
          renderPopoverContent={() => (
            <div className={c.configPopover}>
              <div className={c.configPopoverHead}>
                <span className={c.configPopoverTitle}>Visual options</span>
                <swc-action-button
                  size="s"
                  quiet
                  onClick={() => {
                    setDraw(defaultDraw(component));
                    setConfigAnchor(null);
                  }}
                >
                  Reset
                </swc-action-button>
              </div>
              <div className={c.configGrid}>
                {controls.map((control) => {
                  const current = String(
                    request.options[control.key] ?? control.values[0],
                  );
                  const blocked = control.values.some(
                    (v) => !isAllowed(component, draw, control.key, v),
                  );
                  const reason = blocked
                    ? component.constraints?.find(
                        (r) =>
                          r.severity === "error" &&
                          (control.key in r.when || control.key in r.require),
                      )?.description
                    : undefined;
                  return (
                    <Choice
                      key={control.key}
                      legend={control.label}
                      size="s"
                      value={current}
                      options={control.values.map((v) => ({
                        value: String(v),
                        label:
                          typeof v === "boolean"
                            ? v
                              ? "Yes"
                              : "No"
                            : String(v),
                        disabled: !isAllowed(component, draw, control.key, v),
                      }))}
                      note={reason}
                      onChange={(value) => {
                        const typed =
                          control.values.find((v) => String(v) === value) ??
                          value;
                        const nextOptions = {
                          ...draw.options,
                          [control.key]: typed,
                        };
                        if (component.optionDefaults?.[control.key] === typed)
                          delete nextOptions[control.key];
                        setDraw({ ...draw, options: nextOptions }, control.key);
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}
          renderModalContent={() => (
            <div className={c.configGrid}>
              {controls.map((control) => {
                const current = String(
                  request.options[control.key] ?? control.values[0],
                );
                const blocked = control.values.some(
                  (v) => !isAllowed(component, draw, control.key, v),
                );
                const reason = blocked
                  ? component.constraints?.find(
                      (r) =>
                        r.severity === "error" &&
                        (control.key in r.when || control.key in r.require),
                    )?.description
                  : undefined;
                return (
                  <Choice
                    key={control.key}
                    legend={control.label}
                    size="s"
                    value={current}
                    options={control.values.map((v) => ({
                      value: String(v),
                      label:
                        typeof v === "boolean" ? (v ? "Yes" : "No") : String(v),
                      disabled: !isAllowed(component, draw, control.key, v),
                    }))}
                    note={reason}
                    onChange={(value) => {
                      const typed =
                        control.values.find((v) => String(v) === value) ??
                        value;
                      const nextOptions = {
                        ...draw.options,
                        [control.key]: typed,
                      };
                      if (component.optionDefaults?.[control.key] === typed)
                        delete nextOptions[control.key];
                      setDraw({ ...draw, options: nextOptions }, control.key);
                    }}
                  />
                );
              })}
              <swc-button
                size="s"
                variant="secondary"
                fill-style="outline"
                onClick={() => setDraw(defaultDraw(component))}
              >
                Reset
              </swc-button>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}

function UndrawnWorkspace({
  component,
  behavior,
  colorScheme,
  scale,
  onScale,
  selectedPart,
  onPart,
  onOpenFull,
  byName,
  locationSection,
  onSelectSection,
  guideline,
  partsStripRef,
}: {
  component: ComponentInfo;
  behavior: Behavior | undefined;
  colorScheme: ColorScheme;
  scale: "desktop" | "mobile";
  onScale: (scale: "desktop" | "mobile") => void;
  selectedPart?: string;
  onPart: (part: string | undefined) => void;
  onOpenFull: (name: string) => void;
  byName: Map<string, ComponentInfo>;
  locationSection?: ComponentSection;
  onSelectSection: (section: ComponentSection) => void;
  guideline?: number;
  partsStripRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [hoverPart, setHoverPart] = useState<string | undefined>();
  const shownPart = hoverPart ?? selectedPart;
  const partitioned = useMemo(
    () => partitionGuidelines(component.guidelines),
    [component.guidelines],
  );
  const sections = useMemo(
    () => componentSections(component, behavior, component.bindingCount),
    [component, behavior],
  );
  const guidelineTab: ComponentSection | null = useMemo(() => {
    if (guideline === undefined) return null;
    if (partitioned.accessibility.some((g) => g.index === guideline))
      return "accessibility";
    return "guidelines";
  }, [guideline, partitioned.accessibility]);

  const activeTab: ComponentSection =
    guidelineTab && sections.some((sec) => sec.id === guidelineTab)
      ? guidelineTab
      : locationSection && sections.some((sec) => sec.id === locationSection)
        ? locationSection
        : "drawing";

  const panels: InspectorTabPanel[] = useMemo(() => {
    const out: InspectorTabPanel[] = [
      {
        id: "drawing",
        label: "Tokens",
        content: (
          <TokensTab
            component={component}
            colorScheme={colorScheme}
            scale={scale}
            onScale={onScale}
            hasVisual={false}
            shownPart={shownPart}
          />
        ),
      },
    ];
    if (Object.keys(component.options).length > 0 || component.slots?.length) {
      out.push({
        id: "options",
        label: "Options",
        content: (
          <OptionsSchedule
            component={component}
            byName={byName}
            onOpenFull={onOpenFull}
          />
        ),
      });
    }
    if (
      hasAccessibilityFacts(component) ||
      behavior ||
      partitioned.accessibility.length > 0
    ) {
      out.push({
        id: "accessibility",
        label: "Accessibility",
        content: (
          <AccessibilitySection
            component={component}
            behavior={behavior}
            onHoverPart={setHoverPart}
            onPickPart={onPart}
            selectedPart={selectedPart}
            accessibilityGuidelines={partitioned.accessibility}
            guideline={guideline}
          />
        ),
      });
    }
    if (partitioned.generalCount > 0) {
      out.push({
        id: "guidelines",
        label: "Guidelines",
        content: (
          <GuidelinesTab
            component={component}
            partitioned={partitioned}
            guideline={guideline}
          />
        ),
      });
    }
    return out;
  }, [
    component,
    colorScheme,
    scale,
    onScale,
    shownPart,
    byName,
    onOpenFull,
    behavior,
    onPart,
    selectedPart,
    partitioned,
    guideline,
  ]);

  return (
    <div className={c.undrawnWrap} data-site-workspace="">
      <div className={c.undrawnBanner}>
        <p className={s.note}>
          Upstream has no visual recipe for this component yet, so there is
          nothing to draw.
        </p>
        {component.anatomy.length ? (
          <PartsStrip
            ref={partsStripRef}
            component={component}
            selectedPart={selectedPart}
            hoverPart={hoverPart}
            onHover={setHoverPart}
            onPick={onPart}
          />
        ) : null}
      </div>
      <InspectorTabs
        sections={sections}
        active={activeTab}
        onSelect={onSelectSection}
        panels={panels}
      />
    </div>
  );
}

const hex = (value: string) => {
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(
    value,
  );
  if (!match) return undefined;
  const h = match
    .slice(1, 4)
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return match[4] && Number(match[4]) !== 1 ? `#${h} @ ${match[4]}` : `#${h}`;
};

function specRows(scene: Scene | null): SpecRow[] {
  if (!scene) return [];
  const seen = new Set<string>();
  return scene.nodes.flatMap((node) =>
    node.tokens.flatMap((t) => {
      const key = `${node.part}|${t.prop}|${t.token}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const color = hex(t.value);
      return [
        {
          part: node.part,
          prop: t.prop,
          context: t.relationship?.context,
          token: t.token,
          value: color ?? t.value,
          swatch: color ? t.value : undefined,
        },
      ];
    }),
  );
}

// Compact numbered Parts strip under the drawing: shows one description at a time and lets
// clicking any part highlight it on the blueprint and filter the Tokens tab.
function PartsStrip({
  ref,
  component,
  drawn,
  selectedPart,
  hoverPart,
  onHover,
  onPick,
}: {
  ref?: React.RefObject<HTMLDivElement | null>;
  component: ComponentInfo;
  drawn?: Set<string>;
  selectedPart?: string;
  hoverPart?: string;
  onHover: (part: string | undefined) => void;
  onPick: (part: string | undefined) => void;
}) {
  const [showAllAbsent, setShowAllAbsent] = useState(false);
  const indexed = component.anatomy.map((part, i) => ({
    part,
    num: i + 1,
    shown: drawn ? drawn.has(part.name) : true,
  }));
  const shouldFoldAbsent = Boolean(
    drawn && indexed.length > PARTS_COLLAPSE_THRESHOLD,
  );
  const hiddenCount =
    shouldFoldAbsent && !showAllAbsent
      ? indexed.filter((item) => !item.shown).length
      : 0;
  const visible =
    shouldFoldAbsent && !showAllAbsent
      ? indexed.filter((item) => item.shown)
      : indexed;

  const activeName = hoverPart ?? selectedPart;
  const activeEntry = activeName
    ? indexed.find((item) => item.part.name === activeName)
    : undefined;

  return (
    <div ref={ref} className={c.partsLegend} data-site-parts="">
      <div className={c.partsHead}>
        <h2 className={c.legendTitle}>
          Parts
          <InfoTip id="component.anatomy" label="Parts" />
          <span className={s.count}>{indexed.length}</span>
        </h2>
        {shouldFoldAbsent && (hiddenCount > 0 || showAllAbsent) ? (
          <swc-action-button
            size="s"
            quiet
            onClick={() => setShowAllAbsent((prev) => !prev)}
          >
            {showAllAbsent ? "Hide undrawn" : `+${hiddenCount} not drawn`}
          </swc-action-button>
        ) : null}
      </div>
      <ol className={c.partsStrip}>
        {visible.map(({ part, num, shown }) => {
          const isSelected = part.name === selectedPart;
          return (
            <li key={part.name}>
              <button
                type="button"
                className={`${c.partChip} ${shown ? "" : c.partChipAbsent}`}
                aria-pressed={isSelected}
                title={part.description}
                onPointerEnter={() => onHover(part.name)}
                onPointerLeave={() => onHover(undefined)}
                onFocus={() => onHover(part.name)}
                onBlur={() => onHover(undefined)}
                onClick={() => onPick(isSelected ? undefined : part.name)}
              >
                <span className={c.partNum} aria-hidden="true">
                  {num}
                </span>
                <span className={s.mono}>{part.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className={c.partCaption} data-site-part-caption="">
        {activeEntry ? (
          <>
            <strong className={s.mono}>{activeEntry.part.name}</strong>{" "}
            {activeEntry.part.description}
            {drawn && !activeEntry.shown ? (
              <span className={s.tag}>
                {" "}
                {activeEntry.part.presentIn
                  ? `Only in ${activeEntry.part.presentIn.map(stateLabel).join(", ").toLowerCase()}`
                  : "Not in this drawing"}
              </span>
            ) : null}
          </>
        ) : (
          "Hover a part to inspect it, or click to filter tokens."
        )}
      </p>
    </div>
  );
}
