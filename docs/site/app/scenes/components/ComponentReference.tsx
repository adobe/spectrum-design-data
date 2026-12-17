// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ExternalLink } from "../../components/ExternalLink";
import { InfoTip } from "../../components/InfoTip";
import { Schedule } from "../../components/Schedule";
import { useOverlays } from "../../overlays/OverlayContext";
import s from "../../site.module.css";
import type { Behavior, ComponentInfo, OptionSpec } from "../../types";
import {
  applyBehaviorStateToDraw,
  applyTransition,
  behaviorHasVisualSync,
  evaluateFacets,
  evaluateGuard,
  initialBehaviorState,
  type BehaviorState,
} from "../../utils/behaviorSim";
import {
  constraintsFor,
  defaultDraw,
  effectiveOptions,
  isAllowed,
  optionControls,
  sizesOf,
  type DrawState,
  type OptionValue,
} from "../../utils/componentOptions";
import {
  hasAccessibilityFacts,
  isSinglePartDuplicateA11y,
  type IndexedGuideline,
} from "../../utils/componentSummary";
import r from "./ComponentReference.module.css";

const REPO = "https://github.com/adobe/spectrum-design-data/blob/main";

const typeOf = (spec: OptionSpec & { $ref?: string }) =>
  spec.type ??
  (spec.$ref
    ? spec.$ref
        .split("/")
        .pop()
        ?.replace(/\.json$/, "")
    : undefined) ??
  "";

interface OptionRow {
  key: string;
  spec: OptionSpec & { $ref?: string };
  isVisual: boolean;
  slotDescription?: string;
}

