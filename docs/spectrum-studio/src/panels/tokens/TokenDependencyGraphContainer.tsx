// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { DialogContainer } from "@react-spectrum/s2";
import {
  browserModeContextAtom,
  browserTokensAtom,
} from "../../features/tokens/browserState";
import {
  componentsDocumentAtom,
  selectedComponentIdAtom,
} from "../../features/components/documentState";
import { activePageAtom } from "../../state/view/navigation";
import {
  selectedStyleTypeAtom,
  structureDetailOpenAtom,
} from "../../state/view/authoringPages";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { structuresDocumentAtom } from "../../features/structures/documentState";
import { selectedStructureIdAtom } from "../../features/structures/state";
import {
  selectedStyleIdAtom,
  styleLibraryArtifactsAtom,
  stylesDocumentAtom,
} from "../../features/styles/state";
import { styleName } from "../../features/styles/generation";
import { stylePreview } from "../../features/styles/preview";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { colorSystemDocumentAtom } from "../../features/color-system/state";
import {
  COLOR_ROLES_TYPE_ID,
  defaultStyleRows,
  styleTypeForRecipe,
} from "../../features/authoringPages";
import { cardVisual } from "../../features/authoringCardVisuals";
import { CardVisual } from "../../components/CardVisual";
import { CategoryIcon } from "../../components/CategoryIcon";
import { StructureThumbnail } from "../../views/structures/StructureThumbnail";
import {
  OwnerOverviewDialog,
  RuleOverviewDialog,
} from "../../views/tokens/OwnerOverviewDialog";
import { layerEntries } from "../../features/components/composition";
import { authoringSnapshotAtom } from "../../features/edit-session/state";
import {
  afterNextPaint,
  tokenInspectorDataAtom,
  tokenInspectorWarmAtom,
} from "../../features/tokens/inspectorWarmup";
import {
  aliasRowTokenIds,
  buildTokenDependencyGraph,
  directTokenFor,
  placedStructureIds,
  tokenComponentAssignments,
  tokenReferenceEdges,
  type GraphComponentSource,
  type GraphRule,
  type GraphTokenSource,
} from "../../features/tokens/dependencyGraph";
import { isTshirtRule } from "../../features/logic/model";
import { generatorTermId } from "../../features/logic/generator";
import { ruleConsumersAtom } from "../../features/logic/state";
import { showRuleTypeAtom } from "../../state/view/logicView";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { TokenDependencyGraph } from "../../views/tokens/TokenDependencyGraph";
import { ComponentTokenUsageDialog } from "../../views/tokens/ComponentTokenUsageDialog";

type InspectorData = ReturnType<(typeof tokenInspectorDataAtom)["read"]>;
const pendingDataAtom = atom<InspectorData | null>(null);

