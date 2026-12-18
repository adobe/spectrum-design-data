// Copyright 2026 Adobe. All rights reserved.
import { Tab, TabList, TabPanel, Tabs } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useMemo, useState } from "react";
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
import { CategoryIcon } from "../components/CategoryIcon";
import {
  stylesDocumentAtom,
  selectedStyleIdAtom,
  styleLibraryArtifactsAtom,
} from "../features/styles/state";
import { styleName } from "../features/styles/generation";
import { stylePreview } from "../features/styles/preview";
import { taxonomyDocumentAtom } from "../features/taxonomy/state";
import { browserModeContextAtom } from "../features/tokens/browserState";
import { elementsSurfaceStyleAtom } from "../state/view/elementsSurface";
import {
  appearanceTabAtom,
  selectedStyleTypeAtom,
} from "../state/view/authoringPages";
import {
  APPEARANCE_TABS,
  COLOR_ROLES_TYPE_ID,
  COMPOSED_STYLES_TYPE_ID,
  defaultStyleRows,
  STYLE_TYPE_PAGES,
  stylesInType,
  type AppearanceTabId,
} from "../features/authoringPages";
import {
  CARD_VISUAL_LIMIT,
  cardVisual,
} from "../features/authoringCardVisuals";
import { colorSystemDocumentAtom } from "../features/color-system/state";
import { ColorRolesView } from "../panels/styles/ColorRoles";
import { ComposedStyleEditor } from "../views/styles/ComposedStyleEditor";
import Design from "./Design";
import "./AuthoringPages.css";

const tabsStyles = style({ flexGrow: 1, minHeight: 0, minWidth: 0 });

export default function Styles() {
  const [selected, select] = useAtom(selectedStyleTypeAtom);
  const [tab, setTab] = useAtom(appearanceTabAtom);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const clearFocus = useCallback(() => setReturnFocus(null), []);
  const selectStyle = useSetAtom(selectedStyleIdAtom);
  const document = useAtomValue(stylesDocumentAtom);
  const artifacts = useAtomValue(styleLibraryArtifactsAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const colors = useAtomValue(colorSystemDocumentAtom);
  const mode = useAtomValue(browserModeContextAtom);
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  const current = STYLE_TYPE_PAGES.find(
    (type) => type.id === selected && type.kind,
  );
  // Links to Color roles or Styles name the tab rather than a card.
  const activeTab =
    selected === COLOR_ROLES_TYPE_ID || selected === COMPOSED_STYLES_TYPE_ID
      ? selected
      : tab;
  const gamut = colors.settings.colorOutput.authoringGamut;
  const cards = useMemo(
    () =>
      STYLE_TYPE_PAGES.filter((type) => type.kind).map((type) => {
        const items = stylesInType(document.recipes, type.id)
          .slice(0, CARD_VISUAL_LIMIT)
          .map((recipe) => ({
            id: recipe.id,
            label: styleName(recipe, taxonomy),
            ...stylePreview(
              recipe,
              defaultStyleRows(artifacts.rows, recipe, mode.key),
              String(surface.backgroundColor),
              gamut,
            ),
          }));
        return {
          tab: type.tab,
          card: {
            id: type.id,
            title: type.label,
            description: type.description,
            preview: (
              <CardVisual
                visual={cardVisual(items)}
                style={surface}
                fallback={<CategoryIcon category="styles" />}
              />
            ),
          },
        };
      }),
    [document.recipes, artifacts.rows, taxonomy, mode.key, surface, gamut],
  );
  if (current)
    return (
      <div className="authoringPage">
        <Design
          fixedSection="concepts"
          styleType={current}
          header={
            <AuthoringBreadcrumbs
              root="Appearance"
              current={current.label}
              onBack={() => {
                setReturnFocus(current.id);
                setTab(current.tab);
                select(null);
              }}
            />
          }
        />
      </div>
    );
  function panel(id: AppearanceTabId, description: string) {
    if (id === COLOR_ROLES_TYPE_ID)
      return <ColorRolesView description={description} />;
    if (id === COMPOSED_STYLES_TYPE_ID)
      return <ComposedStyleEditor description={description} />;
    return (
      <AuthoringCardView
        label={`${APPEARANCE_TABS.find((entry) => entry.id === id)?.label} types`}
        cards={cards
          .filter((entry) => entry.tab === id)
          .map((entry) => entry.card)}
        focusId={returnFocus}
        onFocused={clearFocus}
        onOpen={(typeId) => {
          selectStyle(stylesInType(document.recipes, typeId)[0]?.id ?? null);
          select(typeId);
        }}
      />
    );
  }
  return (
    <div className={`authoringPage authoringLanding ${PAGE_BODY_CLASS}`}>
      <PageHeader
        title="Appearance"
        description={
          <EditablePageDescription page="styles" title="Appearance" />
        }
      />
      <Tabs
        aria-label="Appearance"
        selectedKey={activeTab}
        styles={tabsStyles}
        onSelectionChange={(key) => {
          const next = APPEARANCE_TABS.find((entry) => entry.id === key);
          if (!next) return;
          setTab(next.id);
          if (selected) select(null);
        }}
      >
        <TabList>
          {APPEARANCE_TABS.map((entry) => (
            <Tab key={entry.id} id={entry.id}>
              {entry.label}
            </Tab>
          ))}
        </TabList>
        {APPEARANCE_TABS.map((entry) => (
          <TabPanel
            key={entry.id}
            id={entry.id}
            UNSAFE_className="appearanceTabPanel"
          >
            {panel(entry.id, entry.description)}
          </TabPanel>
        ))}
      </Tabs>
    </div>
  );
}