// The component's API contract: live-interactive option chips beside the drawing, compact inline
// descriptions, deduplicated slots, and live constraint rules.
export function OptionsSchedule({
  component,
  byName,
  onOpenFull,
  draw,
  onChangeDraw,
}: {
  component: ComponentInfo;
  byName: Map<string, ComponentInfo>;
  onOpenFull: (name: string) => void;
  draw?: DrawState;
  onChangeDraw?: (next: DrawState, keep?: string) => void;
}) {
  const { openComponentPreview, closeOverlay } = useOverlays();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "visual">("all");

  const controls = useMemo(() => optionControls(component), [component]);
  const sizes = useMemo(() => sizesOf(component), [component]);
  const visualKeys = useMemo(() => {
    if (!component.hasVisual) return new Set<string>();
    const set = new Set<string>(controls.map((c) => c.key));
    if (sizes.length > 1) set.add("size");
    if (component.options.isDisabled && component.states.includes("disabled"))
      set.add("isDisabled");
    return set;
  }, [component, controls, sizes]);

  const slotByName = useMemo(
    () => new Map((component.slots ?? []).map((sl) => [sl.name, sl])),
    [component.slots],
  );
  const allRows: OptionRow[] = useMemo(
    () =>
      Object.entries(component.options).map(([key, spec]) => ({
        key,
        spec,
        isVisual: visualKeys.has(key),
        slotDescription: slotByName.get(key)?.description,
      })),
    [component.options, visualKeys, slotByName],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleRows = useMemo(
    () =>
      allRows.filter((row) => {
        if (scope === "visual" && !row.isVisual) return false;
        if (!normalizedQuery) return true;
        const vals = (row.spec.values ?? [])
          .map((v) => String(v.value))
          .join(" ");
        return `${row.key} ${typeOf(row.spec)} ${vals} ${row.spec.description ?? ""}`
          .toLowerCase()
          .includes(normalizedQuery);
      }),
    [allRows, scope, normalizedQuery],
  );

  const effective = useMemo(
    () => (draw ? effectiveOptions(component, draw) : undefined),
    [component, draw],
  );
  const activeConstraints = useMemo(
    () => (draw && effective ? constraintsFor(component, effective) : []),
    [component, draw, effective],
  );
  const brokenRules = useMemo(
    () =>
      new Set(
        activeConstraints
          .filter((entry) => entry.broken)
          .map((entry) => entry.rule),
      ),
    [activeConstraints],
  );
  const baseDraw = useMemo(() => defaultDraw(component), [component]);
  const isDirty = Boolean(
    draw &&
    (draw.size !== baseDraw.size ||
      draw.state !== baseDraw.state ||
      Object.keys(draw.options).length > 0),
  );

  const currentValueOf = (key: string): OptionValue | undefined => {
    if (!draw) return undefined;
    if (key === "size") return draw.size;
    if (key === "isDisabled") return draw.state === "disabled";
    return effective?.[key];
  };

  const pickOptionValue = (key: string, val: OptionValue) => {
    if (!draw || !onChangeDraw) return;
    if (key === "size") {
      onChangeDraw({ ...draw, size: String(val) });
      return;
    }
    if (key === "isDisabled") {
      onChangeDraw({
        ...draw,
        state: val
          ? "disabled"
          : draw.state === "disabled"
            ? "default"
            : draw.state,
      });
      return;
    }
    const nextOptions = { ...draw.options, [key]: val };
    if (component.optionDefaults?.[key] === val) delete nextOptions[key];
    onChangeDraw({ ...draw, options: nextOptions }, key);
  };

  const constraintReasonFor = (key: string) =>
    component.constraints?.find(
      (rule) =>
        rule.severity === "error" && (key in rule.when || key in rule.require),
    )?.description;

  // Partition slots between standalone entries and those already represented as an option row above.
  const standaloneSlots = useMemo(
    () =>
      (component.slots ?? []).filter((sl) => !(sl.name in component.options)),
    [component.slots, component.options],
  );
  const inlineSlots = useMemo(
    () => (component.slots ?? []).filter((sl) => sl.name in component.options),
    [component.slots, component.options],
  );
  const hasAnySlots = Boolean(component.slots?.length);
  const hasRules = Boolean(component.constraints?.length);
  const showFilter = allRows.length > 10;

  return (
    <div className={r.block} data-site-options="">
      <div className={r.optionsToolbar}>
        <div className={r.optionsToolbarLeft}>
          <InfoTip id="component.options" label="Options" />
          {component.hasVisual && onChangeDraw ? (
            <span className={r.hint}>
              Click values to preview on the drawing.
            </span>
          ) : null}
        </div>
        <div className={r.optionsToolbarRight}>
          {isDirty && onChangeDraw ? (
            <swc-action-button
              size="s"
              quiet
              onClick={() => onChangeDraw(baseDraw)}
              data-site-options-reset=""
            >
              Reset drawing
            </swc-action-button>
          ) : null}
        </div>
      </div>

      {showFilter ? (
        <div className={r.filterBar}>
          <input
            type="search"
            className={`${s.input} ${r.filterInput}`}
            value={query}
            placeholder="Filter options"
            aria-label="Filter options"
            onChange={(event) => setQuery(event.target.value)}
            spellCheck={false}
          />
          {visualKeys.size > 0 ? (
            <div
              className={r.scopeGroup}
              role="group"
              aria-label="Option scope"
            >
              <button
                type="button"
                className={r.scopePill}
                aria-pressed={scope === "all"}
                onClick={() => setScope("all")}
              >
                All <span className={r.pillCount}>{allRows.length}</span>
              </button>
              <button
                type="button"
                className={r.scopePill}
                aria-pressed={scope === "visual"}
                onClick={() => setScope("visual")}
              >
                Visual <span className={r.pillCount}>{visualKeys.size}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {visibleRows.length ? (
        <div className={s.tableWrap} data-scroll-fade="x">
          <table className={`${s.table} ${r.optionsTable}`}>
            <caption className={r.srOnly}>Component options</caption>
            <thead>
              <tr>
                <th scope="col" className={r.propCol}>
                  Property
                </th>
                <th scope="col">Values</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const interactive = Boolean(
                  row.isVisual && draw && onChangeDraw,
                );
                const current = currentValueOf(row.key);
                const typeLabel = typeOf(row.spec);
                const desc = row.spec.description ?? row.slotDescription;
                const defaultStr =
                  row.spec.default === undefined
                    ? undefined
                    : String(row.spec.default);
                const valuesList: {
                  value: OptionValue;
                  label: string;
                  title?: string;
                }[] = row.spec.values?.length
                  ? row.spec.values.map((v) => ({
                      value: v.value,
                      label: String(v.value),
                      title: v.description,
                    }))
                  : row.spec.type === "boolean"
                    ? [
                        { value: false, label: "false" },
                        { value: true, label: "true" },
                      ]
                    : row.key === "value" &&
                        row.spec.type === "number" &&
                        interactive
                      ? [0, 25, 60, 100].map((n) => ({
                          value: n,
                          label: String(n),
                        }))
                      : [];

                return (
                  <tr key={row.key} data-site-option-row={row.key}>
                    <th scope="row" className={r.propCell}>
                      <div className={r.propHead}>
                        <span className={r.propKey}>{row.key}</span>
                        {typeLabel ? (
                          <span className={r.propType}>{typeLabel}</span>
                        ) : null}
                        {slotByName.has(row.key) ? (
                          <span className={s.tag}>slot</span>
                        ) : null}
                      </div>
                      {desc ? <p className={r.propDesc}>{desc}</p> : null}
                    </th>
                    <td className={r.valCell}>
                      {valuesList.length > 0 ? (
                        <ul className={r.chips}>
                          {valuesList.map((entry) => {
                            const strVal = String(entry.value);
                            const isDefault =
                              defaultStr !== undefined && strVal === defaultStr;
                            const isActive =
                              interactive &&
                              current !== undefined &&
                              String(current) === strVal;
                            const allowed =
                              !interactive ||
                              row.key === "size" ||
                              row.key === "isDisabled" ||
                              isAllowed(component, draw!, row.key, entry.value);
                            const tooltip = !allowed
                              ? (constraintReasonFor(row.key) ??
                                "Not allowed with current options")
                              : (entry.title ??
                                (isDefault ? "Default value" : undefined));
                            return (
                              <li key={strVal}>
                                {interactive ? (
                                  <button
                                    type="button"
                                    className={`${r.chipBtn} ${isDefault ? r.chipDefault : ""}`}
                                    aria-pressed={isActive}
                                    disabled={!allowed}
                                    title={tooltip}
                                    onClick={() =>
                                      pickOptionValue(row.key, entry.value)
                                    }
                                  >
                                    {entry.label}
                                    {isDefault ? (
                                      <span
                                        className={r.defaultDot}
                                        aria-label="default"
                                      />
                                    ) : null}
                                  </button>
                                ) : (
                                  <span
                                    className={
                                      isDefault ? r.chipDefault : r.chip
                                    }
                                    title={tooltip}
                                  >
                                    {entry.label}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : defaultStr !== undefined ? (
                        <span className={r.mono}>{defaultStr}</span>
                      ) : (
                        <span className={r.emptyVal} aria-hidden="true">
                          -
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={r.subdued}>
          {allRows.length === 0
            ? "The declaration lists no options."
            : `No option matches “${query}”.`}
        </p>
      )}

      {hasAnySlots || hasRules ? (
        <div className={r.metaFooterWrap}>
          <div
            className={r.metaFooter}
            data-columns={hasAnySlots && hasRules ? "two" : "one"}
          >
            {hasAnySlots ? (
              <div className={r.metaCard} data-site-options-slots="">
                <h3 className={r.subTitle}>
                  Slots
                  <InfoTip id="component.slots" label="Slots" />
                  <span className={r.count}>{component.slots!.length}</span>
                </h3>
                {standaloneSlots.length > 0 ? (
                  <ul className={r.slotList}>
                    {standaloneSlots.map((slot) => (
                      <li key={slot.name} className={r.slotItem}>
                        <code className={r.slotName}>{slot.name}</code>
                        <span className={r.slotDesc}>
                          {slot.description ?? null}
                          {slot.acceptedComponents?.length ? (
                            <span>
                              {slot.description ? " " : ""}
                              Accepts{" "}
                              {slot.acceptedComponents.map((name, i) => {
                                const target = byName.get(name);
                                return (
                                  <span key={name}>
                                    {i > 0 ? ", " : ""}
                                    {target ? (
                                      <button
                                        type="button"
                                        className={s.textButton}
                                        onClick={() =>
                                          openComponentPreview({
                                            componentName: name,
                                            contextNote: `Accepted in ${component.displayName}’s ${slot.name} slot.${slot.description ? ` ${slot.description}` : ""}`,
                                            onOpenFull: () => {
                                              closeOverlay();
                                              onOpenFull(name);
                                            },
                                          })
                                        }
                                      >
                                        {target.displayName}
                                      </button>
                                    ) : (
                                      <code>{name}</code>
                                    )}
                                  </span>
                                );
                              })}
                              .
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {inlineSlots.length > 0 ? (
                  <p className={r.slotInlineNote}>
                    {standaloneSlots.length > 0
                      ? "Also in options above: "
                      : "Tagged inline on options above: "}
                    {inlineSlots.map((slot, i) => (
                      <span key={slot.name}>
                        {i > 0 ? ", " : ""}
                        <code>{slot.name}</code>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
            ) : null}

            {hasRules ? (
              <div className={r.metaCard} data-site-options-rules="">
                <h3 className={r.subTitle}>
                  Rules
                  <span className={r.count}>
                    {component.constraints!.length}
                  </span>
                </h3>
                <ul className={r.ruleList}>
                  {component.constraints!.map((rule) => {
                    const broken = brokenRules.has(rule);
                    return (
                      <li
                        key={rule.description}
                        className={r.ruleItem}
                        data-broken={broken ? "true" : undefined}
                      >
                        <span className={r.ruleText}>{rule.description}</span>
                        {draw ? (
                          <swc-badge
                            className={r.ruleBadge}
                            size="s"
                            variant={broken ? "negative" : "positive"}
                            subtle
                          >
                            {broken ? "Broken" : "Holds"}
                          </swc-badge>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// Guard and effect objects from behaviors/*.json, read aloud.
function describeGuard(guard: unknown): string {
  if (!guard || typeof guard !== "object") return "Always";
  const g = guard as Record<string, unknown>;
  if (Array.isArray(g.all)) return g.all.map(describeGuard).join(" and ");
  if (Array.isArray(g.any)) return g.any.map(describeGuard).join(" or ");
  if (g.not) return `not (${describeGuard(g.not)})`;
  if (typeof g.facet === "string") return `${g.facet} is ${String(g.is)}`;
  return JSON.stringify(guard);
}

function describeEffect(effect: unknown): string {
  if (!effect || typeof effect !== "object") return "";
  const parts: string[] = [];
  for (const [verb, value] of Object.entries(
    effect as Record<string, unknown>,
  )) {
    if (verb === "set" && value && typeof value === "object") {
      parts.push(
        ...Object.entries(value).map(
          ([k, v]) => `set ${k} to ${JSON.stringify(v)}`,
        ),
      );
    } else
      parts.push(
        `${verb} ${typeof value === "string" ? value : JSON.stringify(value)}`,
      );
  }
  return parts.join("; ");
}

const list = (value: unknown) =>
  Array.isArray(value)
    ? value.join(", ")
    : typeof value === "string"
      ? value
      : "";

function mergeDrawIntoBehaviorState(
  component: ComponentInfo,
  draw: DrawState | undefined,
  base: BehaviorState,
): BehaviorState {
  if (!draw) return base;
  const eff = effectiveOptions(component, draw);
  const next: BehaviorState = { ...base };
  for (const key of Object.keys(base)) {
    if (key === "isDisabled") {
      next[key] = draw.state === "disabled" || eff.isDisabled === true;
    } else if (
      key in eff &&
      typeof eff[key] === typeof base[key] &&
      (typeof eff[key] === "boolean" || typeof eff[key] === "string")
    ) {
      next[key] = eff[key];
    }
  }
  return next;
}

function BehaviorPlayground({
  component,
  behavior,
  draw,
  onSyncDraw,
}: {
  component: ComponentInfo;
  behavior: Behavior;
  draw?: DrawState;
  onSyncDraw?: (next: DrawState) => void;
}) {
  const initial = useMemo(() => initialBehaviorState(behavior), [behavior]);
  const [sim, setSim] = useState<{
    component: string;
    state: BehaviorState;
    note: string;
  }>({
    component: behavior.component,
    state: initial,
    note: "",
  });
  const [syncEnabled, setSyncEnabled] = useState(true);
  const canSync = Boolean(
    draw && onSyncDraw && behaviorHasVisualSync(component, behavior),
  );
  const localState = sim.component === behavior.component ? sim.state : initial;
  // When drawing sync is active, keep shared flags (isDisabled, isPending, isSelected) unified
  // with the live blueprint state instead of maintaining a detached duplicate toggle set.
  const state = useMemo(
    () =>
      canSync && syncEnabled
        ? mergeDrawIntoBehaviorState(component, draw, localState)
        : localState,
    [canSync, syncEnabled, component, draw, localState],
  );
  const note = sim.component === behavior.component ? sim.note : "";
  const facets = useMemo(
    () => evaluateFacets(behavior, state),
    [behavior, state],
  );
  const stateKeys = Object.keys(state);
  const transitions = behavior.transitions ?? [];

  if (stateKeys.length === 0 && transitions.length === 0) return null;

  const syncToDrawing = (
    nextState: BehaviorState,
    baseNote: string,
  ): string => {
    if (!canSync || !syncEnabled || !draw || !onSyncDraw) return baseNote;
    const mapped = applyBehaviorStateToDraw(component, draw, nextState);
    if (mapped.appliedKeys.length > 0) {
      onSyncDraw(mapped.draw);
      return `${baseNote} · updated blueprint`;
    }
    return baseNote;
  };

  const toggleFlag = (key: string) => {
    const current = state[key];
    const nextValue =
      typeof current === "boolean"
        ? !current
        : key === "orientation"
          ? current === "horizontal"
            ? "vertical"
            : "horizontal"
          : key === "direction"
            ? current === "ltr"
              ? "rtl"
              : "ltr"
            : current;
    const nextState = { ...state, [key]: nextValue };
    const status = syncToDrawing(
      nextState,
      `Set ${key} to ${String(nextValue)}`,
    );
    setSim({
      component: behavior.component,
      state: nextState,
      note: status,
    });
  };

  const fire = (transition: NonNullable<Behavior["transitions"]>[number]) => {
    const result = applyTransition(behavior, state, transition);
    if (!result.allowed) {
      setSim({
        component: behavior.component,
        state,
        note: `Blocked: ${describeGuard(transition.guard)}`,
      });
      return;
    }
    const baseNote = result.emitted
      ? `Ran ${transition.on} and emitted ${result.emitted}`
      : `Ran ${transition.on}`;
    const status = syncToDrawing(result.nextState, baseNote);
    setSim({
      component: behavior.component,
      state: result.nextState,
      note: status,
    });
  };

  const reset = () => {
    const status = syncToDrawing(initial, "Reset to initial state");
    setSim({ component: behavior.component, state: initial, note: status });
  };

  const facetEntries = Object.entries(facets);

  return (
    <div className={r.sim} data-site-behavior-sim="">
      <div className={r.simHead}>
        <h3 className={r.subTitle}>Try state machine</h3>
        <div className={r.simHeadActions}>
          {canSync ? (
            <button
              type="button"
              className={r.simFlag}
              aria-pressed={syncEnabled}
              data-site-behavior-sync=""
              onClick={() => setSyncEnabled((prev) => !prev)}
            >
              {syncEnabled ? "Syncing drawing" : "Sync drawing"}
            </button>
          ) : null}
          <swc-action-button size="s" quiet onClick={reset}>
            Reset
          </swc-action-button>
        </div>
      </div>
      {stateKeys.length > 0 ? (
        <div className={r.simRow}>
          <span className={r.simLabel}>State</span>
          <div className={r.simChips}>
            {stateKeys.map((key) => {
              const val = state[key];
              const active =
                val === true || val === "vertical" || val === "rtl";
              return (
                <button
                  key={key}
                  type="button"
                  className={r.simFlag}
                  aria-pressed={active}
                  onClick={() => toggleFlag(key)}
                >
                  <span className={r.mono}>{key}</span>
                  <span>=</span>
                  <span className={r.mono}>{String(val)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {facetEntries.length > 0 ? (
        <div className={r.simRow}>
          <span className={r.simLabel}>Facets</span>
          <ul className={r.chips}>
            {facetEntries.map(([name, val]) => (
              <li key={name} className={r.chip}>
                {name}: {val}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {transitions.length > 0 ? (
        <div className={r.simRow}>
          <span className={r.simLabel}>Events</span>
          <div className={r.simChips}>
            {transitions.map((transition, index) => {
              const allowed = evaluateGuard(transition.guard, facets);
              return (
                <swc-button
                  key={`${transition.on}-${index}`}
                  size="s"
                  variant="secondary"
                  fill-style="outline"
                  disabled={!allowed}
                  onClick={() => fire(transition)}
                >
                  Fire {transition.on}
                </swc-button>
              );
            })}
          </div>
        </div>
      ) : null}
      <p className={r.simStatus} role="status" aria-live="polite">
        {note ||
          "Toggle a state flag or fire an event to see which guards hold."}
      </p>
    </div>
  );
}

// Accessibility facts (absorbing single-row duplicate Interactive parts), live state machine
// simulator beside the drawing, collapsed schema tables, and accessibility guidance.
export function AccessibilitySection({
  component,
  behavior,
  draw,
  onSyncDraw,
  onHoverPart,
  onPickPart,
  selectedPart,
  accessibilityGuidelines = [],
  guideline,
}: {
  component: ComponentInfo;
  behavior: Behavior | undefined;
  draw?: DrawState;
  onSyncDraw?: (next: DrawState) => void;
  onHoverPart?: (part: string | undefined) => void;
  onPickPart?: (part: string | undefined) => void;
  selectedPart?: string;
  accessibilityGuidelines?: readonly IndexedGuideline[];
  guideline?: number;
}) {
  const a11y = component.accessibility;
  const showFacts = hasAccessibilityFacts(component);
  const hotGuideRef = useRef<HTMLElementTagNameMap["swc-accordion-item"]>(null);

  useEffect(() => {
    if (guideline === undefined) return;
    const item = hotGuideRef.current;
    if (!item) return;
    item.open = true;
    item.scrollIntoView({ block: "center" });
  }, [component.name, guideline]);

  if (!showFacts && !behavior && accessibilityGuidelines.length === 0)
    return null;

  const facets = Object.entries(behavior?.facets ?? {});
  const parts = Object.entries(behavior?.parts ?? {});
  const transitions = (behavior?.transitions ?? []).map((t, i) => ({
    ...t,
    i,
  }));
  const foldSinglePart = isSinglePartDuplicateA11y(component, behavior);
  const singlePart = foldSinglePart ? parts[0] : null;

  const section = (title: ReactNode, body: ReactNode) => (
    <div className={r.behaviorSection}>
      <h3 className={r.subTitle}>{title}</h3>
      {body}
    </div>
  );

  return (
    <div className={r.block} data-site-accessibility="">
      {showFacts && a11y ? (
        <div className={r.a11ySummaryHead}>
          <InfoTip id="component.wcag" label="Accessibility" />
          <dl className={r.factList}>
            {a11y.role ? (
              <div className={r.factItem}>
                <dt>Role</dt>
                <dd>
                  <code>{a11y.role}</code>
                </dd>
              </div>
            ) : null}
            {a11y.intents?.length ? (
              <div className={r.factItem}>
                <dt>Intents</dt>
                <dd>
                  <code>{a11y.intents.join(", ")}</code>
                </dd>
              </div>
            ) : null}
            {a11y.keyboardIntents?.length ? (
              <div className={r.factItem}>
                <dt>Keyboard</dt>
                <dd>
                  <code>{a11y.keyboardIntents.join(", ")}</code>
                </dd>
              </div>
            ) : null}
            {typeof a11y.focusable === "boolean" ? (
              <div className={r.factItem}>
                <dt>Focusable</dt>
                <dd>{a11y.focusable ? "Yes" : "No"}</dd>
              </div>
            ) : null}
            {singlePart ? (
              <div className={r.factItem} data-site-folded-part="">
                <dt>
                  Part
                  <InfoTip
                    id="component.behavior.parts"
                    label="Interactive parts"
                  />
                </dt>
                <dd>
                  <button
                    type="button"
                    className={`${s.textButton} ${s.mono}`}
                    onPointerEnter={() => onHoverPart?.(singlePart[0])}
                    onPointerLeave={() => onHoverPart?.(undefined)}
                    onClick={() =>
                      onPickPart?.(
                        singlePart[0] === selectedPart
                          ? undefined
                          : singlePart[0],
                      )
                    }
                  >
                    {singlePart[0]}
                  </button>
                  {singlePart[1].focus ? (
                    <span className={r.metaNote}> ({singlePart[1].focus})</span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {a11y.wcag?.length ? (
              <div className={r.factItem}>
                <dt>WCAG</dt>
                <dd>
                  {a11y.wcag
                    .map((w) => `${w.criterion} ${w.title} (${w.level})`)
                    .join(" · ")}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}

      {parts.length > 0 && !foldSinglePart
        ? section(
            <>
              Interactive parts
              <InfoTip
                id="component.behavior.parts"
                label="Interactive parts"
              />
            </>,
            <div className={s.tableWrap} data-scroll-fade="x">
              <table className={s.table}>
                <caption className={r.srOnly}>Interactive parts</caption>
                <thead>
                  <tr>
                    <th scope="col">Part</th>
                    <th scope="col">Role</th>
                    <th scope="col">Focus</th>
                    <th scope="col">Handles</th>
                  </tr>
                </thead>
                <tbody>
                  {parts.map(([name, part]) => (
                    <tr
                      key={name}
                      className={
                        name === selectedPart ? s.rowHatched : undefined
                      }
                      onPointerEnter={() => onHoverPart?.(name)}
                      onPointerLeave={() => onHoverPart?.(undefined)}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          className={`${s.textButton} ${s.mono}`}
                          onClick={() =>
                            onPickPart?.(
                              name === selectedPart ? undefined : name,
                            )
                          }
                        >
                          {name}
                        </button>
                      </th>
                      <td className={r.mono}>{part.role ?? ""}</td>
                      <td className={r.mono}>{part.focus ?? ""}</td>
                      <td className={r.mono}>
                        {part.press ?? list(part.handles)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>,
          )
        : null}

      {behavior ? (
        <BehaviorPlayground
          component={component}
          behavior={behavior}
          draw={draw}
          onSyncDraw={onSyncDraw}
        />
      ) : null}

      {behavior ? (
        <swc-accordion
          quiet
          size="s"
          density="compact"
          className={r.disclosure}
          data-site-behavior=""
        >
          <swc-accordion-item>
            <span slot="label">
              State machine schema{" "}
              <span className={r.count}>
                {facets.length} {facets.length === 1 ? "facet" : "facets"} ·{" "}
                {transitions.length === 1
                  ? "1 transition"
                  : `${transitions.length} transitions`}
              </span>
            </span>
            <div className={r.behavior}>
              <p className={r.subdued}>
                {behavior.extends?.length ? (
                  <span>
                    Extends{" "}
                    <span className={r.mono}>
                      {behavior.extends.join(", ")}
                    </span>
                    .
                  </span>
                ) : null}
                {behavior.state?.length ? (
                  <span>
                    State flags{" "}
                    <span className={r.mono}>{behavior.state.join(", ")}</span>.
                  </span>
                ) : null}
                <InfoTip id="component.behavior" label="Behavior" />
              </p>
              {facets.length
                ? section(
                    <>
                      Facets
                      <InfoTip id="component.behavior.facets" label="Facets" />
                    </>,
                    <Schedule
                      caption="Facets"
                      captionHidden
                      rows={facets}
                      rowKey={([name]) => name}
                      columns={[
                        {
                          key: "facet",
                          label: "Facet",
                          kind: "mono",
                          render: ([name]) => name,
                        },
                        {
                          key: "from",
                          label: "From",
                          kind: "mono",
                          render: ([, f]) => list(f.from),
                        },
                        {
                          key: "values",
                          label: "Values",
                          kind: "mono",
                          render: ([, f]) =>
                            Object.keys(f.values ?? {}).join(", "),
                        },
                      ]}
                    />,
                  )
                : null}
              {transitions.length
                ? section(
                    <>
                      Transitions
                      <InfoTip
                        id="component.behavior.guards"
                        label="Transitions"
                      />
                    </>,
                    <Schedule
                      caption="Transitions"
                      captionHidden
                      rows={transitions}
                      rowKey={(t) => `${t.i}`}
                      columns={[
                        {
                          key: "on",
                          label: "On",
                          kind: "mono",
                          render: (t) => t.on,
                        },
                        {
                          key: "guard",
                          label: "Allowed when",
                          kind: "prose",
                          render: (t) => describeGuard(t.guard),
                        },
                        {
                          key: "do",
                          label: "Does",
                          kind: "prose",
                          render: (t) => describeEffect(t.do),
                        },
                        {
                          key: "emit",
                          label: "Emits",
                          kind: "mono",
                          render: (t) => t.emit ?? "",
                        },
                      ]}
                    />,
                  )
                : null}
              <p className={r.sources}>
                <span>Source</span>
                <ExternalLink
                  href={`${REPO}/packages/design-data/behaviors/${component.name}.json`}
                >
                  Behavior on GitHub
                </ExternalLink>
              </p>
            </div>
          </swc-accordion-item>
        </swc-accordion>
      ) : null}

      {accessibilityGuidelines.length > 0 ? (
        <div className={r.behaviorSection} data-site-a11y-guidelines="">
          <h3 className={r.subTitle}>
            Accessibility guidance
            <span className={r.count}>{accessibilityGuidelines.length}</span>
          </h3>
          <swc-accordion
            quiet
            size="s"
            density="compact"
            allow-multiple
            level={4}
            className={r.a11yAccordion}
          >
            {accessibilityGuidelines.map((item) => {
              const isHot = item.index === guideline;
              return (
                <swc-accordion-item
                  key={item.index}
                  ref={isHot ? hotGuideRef : undefined}
                  open={isHot}
                  data-site-guideline={item.index}
                >
                  <span slot="label">{item.title}</span>
                  <div className={r.guideBody}>
                    {item.paragraphs.length > 0 ? (
                      item.paragraphs.map((para, n) => (
                        <p key={n} className={s.note}>
                          {para}
                        </p>
                      ))
                    ) : (
                      <p className={s.note}>{item.title}</p>
                    )}
                  </div>
                </swc-accordion-item>
              );
            })}
          </swc-accordion>
        </div>
      ) : null}
    </div>
  );
}
