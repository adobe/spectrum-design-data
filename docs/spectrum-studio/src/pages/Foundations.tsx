// Copyright 2026 Adobe. All rights reserved.
import { SubPanel } from "../components/SubPanel";
import { SubPanelTabs } from "../components/SubPanelTabs";
import { SECTIONS_SUBPANEL_TABS_STATE_KEY } from "../state/view/subPanelTabs";
import { CategoryIcon } from "../components/CategoryIcon";
import { FoundationsColorPanel } from "../panels/foundations/FoundationsColorPanel";
import { FoundationsOpacityPanel } from "../panels/foundations/FoundationsOpacityPanel";
import { FoundationsCornerRadiusPanel } from "../panels/foundations/FoundationsCornerRadiusPanel";
import { FoundationsElevationPanel } from "../panels/foundations/FoundationsElevationPanel";
import { FoundationsMotionPanel } from "../panels/foundations/FoundationsMotionPanel";
import { FoundationsSizePanel } from "../panels/foundations/FoundationsSizePanel";
import { FoundationsSpacingPanel } from "../panels/foundations/FoundationsSpacingPanel";
import { FoundationsTypographyPanel } from "../panels/foundations/FoundationsTypographyPanel";
import { FoundationsIconsPanel } from "../panels/foundations/FoundationsIconsPanel";
import { Text } from "@react-spectrum/s2";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LoadingIndicator } from "../components/LoadingIndicator";
import { ViewSwitcher } from "../views/ViewSwitcher";
import { SavedAgentSkills } from "../views/AgentSkillsView";
import { subPanelTabSelectionAtom } from "../state/view/subPanelTabs";
import { SampleApp } from "../views/SampleApp";
import { TypographyElements } from "../views/typography/TypographyElements";
import { TypographyCssExport } from "../views/typography/TypographyCssExport";
import { SpacingElements } from "../views/spacing/SpacingElements";
import { SizeElements } from "../views/size/SizeElements";
import { SizeAnalyze } from "../views/size/SizeAnalyze";
import { SpacingAnalyze } from "../views/spacing/SpacingAnalyze";
import { TypographyAnalyze } from "../views/typography/TypographyAnalyze";
import { IconsElements } from "../views/IconsElements";
import { IconsAnalyze } from "../views/analyze/IconsAnalyze";
import { FoundationModeSettings } from "../panels/foundations/FoundationModeSettings";
import { RadiusElements } from "../views/radius/RadiusElements";
import { RadiusAnalyze } from "../views/radius/RadiusAnalyze";
import { ElevationElements } from "../views/elevation/ElevationElements";
import { ElevationAnalyze } from "../views/elevation/ElevationAnalyze";
import { ElevationCssExport } from "../views/elevation/ElevationCssExport";
import { colorPanelTabAtom } from "../state/view/dataVisView";
import { DataVisAnalyze } from "../views/color-system/data-vis/DataVisAnalyze";
import { DataVisCode } from "../views/color-system/data-vis/DataVisCode";
import { CurrentColorOutputBoundary } from "../components/ColorOutputBoundary";
import { OpacityElements } from "../views/opacity/OpacityElements";
import { OpacityAnalyze } from "../views/opacity/OpacityAnalyze";
import { OpacityCssExport } from "../views/opacity/OpacityCssExport";
import {
  AuthoringBreadcrumbs,
  AuthoringCardView,
} from "../components/AuthoringCards";
import {
  EditablePageDescription,
  PAGE_BODY_CLASS,
  PageHeader,
} from "../components/PageHeader";
import { CardVisual } from "../components/CardVisual";
import { primitiveReferencesAtom } from "../features/tokens/primitiveReferenceState";
import { generatedIconsAtom } from "../features/icons/state";
import { opacityResultAtom } from "../features/opacity/state";
import { foundationDetailOpenAtom } from "../state/view/authoringPages";
import {
  FOUNDATION_PAGES,
  foundationSamples,
} from "../features/authoringPages";
import {
  cardVisual,
  iconCardItems,
  opacityCardItems,
  referenceCardItem,
} from "../features/authoringCardVisuals";
import "./AuthoringPages.css";

const ColorEvaluation = lazy(() =>
  import("../views/color-system/ColorEvaluation").then((module) => ({
    default: module.ColorEvaluation,
  })),
);
const DataVisElements = lazy(() =>
  import("../views/color-system/data-vis/DataVisElements").then((module) => ({
    default: module.DataVisElements,
  })),
);
const ColorAnalyze = lazy(() =>
  import("../views/color-system/ColorAnalyze").then((module) => ({
    default: module.ColorAnalyze,
  })),
);
const CssExport = lazy(() =>
  import("../views/color-system/CssExport").then((module) => ({
    default: module.CssExport,
  })),
);

