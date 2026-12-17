// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useRef, useState } from "react";
import { Cell } from "../components/Sheet";
import { useStepShortcut } from "../components/useStepShortcut";
import { loadBehaviors, loadComponents, useLoaded } from "../data";
import type {
  ComponentSection,
  DrawConfig,
  Navigate,
  SiteLocation,
} from "../location";
import s from "../site.module.css";
import type { ColorScheme, ComponentInfo } from "../types";
import {
  defaultDraw,
  repair,
  sizesOf,
  statesOf,
  type DrawState,
} from "../utils/componentOptions";
import { ComponentHeader } from "./components/ComponentHeader";
import { ComponentIndexList } from "./components/ComponentIndexList";
import { DrawnWorkspace } from "./components/DrawnWorkspace";
import { UndrawnWorkspace } from "./components/UndrawnWorkspace";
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
            <ComponentIndexList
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
