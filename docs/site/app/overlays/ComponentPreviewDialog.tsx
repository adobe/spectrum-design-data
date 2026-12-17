// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ColorScheme } from "../types";
import { U } from "../components/marks";
import { useWidth } from "../components/useWidth";
import { loadComponents, loadTokens, loadUsage, useLoaded } from "../data";
import { ComponentPlan } from "../drawings/ComponentPlan";
import { solve } from "../engine/loadEngine";
import type { Navigate } from "../location";
import s from "../site.module.css";
import type { ComponentInfo } from "../types";
import { sceneRequest, sizeLabel, stateLabel } from "../utils/componentOptions";
import { sceneToPlan, type Scene } from "../utils/plan";
import m from "./ComponentPreviewDialog.module.css";
import { buildPreviewDraw, tokenBindingsForComponent } from "./helpers";
import { ModalDialog } from "./ModalDialog";
import type { ComponentDialogRequest } from "./types";

interface Props {
  request: ComponentDialogRequest;
  colorScheme: ColorScheme;
  navigate: Navigate;
  backLabel?: string;
  onBack?: () => void;
  onClose: () => void;
}

const categoryLabel = (category: string) => {
  const words = category.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function PreviewVisual({
  component,
  drawOptions,
  colorScheme,
  shownPart,
  hotToken,
  onHoverPart,
  onPickPart,
}: {
  component: ComponentInfo;
  drawOptions?: Record<string, string | boolean | number>;
  colorScheme: ColorScheme;
  shownPart?: string;
  hotToken?: string | ReadonlySet<string>;
  onHoverPart: (part: string | undefined) => void;
  onPickPart: (part: string | undefined) => void;
}) {
  const draw = useMemo(
    () => buildPreviewDraw(component, drawOptions),
    [component, drawOptions],
  );
  const requestKey = useMemo(
    () => JSON.stringify(sceneRequest(component, draw, colorScheme)),
    [component, draw, colorScheme],
  );
  const [result, setResult] = useState<
    { key: string; scene: Scene } | { key: string; error: string } | null
  >(null);
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();
  const [fontSize, setFontSize] = useState(12);

  useEffect(() => {
    const value = parseFloat(
      getComputedStyle(frameRef.current ?? document.body).getPropertyValue(
        "--swc-font-size-75",
      ),
    );
    if (value > 0) setFontSize(value);
  }, [frameRef]);

  useEffect(() => {
    let live = true;
    solve(JSON.parse(requestKey)).then(
      (scene) => live && setResult({ key: requestKey, scene }),
      (error: Error) =>
        live && setResult({ key: requestKey, error: error.message }),
    );
    return () => {
      live = false;
    };
  }, [requestKey]);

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
            frameWidth: Math.max(240, frameWidth - 32),
            unit: U,
            fontSize,
            anatomy: component.anatomy.map((a) => a.name),
          })
        : null,
    [scene, frameWidth, fontSize, component],
  );
  const summary = `${sizeLabel(draw.size)} · ${stateLabel(draw.state)} · ${draw.scale === "desktop" ? "Desktop" : "Mobile"}`;

  return (
    <div className={m.drawingBox}>
      <div
        className={m.frame}
        ref={frameRef}
        data-scroll-fade="x"
        data-updating={isUpdating ? "" : undefined}
        aria-busy={isUpdating || undefined}
      >
        {currentError ? (
          <p className={s.note}>The drawing didn’t load: {currentError}</p>
        ) : plan && plan.outlines.length ? (
          <ComponentPlan
            plan={plan}
            label={`${component.displayName}, ${summary}`}
            selectedPart={shownPart}
            hotToken={hotToken}
            onHoverPart={onHoverPart}
            onPickPart={onPickPart}
          />
        ) : plan ? (
          <p className={s.note}>
            The recipe produced no parts to draw for this combination.
          </p>
        ) : (
          <div className={s.loading}>
            <swc-progress-circle label={`Drawing ${component.displayName}`} />
          </div>
        )}
      </div>
      <div className={m.caption}>
        <span>
          {component.displayName}, {summary}
        </span>
        <span className={s.mono}>{plan ? `Scale ${plan.scale} : 1` : ""}</span>
      </div>
    </div>
  );
}