export default function Foundations() {
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useAtom(foundationDetailOpenAtom);
  const selectedTabs = useAtomValue(subPanelTabSelectionAtom);
  const setTabs = useSetAtom(subPanelTabSelectionAtom);
  const selected = selectedTabs[SECTIONS_SUBPANEL_TABS_STATE_KEY] ?? "colors";
  const current = FOUNDATION_PAGES.find(
    (foundation) => foundation.id === selected,
  );
  const clearFocus = useCallback(() => setReturnFocus(null), []);
  if (detailOpen && current)
    return (
      <div className="authoringPage">
        <FoundationEditor
          header={
            <AuthoringBreadcrumbs
              root="Foundations"
              current={current.label}
              onBack={() => {
                setReturnFocus(current.id);
                setDetailOpen(false);
              }}
            />
          }
        />
      </div>
    );
  return (
    <div className={`authoringPage authoringLanding ${PAGE_BODY_CLASS}`}>
      <PageHeader
        title="Foundations"
        description={
          <EditablePageDescription page="foundations" title="Foundations" />
        }
      />
      <FoundationCards
        focusId={returnFocus}
        onFocused={clearFocus}
        onOpen={(id) => {
          setTabs((tabs) => ({
            ...tabs,
            [SECTIONS_SUBPANEL_TABS_STATE_KEY]: id,
          }));
          setDetailOpen(true);
        }}
      />
    </div>
  );
}

function FoundationCards({
  focusId,
  onFocused,
  onOpen,
}: {
  focusId: string | null;
  onFocused: () => void;
  onOpen: (id: string) => void;
}) {
  const references = useAtomValue(primitiveReferencesAtom);
  const icons = useAtomValue(generatedIconsAtom);
  const opacity = useAtomValue(opacityResultAtom);
  const cards = useMemo(
    () =>
      FOUNDATION_PAGES.map((foundation) => {
        const items =
          foundation.id === "opacity"
            ? opacityCardItems(opacity.levels, opacity.issues)
            : foundation.id === "icons"
              ? iconCardItems(icons[0])
              : foundationSamples(
                  references,
                  foundation.category,
                  Number.POSITIVE_INFINITY,
                ).map(referenceCardItem);
        const visual = cardVisual(items, {
          lengthLayout:
            "lengthLayout" in foundation ? foundation.lengthLayout : undefined,
        });
        return {
          id: foundation.id,
          title: foundation.label,
          description: foundation.description,
          preview: (
            <CardVisual
              visual={visual}
              fallback={<CategoryIcon category={foundation.category} />}
            />
          ),
        };
      }),
    [references, icons, opacity],
  );
  return (
    <AuthoringCardView
      label="Foundations"
      cards={cards}
      onOpen={onOpen}
      focusId={focusId}
      onFocused={onFocused}
    />
  );
}

