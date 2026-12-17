// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useState } from "react";
import { Choice } from "../../components/Choice";
import { InfoTip } from "../../components/InfoTip";
import { U } from "../../components/marks";
import { useWidth } from "../../components/useWidth";
import { ComponentPlan } from "../../drawings/ComponentPlan";
import { solve } from "../../engine/loadEngine";
import type { ComponentSection } from "../../location";
import { useOverlays } from "../../overlays/OverlayContext";
import { ResponsivePopover } from "../../overlays/ResponsivePopover";
import s from "../../site.module.css";
import type { Behavior, ColorScheme, ComponentInfo } from "../../types";
import {
  defaultDraw,
  isAllowed,
  optionControls,
  optionLabel,
  sceneRequest,
  sizeLabel,
  sizesOf,
  stateLabel,
  statesOf,
  type DrawState,
} from "../../utils/componentOptions";
import {
  componentSections,
  hasAccessibilityFacts,
  partitionGuidelines,
} from "../../utils/componentSummary";
import { sceneToPlan, type Scene } from "../../utils/plan";
import {
  baselineDrawForDiff,
  diffSpecRows,
  type SpecRow,
} from "../../utils/specDiff";
import { mergeSymmetricSpecRows } from "../../utils/specTokens";
import c from "../ComponentsScene.module.css";
import { AccessibilitySection, OptionsSchedule } from "./ComponentReference";
import { GuidelinesTab } from "./GuidelinesTab";
import { InspectorTabs, type InspectorTabPanel } from "./InspectorTabs";
import { PartsStrip } from "./PartsStrip";
import { TokensTab } from "./TokensTab";

const WIDE_SCENE_THRESHOLD_PX = 460;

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

export function DrawnWorkspace({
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
                  onClick={(event) => {
                    const anchor = event.currentTarget;
                    setConfigAnchor((prev) => (prev ? null : anchor));
                  }}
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