/** Feeds the graph view from the token catalog, live tokens and components. */
export function TokenDependencyGraphContainer({
  tokenId,
  ownerKey,
  onSelectToken,
  onSelectOwner,
  onOpenToken,
}: {
  tokenId?: string;
  /** Centered Structure or Style node id, used when no token is selected. */
  ownerKey?: string;
  onSelectToken: (id: string) => void;
  onSelectOwner: (nodeId: string) => void;
  onOpenToken: (id: string) => void;
}) {
  const warm = useAtomValue(tokenInspectorWarmAtom);
  // Paint the pane before reading the catalog when it has not been computed yet.
  const [ready, setReady] = useState(warm);
  useEffect(
    () => (ready ? undefined : afterNextPaint(() => setReady(true))),
    [ready],
  );
  const data = useAtomValue<InspectorData | null>(
    ready ? tokenInspectorDataAtom : pendingDataAtom,
  );
  const tokens = useAtomValue(browserTokensAtom);
  const components = useAtomValue(componentsDocumentAtom).components;
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const stylesDocument = useAtomValue(stylesDocumentAtom);
  const snapshot = useAtomValue(authoringSnapshotAtom);
  const taxonomy = snapshot.taxonomy;
  const ruleList = snapshot.rules;
  // Generated rows name the Structure, Style or color role that created them,
  // and the rules that shaped them, so the graph shows how they were authored.
  const graphTokens = useMemo(() => {
    const termName = (id: string) =>
      termLabel(taxonomy?.terms.find((term) => term.id === id)?.value ?? id);
    const rulesById = new Map((ruleList ?? []).map((rule) => [rule.id, rule]));
    const colorRoleIds = new Set(
      stylesDocument.colorRoles.map((role) => role.id),
    );
    const styleRules = (recipeId: string, outputId?: string): GraphRule[] => {
      if (!outputId) return [];
      const recipe = stylesDocument.recipes.find(
        (item) => item.id === recipeId,
      );
      const application = recipe?.applications.find((item) =>
        item.outputIds.includes(outputId),
      );
      const rule = application && rulesById.get(application.ruleId);
      if (!rule) return [];
      const output =
        rule.type === "conditional"
          ? rule.outputs?.find((item) => item.id === outputId)
          : undefined;
      const outputLabel = output
        ? Object.values(output.classification)
            .flatMap((value) => (Array.isArray(value) ? value : [value]))
            .map((id) => termName(String(id)))
            .join(" + ")
        : undefined;
      return [
        {
          id: rule.id,
          label: rule.name,
          outputId,
          ...(outputLabel ? { outputLabel } : {}),
        },
      ];
    };
    const structureRules = (ruleIds: readonly string[], size: string) =>
      ruleIds.flatMap((ruleId): GraphRule[] => {
        const rule = rulesById.get(ruleId);
        if (!rule || !isTshirtRule(rule)) return [];
        const rounding =
          rule.movement === "ratio" && rule.roundingRuleId
            ? rulesById.get(rule.roundingRuleId)
            : undefined;
        return [
          {
            id: rule.id,
            label: rule.name,
            outputId: size,
            outputLabel: termName(generatorTermId(size)),
          },
          ...(rounding ? [{ id: rounding.id, label: rounding.name }] : []),
        ];
      });
    return tokens.map((token): GraphTokenSource => {
      if (token.semantic?.structureId)
        return {
          ...token,
          owner: {
            kind: "structure",
            id: token.semantic.structureId,
            label: token.semantic.structureName || token.semantic.structureId,
          },
          rules: structureRules(token.semantic.ruleIds, token.semantic.size),
        };
      const style = token.style;
      if (!style?.recipeId) return token;
      // Color roles alias a whole scale; they share Style rows but are not Styles.
      const colorRole = colorRoleIds.has(style.recipeId);
      return {
        ...token,
        owner: {
          kind: colorRole ? "color-role" : "style",
          id: style.recipeId,
          label: token.groupLabel || style.recipeId,
        },
        rules: colorRole ? [] : styleRules(style.recipeId, style.outputId),
      };
    });
  }, [tokens, stylesDocument, ruleList, taxonomy]);
  const graphComponents = useMemo(
    () =>
      components.map(
        (component): GraphComponentSource => ({
          ...component,
          structureIds: placedStructureIds(
            layerEntries(component.editor?.layers ?? []).flatMap(({ layer }) =>
              layer.kind === "structureReference" ? [layer.structureId] : [],
            ),
            structures,
          ),
        }),
      ),
    [components, structures],
  );
  const selectComponent = useSetAtom(selectedComponentIdAtom);
  const selectPage = useSetAtom(activePageAtom);
  const focusKey = tokenId ?? ownerKey;
  // "+N more" expansions belong to one graph focus.
  const [expanded, setExpanded] = useState<{
    focus?: string;
    ids: Set<string>;
  }>({ ids: new Set() });
  const expandedIds = expanded.focus === focusKey ? expanded.ids : undefined;
  const [componentId, setComponentId] = useState<string>();
  const [ownerDialog, setOwnerDialog] = useState(false);

  const catalog = data?.catalog.status === "ready" ? data.catalog : undefined;
  const usageTokens = data?.usageCatalog.tokens;
  const relations = useMemo(
    () =>
      catalog && usageTokens
        ? {
            edges: tokenReferenceEdges(catalog.rows, usageTokens),
            rowTokenIds: aliasRowTokenIds(catalog.rows),
          }
        : undefined,
    [catalog, usageTokens],
  );
  const graph = useMemo(
    () =>
      relations && focusKey
        ? buildTokenDependencyGraph({
            tokenId,
            ownerKey: tokenId ? undefined : ownerKey,
            tokens: graphTokens,
            components: graphComponents,
            ...relations,
            expanded: expandedIds,
          })
        : undefined,
    [
      relations,
      focusKey,
      tokenId,
      ownerKey,
      graphTokens,
      graphComponents,
      expandedIds,
    ],
  );
  const byId = useMemo(
    () => new Map(tokens.map((token) => [token.id, token])),
    [tokens],
  );
  const status = !data
    ? ({ kind: "loading" } as const)
    : data.catalog.status !== "ready"
      ? ({ kind: "error", message: data.catalog.error } as const)
      : focusKey && !graph
        ? ({
            kind: "error",
            message: tokenId
              ? "This token is no longer available."
              : ownerKey?.startsWith("rule:")
                ? "This rule no longer shapes any tokens."
                : "This Structure, Style or color role no longer creates any tokens.",
          } as const)
        : undefined;
  const component = componentId
    ? components.find((item) => item.id === componentId)
    : undefined;
  const usage = useMemo(() => {
    if (!component || !relations || !graph) return undefined;
    // A centered Structure or Style reaches a component through any token it creates.
    const ids = graph.tokenId ? [graph.tokenId] : graph.generated;
    return [
      ...new Set(
        ids.flatMap(
          (id) =>
            tokenComponentAssignments(id, relations.edges, [component])[0]
              ?.assignmentIds ?? [],
        ),
      ),
    ];
  }, [component, relations, graph]);
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const owner = graph?.owner;

  return (
    <>
      <TokenDependencyGraph
        graph={graph}
        status={status}
        swatchFor={(id) => {
          const token = byId.get(id);
          return token?.type === "colors" && typeof token.value === "string"
            ? token.value
            : undefined;
        }}
        onSelectToken={onSelectToken}
        onOpenToken={onOpenToken}
        onSelectOwner={onSelectOwner}
        onOpenOwner={() => setOwnerDialog(true)}
        onOpenComponent={setComponentId}
        onExpandColumn={(columnId) =>
          setExpanded((current) => ({
            focus: focusKey,
            ids: new Set([
              ...(current.focus === focusKey ? current.ids : []),
              columnId,
            ]),
          }))
        }
      />
      <DialogContainer onDismiss={() => setComponentId(undefined)}>
        {component && taxonomy && relations && graph && (
          <ComponentTokenUsageDialog
            component={component}
            taxonomy={taxonomy}
            tokenName={graph.tokenId ? nameOf(graph.tokenId) : undefined}
            assignmentIds={usage ?? []}
            directTokenName={(ref) => {
              const id = directTokenFor(
                relations.edges,
                ref,
                new Set(byId.keys()),
              );
              return id ? byId.get(id)?.name : undefined;
            }}
            onOpenComponent={() => {
              selectComponent(component.id);
              selectPage("components");
            }}
          />
        )}
      </DialogContainer>
      <DialogContainer onDismiss={() => setOwnerDialog(false)}>
        {ownerDialog && graph?.rule && (
          <RuleOverview
            ruleId={graph.rule.id}
            label={graph.rule.label}
            shaped={graph.generated.map((id) => ({ id, name: nameOf(id) }))}
          />
        )}
        {ownerDialog && graph && owner && (
          <OwnerOverview
            owner={owner}
            inputs={graph.upstream.map((id) => ({ id, name: nameOf(id) }))}
            created={graph.generated.map((id) => ({ id, name: nameOf(id) }))}
            components={graph.components.map((item) => ({
              id: item.id,
              label: item.label,
              places: item.viaOwners.includes(graph.focusId),
            }))}
          />
        )}
      </DialogContainer>
    </>
  );
}

