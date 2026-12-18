// Copyright 2026 Adobe. All rights reserved.
// View mode page for one component: name, description and a playground with
// two views. Preview acts like the real component (hover, press and keyboard
// focus show those states) with a switch or dropdown per property. Specs
// reveals the parts on hover beside a properties table. Both cover the
// component's exposed properties: its own, and those it includes from
// structures with only their allowed values.
// The drawing comes from the same preview worker as the editor's Design view.
import {
  SegmentedControl,
  SegmentedControlItem,
  Text,
} from "@react-spectrum/s2";
import Code from "@react-spectrum/s2/icons/Code";
import Play from "@react-spectrum/s2/icons/Play";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMemo, useState, type ReactNode } from "react";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { svgSize } from "../../features/components/canvasGeometry";
import type { ComponentRecord } from "../../features/components/model";
import { EditorEmptyState } from "../../panels/design/EditorEmptyState";
import { ViewModePage, ViewStage } from "../view-mode/ViewModePage";
import { partsChangedBy } from "./componentPageData";
import {
  isDisabledSelection,
  liveSelection,
  NO_INTERACTION,
  type LiveInteraction,
} from "./componentPlayground";
import { ComponentPropertiesTable } from "./ComponentPropertiesTable";
import { ComponentStructureLoader } from "./StructureLoader";
import { PartDetail, PartList, PartOverlay } from "./ComponentPlaygroundParts";
import {
  LivePreviewTarget,
  PreviewControls,
} from "./ComponentPlaygroundPreview";
import {
  useComponentPlayground,
  type PlaygroundRender,
} from "./useComponentPlayground";
import "./ComponentViewPage.css";

const titleStyles = style({ font: "heading-2xl", margin: 0 });
const descriptionStyles = style({
  font: "body",
  color: "neutral-subdued",
  margin: 0,
});

export const svgSource = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** The name and description at the top of the page. */
export function ComponentViewHeader({
  component,
  header,
}: {
  component: ComponentRecord;
  header?: ReactNode;
}) {
  const description = component.declaration.description;
  return (
    <>
      {header}
      <h1 className={titleStyles}>{component.declaration.displayName}</h1>
      {description && (
        <p className={`${descriptionStyles} componentViewDescription`}>
          {description}
        </p>
      )}
    </>
  );
}

/** The `main` drawing (or `drawing`) at actual size; `children` are laid over it. */
export function PlaygroundStage({
  name,
  playground,
  drawing,
  children,
}: {
  name: string;
  playground: ReturnType<typeof useComponentPlayground>;
  drawing?: PlaygroundRender;
  children?: (main: PlaygroundRender) => ReactNode;
}) {
  const { work } = playground;
  const main = drawing ?? playground.main;
  const size = (main && svgSize(main.svg)) ?? undefined;
  return (
    <ViewStage className="componentViewStage">
      <DerivedContentBoundary
        state={playground.ready ? work.status : "pending"}
        label={`Drawing ${name}`}
        error={work.error}
        onRetry={work.retry}
        loader={
          main ? undefined : (
            <ComponentStructureLoader
              editor={playground.editor}
              label={`Drawing ${name}`}
            />
          )
        }
      >
        {main ? (
          <div className="componentViewSample" style={size}>
            <img alt={name} src={svgSource(main.svg)} {...(size ?? {})} />
            {children?.(main)}
          </div>
        ) : (
          work.status === "ready" && (
            <EditorEmptyState heading="No component preview is available" />
          )
        )}
      </DerivedContentBoundary>
    </ViewStage>
  );
}

export type PlaygroundView = "preview" | "specs";

export function ComponentViewPage({
  component,
  header,
}: {
  component: ComponentRecord;
  header?: ReactNode;
}) {
  const playground = useComponentPlayground(component);
  const name = component.declaration.displayName;
  const changed = useMemo(
    () => partsChangedBy(component, playground.editor),
    [component, playground.editor],
  );
  const [view, setView] = useState<PlaygroundView>("preview");
  const [live, setLive] = useState<LiveInteraction>(NO_INTERACTION);
  const [hoveredPart, setHoveredPart] = useState<string>();
  const [hoveredProperty, setHoveredProperty] = useState<string>();
  const [pinned, setPinned] = useState<string>();
  const lit = new Set<string>([
    ...(pinned ? [pinned] : []),
    ...(hoveredPart ? [hoveredPart] : []),
    ...(hoveredProperty ? (changed.get(hoveredProperty) ?? []) : []),
  ]);
  const disabled = isDisabledSelection(playground.selection);
  const liveDrawing = playground.drawingFor(
    liveSelection(playground.controls, playground.selection, live),
  );
  const preview = (
    <div className="componentViewPlayground">
      <div className="componentViewPreview">
        <PlaygroundStage
          name={name}
          playground={playground}
          drawing={liveDrawing}
        >
          {() => (
            <LivePreviewTarget
              name={name}
              disabled={disabled}
              onChange={setLive}
            />
          )}
        </PlaygroundStage>
      </div>
      <PreviewControls
        name={name}
        controls={playground.controls}
        selection={playground.selection}
        onPick={playground.pick}
      />
    </div>
  );
  const specs = (
    <div className="componentViewPlayground">
      <div className="componentViewPreview">
        <PlaygroundStage name={name} playground={playground}>
          {(main) => (
            <PartOverlay
              main={main}
              lit={lit}
              onHover={setHoveredPart}
              onPin={(part) =>
                setPinned((current) => (current === part ? undefined : part))
              }
            />
          )}
        </PlaygroundStage>
        <PartList
          component={component}
          pinned={pinned}
          onHover={setHoveredPart}
          onPin={setPinned}
        />
        <PartDetail component={component} part={hoveredPart ?? pinned} />
      </div>
      <ComponentPropertiesTable
        name={name}
        controls={playground.controls}
        sources={playground.sources}
        selection={playground.selection}
        onPick={playground.pick}
        onHover={setHoveredProperty}
      />
    </div>
  );
  return (
    <ViewModePage
      id="component"
      header={<ComponentViewHeader component={component} header={header} />}
      sections={[
        {
          id: "playground",
          label: "Playground",
          content: (
            <div
              className="componentViewPlaygroundArea"
              data-component="ComponentPlayground"
            >
              <SegmentedControl
                aria-label="Playground view"
                selectedKey={view}
                onSelectionChange={(key) => {
                  setView(key as PlaygroundView);
                  setLive(NO_INTERACTION);
                }}
              >
                <SegmentedControlItem id="preview">
                  <Play />
                  <Text>Preview</Text>
                </SegmentedControlItem>
                <SegmentedControlItem id="specs">
                  <Code />
                  <Text>Specs</Text>
                </SegmentedControlItem>
              </SegmentedControl>
              {view === "preview" ? preview : specs}
            </div>
          ),
        },
      ]}
    />
  );
}