// The hovered part's description. The slot keeps the tallest height it has reached, because the
// dialog is centered: if it shrank when the pointer left a callout, the dialog would re-center,
// move the callout back under the pointer, and flicker.
function PartDescription({ text }: { text: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let tallest = 0;
    const observer = new ResizeObserver(() => {
      const height = el.getBoundingClientRect().height;
      if (height > tallest) {
        tallest = height;
        el.style.minBlockSize = `${height}px`;
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <p ref={ref} className={m.partDesc}>
      {text}
    </p>
  );
}

export function ComponentPreviewDialog({
  request,
  colorScheme,
  navigate,
  backLabel,
  onBack,
  onClose,
}: Props) {
  const components = useLoaded(loadComponents);
  const tokens = useLoaded(loadTokens);
  const usage = useLoaded(loadUsage);

  const [activePart, setActivePart] = useState<string | undefined>(
    request.part,
  );
  const [hoverPart, setHoverPart] = useState<string | undefined>();

  const component = useMemo(
    () => components?.find((c) => c.name === request.componentName) ?? null,
    [components, request.componentName],
  );

  const shownPart = hoverPart ?? activePart;
  const matchingBindings = useMemo(() => {
    if (!request.hotToken || !usage || !tokens || !component) return [];
    return tokenBindingsForComponent(
      usage,
      tokens,
      request.hotToken,
      component.name,
      colorScheme,
    );
  }, [request.hotToken, usage, tokens, component, colorScheme]);

  const hotTokens = useMemo<string | ReadonlySet<string> | undefined>(() => {
    if (!request.hotToken) return undefined;
    if (matchingBindings.length === 0) return request.hotToken;
    return new Set([
      request.hotToken,
      ...matchingBindings.map((row) => row.tokenName),
    ]);
  }, [request.hotToken, matchingBindings]);

  const shownPartInfo = useMemo(
    () => component?.anatomy.find((a) => a.name === shownPart),
    [component, shownPart],
  );

  const handleOpenFull = () => {
    if (request.onOpenFull) {
      request.onOpenFull();
      return;
    }
    onClose();
    navigate({
      scene: "component",
      component: component?.name ?? request.componentName,
      part: activePart,
    });
  };

  const title = component?.displayName ?? request.componentName;
  const headerStart =
    backLabel && onBack ? (
      <swc-action-button size="s" quiet onClick={onBack}>
        {backLabel}
      </swc-action-button>
    ) : undefined;
  const headerMeta = component ? (
    <div className={m.badges}>
      <swc-badge size="s" variant="neutral" subtle>
        {categoryLabel(component.category)}
      </swc-badge>
      {component.subcomponent ? (
        <swc-badge size="s" variant="neutral" subtle>
          Subcomponent
        </swc-badge>
      ) : null}
      {component.lifecycle?.deprecatedIn ? (
        <swc-badge size="s" variant="notice" subtle>
          Archived
        </swc-badge>
      ) : null}
    </div>
  ) : null;

  return (
    <ModalDialog
      title={title}
      subtitle={component?.description}
      headerStart={headerStart}
      headerMeta={headerMeta}
      width="min(48rem, calc(100vw - var(--swc-spacing-400)))"
      dataAttrs={{ "data-site-component-dialog": request.componentName }}
      onClose={onClose}
      footer={
        component ? (
          <swc-button variant="primary" size="s" onClick={handleOpenFull}>
            Open {component.displayName} page
          </swc-button>
        ) : null
      }
    >
      {!components ? (
        <div className={s.loading}>
          <swc-progress-circle label="Loading component preview" />
        </div>
      ) : !component ? (
        <p className={s.note}>
          Component “{request.componentName}” was not found in this snapshot.
        </p>
      ) : (
        <div className={m.stack}>
          {request.contextNote ? (
            <p className={m.contextNote}>{request.contextNote}</p>
          ) : null}

          {component.hasVisual ? (
            <PreviewVisual
              component={component}
              drawOptions={request.drawOptions}
              colorScheme={colorScheme}
              shownPart={shownPart}
              hotToken={hotTokens}
              onHoverPart={setHoverPart}
              onPickPart={setActivePart}
            />
          ) : (
            <p className={s.note}>
              Upstream has no visual recipe for this component yet. Its parts
              and token bindings are below.
            </p>
          )}

          {component.anatomy.length > 0 ? (
            <div>
              <h3 className={m.sectionTitle}>
                Parts <span className={s.tag}>{component.anatomy.length}</span>
              </h3>
              <ul className={m.partsList}>
                {component.anatomy.map((part, i) => {
                  const pressed = part.name === activePart;
                  return (
                    <li key={part.name}>
                      <button
                        type="button"
                        className={m.partChip}
                        aria-pressed={pressed}
                        onPointerEnter={() => setHoverPart(part.name)}
                        onPointerLeave={() => setHoverPart(undefined)}
                        onFocus={() => setHoverPart(part.name)}
                        onBlur={() => setHoverPart(undefined)}
                        onClick={() =>
                          setActivePart(pressed ? undefined : part.name)
                        }
                      >
                        <span className={m.partNum} aria-hidden="true">
                          {i + 1}
                        </span>
                        {part.name}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <PartDescription
                key={component.name}
                text={
                  shownPartInfo ? (
                    <>
                      <code className={s.mono}>{shownPartInfo.name}</code>:{" "}
                      {shownPartInfo.description}
                    </>
                  ) : (
                    "Point at a part or a numbered callout to see what it is."
                  )
                }
              />
            </div>
          ) : null}

          {request.hotToken ? (
            <div>
              <h3 className={m.sectionTitle}>
                Bindings for <code className={s.mono}>{request.hotToken}</code>{" "}
                <span className={s.tag}>{matchingBindings.length}</span>
              </h3>
              {matchingBindings.length > 0 ? (
                <div className={s.tableWrap} data-scroll-fade="x">
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th scope="col">Part</th>
                        <th scope="col">Context</th>
                        <th scope="col">Options</th>
                        <th scope="col">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchingBindings.map((row, i) => (
                        <tr
                          key={i}
                          className={
                            row.part && row.part === shownPart
                              ? s.rowHatched
                              : undefined
                          }
                        >
                          <td>{row.part ?? ""}</td>
                          <td>
                            {row.context}
                            {row.via ? (
                              <span className={s.tag}> via {row.via}</span>
                            ) : null}
                          </td>
                          <td>{row.options ?? ""}</td>
                          <td className={s.value}>
                            {row.swatch ? (
                              <span
                                className={s.swatch}
                                style={{ background: row.swatch }}
                                aria-hidden="true"
                              />
                            ) : null}
                            {row.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={s.note}>
                  No binding rows recorded for this token on{" "}
                  {component.displayName}.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </ModalDialog>
  );
}