/** Adds the rule's description, where it is applied and the Rules page link. */
function RuleOverview({
  ruleId,
  label,
  shaped,
}: {
  ruleId: string;
  label: string;
  shaped: { id: string; name: string }[];
}) {
  const rule = useAtomValue(authoringSnapshotAtom).rules?.find(
    (item) => item.id === ruleId,
  );
  const consumers = useAtomValue(ruleConsumersAtom);
  const showRuleType = useSetAtom(showRuleTypeAtom);
  return (
    <RuleOverviewDialog
      label={rule?.name ?? label}
      description={rule?.description}
      usedBy={consumers
        .filter((consumer) => consumer.ruleId === ruleId)
        .map((consumer) => consumer.label)}
      shaped={shaped}
      onOpenEditor={rule && (() => showRuleType(rule.type))}
    />
  );
}

/** Adds the authored description, a preview and the editor link to the overview. */
function OwnerOverview(
  props: Omit<
    ComponentProps<typeof OwnerOverviewDialog>,
    "description" | "preview" | "editorLabel" | "onOpenEditor"
  >,
) {
  const { owner } = props;
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const styles = useAtomValue(stylesDocumentAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const artifacts = useAtomValue(styleLibraryArtifactsAtom);
  const mode = useAtomValue(browserModeContextAtom);
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  const gamut = useAtomValue(colorSystemDocumentAtom).settings.colorOutput
    .authoringGamut;
  const selectStructure = useSetAtom(selectedStructureIdAtom);
  const openStructure = useSetAtom(structureDetailOpenAtom);
  const selectStyle = useSetAtom(selectedStyleIdAtom);
  const selectStyleType = useSetAtom(selectedStyleTypeAtom);
  const selectPage = useSetAtom(activePageAtom);

  if (owner.kind === "structure") {
    const structure = structures.find((item) => item.conceptId === owner.id);
    return (
      <OwnerOverviewDialog
        {...props}
        description={structure?.description}
        preview={structure && <StructureThumbnail structure={structure} />}
        editorLabel="Open in Structures"
        onOpenEditor={
          structure &&
          (() => {
            // Open the drill-in before switching pages, as other links do.
            selectStructure(structure.conceptId);
            openStructure(true);
            selectPage("structures");
          })
        }
      />
    );
  }
  const recipe = styles.recipes.find((item) => item.id === owner.id);
  const role = recipe
    ? undefined
    : styles.colorRoles.find((item) => item.id === owner.id);
  const typeId = recipe
    ? styleTypeForRecipe(recipe)?.id
    : role
      ? COLOR_ROLES_TYPE_ID
      : undefined;
  const preview = recipe && (
    <CardVisual
      visual={cardVisual([
        {
          id: recipe.id,
          label: styleName(recipe, taxonomy),
          ...stylePreview(
            recipe,
            defaultStyleRows(artifacts.rows, recipe, mode.key),
            String(surface.backgroundColor),
            gamut,
          ),
        },
      ])}
      style={surface}
      fallback={<CategoryIcon category="styles" />}
    />
  );
  return (
    <OwnerOverviewDialog
      {...props}
      description={recipe?.description}
      preview={preview}
      editorLabel="Open in Appearance"
      onOpenEditor={
        typeId
          ? () => {
              if (recipe) selectStyle(recipe.id);
              selectStyleType(typeId);
              selectPage("styles");
            }
          : undefined
      }
    />
  );
}
