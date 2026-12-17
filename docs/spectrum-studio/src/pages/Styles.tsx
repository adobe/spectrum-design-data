// Copyright 2026 Adobe. All rights reserved.
import { Text } from "@react-spectrum/s2";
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
import { selectedStyleTypeAtom } from "../state/view/authoringPages";
import {
  COLOR_ROLES_TYPE_ID,
  COMPOSED_STYLES_TYPE_ID,
  defaultStyleRows,
  STYLE_TYPE_PAGES,
  stylesInType,
} from "../features/authoringPages";
import {
  CARD_VISUAL_LIMIT,
  cardVisual,
  colorRoleCardItems,
} from "../features/authoringCardVisuals";
import {
  colorSystemDocumentAtom,
  resolvedColorSystemDocumentAtom,
} from "../features/color-system/state";
import { buildScaleData } from "../features/color-system/scaleGeneration";
import { termLabel } from "../features/taxonomy/termPresentation";
import { ColorRolesView } from "../panels/styles/ColorRoles";
import { ComposedStyleEditor } from "../views/styles/ComposedStyleEditor";
import Design from "./Design";
import "./AuthoringPages.css";

export default function Styles() {
  const [selected, select] = useAtom(selectedStyleTypeAtom);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const clearFocus = useCallback(() => setReturnFocus(null), []);
  const selectStyle = useSetAtom(selectedStyleIdAtom);
  const document = useAtomValue(stylesDocumentAtom);
  const artifacts = useAtomValue(styleLibraryArtifactsAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const colors = useAtomValue(colorSystemDocumentAtom);
  const mode = useAtomValue(browserModeContextAtom);
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  const current = STYLE_TYPE_PAGES.find((type) => type.id === selected);
  const gamut = colors.settings.colorOutput.authoringGamut;
  const roleColors = useAtomValue(resolvedColorSystemDocumentAtom);
  const roleItems = useMemo(() => {
    const ramps = new Map(
      roleColors.scales.map((scale) => [
        scale.id,
        buildScaleData(scale, roleColors.settings.colorOutput).ramp.map(
          (color) => color.css,
        ),
      ]),
    );
    return colorRoleCardItems(
      document.colorRoles.map((role) => {
        const term = taxonomy.terms.find(
          (entry) => entry.id === role.roleTermId,
        );
        return {
          id: role.id,
          label: term ? termLabel(term.value) : "Unavailable role",
          ramp: ramps.get(role.scaleId),
        };
      }),
    );
  }, [document.colorRoles, taxonomy.terms, roleColors]);
  const cards = useMemo(
    () =>
      STYLE_TYPE_PAGES.map((type) => {
        const items =
          type.id === COLOR_ROLES_TYPE_ID
            ? roleItems
            : stylesInType(document.recipes, type.id)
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
        };
      }),
    [
      document.recipes,
      artifacts.rows,
      taxonomy,
      mode.key,
      surface,
      gamut,
      roleItems,
    ],
  );
  const back = current && (
    <AuthoringBreadcrumbs
      root="Appearance"
      current={current.label}
      onBack={() => {
        setReturnFocus(current.id);
        select(null);
      }}
    />
  );
  if (current?.id === COLOR_ROLES_TYPE_ID)
    return (
      <div className="authoringPage">
        <div className="authoringDetailBar">{back}</div>
        <ColorRolesView
          title={current.label}
          description={current.description}
        />
      </div>
    );
  if (current?.id === COMPOSED_STYLES_TYPE_ID)
    return (
      <div className="authoringPage">
        <div className="authoringDetailBar">{back}</div>
        <ComposedStyleEditor
          title={current.label}
          description={current.description}
        />
      </div>
    );
  if (current?.kind)
    return (
      <div className="authoringPage">
        <Design
          fixedSection="concepts"
          styleKind={current.kind}
          header={back}
        />
      </div>
    );
  if (current)
    return (
      <div className="authoringPage">
        <div className="authoringDetailBar">{back}</div>
        <div className="authoringPageMessage">
          <Text>
            Gradient positions are not yet supported by the Styles model.
          </Text>
        </div>
      </div>
    );
  return (
    <div className={`authoringPage authoringLanding ${PAGE_BODY_CLASS}`}>
      <PageHeader
        title="Appearance"
        description={
          <EditablePageDescription page="styles" title="Appearance" />
        }
      />
      <AuthoringCardView
        label="Appearance types"
        cards={cards}
        focusId={returnFocus}
        onFocused={clearFocus}
        onOpen={(id) => {
          if (id !== COLOR_ROLES_TYPE_ID && id !== COMPOSED_STYLES_TYPE_ID)
            selectStyle(stylesInType(document.recipes, id)[0]?.id ?? null);
          select(id);
        }}
      />
    </div>
  );
}