function FoundationEditor({ header }: { header?: ReactNode }) {
  const selectedTabs = useAtomValue(subPanelTabSelectionAtom);
  const selectedFoundationTab =
    selectedTabs[SECTIONS_SUBPANEL_TABS_STATE_KEY] ?? "colors";
  const dataVis = useAtomValue(colorPanelTabAtom) === "data-vis";
  const elements =
    selectedFoundationTab === "colors" ? (
      dataVis ? (
        <Suspense
          fallback={
            <LoadingIndicator size="L" aria-label="Loading data vis examples" />
          }
        >
          <DataVisElements />
        </Suspense>
      ) : (
        <Suspense
          fallback={
            <LoadingIndicator size="L" aria-label="Loading color evaluation" />
          }
        >
          <ColorEvaluation />
        </Suspense>
      )
    ) : selectedFoundationTab === "typography" ? (
      <TypographyElements />
    ) : selectedFoundationTab === "icons" ? (
      <IconsElements />
    ) : selectedFoundationTab === "spacing" ? (
      <SpacingElements />
    ) : selectedFoundationTab === "size" ? (
      <SizeElements />
    ) : selectedFoundationTab === "radius" ? (
      <RadiusElements />
    ) : selectedFoundationTab === "elevation" ? (
      <ElevationElements />
    ) : selectedFoundationTab === "opacity" ? (
      <OpacityElements />
    ) : (
      <Text>Coming soon</Text>
    );
  const analyze =
    selectedFoundationTab === "colors" ? (
      dataVis ? (
        <DataVisAnalyze />
      ) : (
        <Suspense
          fallback={
            <LoadingIndicator size="L" aria-label="Loading color analysis" />
          }
        >
          <ColorAnalyze />
        </Suspense>
      )
    ) : selectedFoundationTab === "typography" ? (
      <TypographyAnalyze />
    ) : selectedFoundationTab === "icons" ? (
      <IconsAnalyze />
    ) : selectedFoundationTab === "spacing" ? (
      <SpacingAnalyze />
    ) : selectedFoundationTab === "size" ? (
      <SizeAnalyze />
    ) : selectedFoundationTab === "radius" ? (
      <RadiusAnalyze />
    ) : selectedFoundationTab === "elevation" ? (
      <ElevationAnalyze />
    ) : selectedFoundationTab === "opacity" ? (
      <OpacityAnalyze />
    ) : undefined;
  const code =
    selectedFoundationTab === "colors" ? (
      dataVis ? (
        <DataVisCode />
      ) : (
        <Suspense
          fallback={
            <LoadingIndicator size="L" aria-label="Loading code evaluation" />
          }
        >
          <CssExport />
        </Suspense>
      )
    ) : selectedFoundationTab === "typography" ? (
      <TypographyCssExport />
    ) : selectedFoundationTab === "elevation" ? (
      <ElevationCssExport />
    ) : selectedFoundationTab === "opacity" ? (
      <OpacityCssExport />
    ) : (
      <Text>Coming soon</Text>
    );

  return (
    <div className="pageWithSubPanel" data-component="FoundationsLayout">
      <SubPanel header={header}>
        <SubPanelTabs
          contentOnly
          aria-label="Foundation sections"
          stateKey={SECTIONS_SUBPANEL_TABS_STATE_KEY}
          tabs={[
            {
              id: "colors",
              label: "Colors",
              icon: <CategoryIcon category="color" />,
              content: (
                <>
                  <FoundationModeSettings foundation="color" />
                  <FoundationsColorPanel />
                </>
              ),
              noPadding: true,
            },
            {
              id: "opacity",
              label: "Opacity",
              icon: <CategoryIcon category="opacity" />,
              content: <FoundationsOpacityPanel />,
              noPadding: true,
            },
            {
              id: "typography",
              label: "Typography",
              icon: <CategoryIcon category="typography" />,
              content: <FoundationsTypographyPanel />,
              noPadding: true,
            },
            {
              id: "icons",
              label: "Icons",
              icon: <CategoryIcon category="icons" />,
              content: <FoundationsIconsPanel />,
              noPadding: true,
            },
            {
              id: "spacing",
              label: "Spacing",
              icon: <CategoryIcon category="spacing" />,
              content: (
                <>
                  <FoundationModeSettings foundation="spacing" />
                  <FoundationsSpacingPanel />
                </>
              ),
              noPadding: true,
            },
            {
              id: "size",
              label: "Size",
              icon: <CategoryIcon category="size" />,
              content: <FoundationsSizePanel />,
              noPadding: true,
            },
            {
              id: "radius",
              label: "Corner radius",
              icon: <CategoryIcon category="radius" />,
              content: (
                <>
                  <FoundationModeSettings foundation="radius" />
                  <FoundationsCornerRadiusPanel />
                </>
              ),
              noPadding: true,
            },
            {
              id: "elevation",
              label: "Elevation",
              icon: <CategoryIcon category="elevation" />,
              content: <FoundationsElevationPanel />,
              noPadding: true,
            },
            {
              id: "motion",
              label: "Motion",
              icon: <CategoryIcon category="motion" />,
              content: (
                <>
                  <FoundationModeSettings foundation="motion" />
                  <FoundationsMotionPanel />
                </>
              ),
              noPadding: true,
            },
          ]}
        />
      </SubPanel>
      <CurrentColorOutputBoundary>
        <ViewSwitcher
          aria-label="Foundation sections"
          dataComponent="Foundations"
          hasElementsSurface={selectedFoundationTab !== "motion"}
          elements={elements}
          apps={<SampleApp />}
          analyze={analyze}
          code={code}
          skills={
            selectedFoundationTab === "colors" && !dataVis ? (
              <SavedAgentSkills area="color" />
            ) : undefined
          }
        />
      </CurrentColorOutputBoundary>
    </div>
  );
}
