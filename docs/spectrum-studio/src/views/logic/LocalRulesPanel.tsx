// Copyright 2026 Adobe. All rights reserved.
import { Heading, Text } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue, useStore } from "jotai";
import { useNotify } from "../../components/notifications/notificationContext";
import { authoringSourceSnapshotAtom } from "../../features/edit-session/state";
import {
  localRuleOwners,
  styleRuleTargets,
} from "../../features/logic/rulePresentation";
import { resolvedStructuresAtom } from "../../features/structures/state";
import { updateStructureEditorAtom } from "../../features/structures/variantState";
import { styleColorSources, styleName } from "../../features/styles/generation";
import {
  editStyleAppearanceAtom,
  stylesDocumentAtom,
} from "../../features/styles/state";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { editModeAtom } from "../../state/view/editMode";
import { StructureRules } from "../../panels/structures/StructureRules";
import { StyleColorExceptions } from "../../panels/styles/StyleColorExceptions";

const columnStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
});
const ownerStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
  maxWidth: 480,
});
const headingStyles = style({ font: "title-sm", margin: 0 });

/**
 * Rules owned by one Structure or Style, grouped by owner. Edits write to the
 * owner, exactly as its own editor's Rules section does.
 */
export function LocalRulesPanel() {
  const structures = useAtomValue(resolvedStructuresAtom);
  const recipes = useAtomValue(stylesDocumentAtom).recipes;
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const source = useAtomValue(authoringSourceSnapshotAtom);
  const isReadOnly = !useAtomValue(editModeAtom);
  const store = useStore();
  const notify = useNotify();
  const report = (error: unknown) => notify.error(error);
  const owners = localRuleOwners(structures, recipes, (recipe) =>
    styleName(recipe, taxonomy),
  );
  const families = styleColorSources(
    source.colorSystem.scales,
    { colorRoles: source.styles?.colorRoles ?? [] },
    taxonomy,
    source.opacity?.transparentScales,
  );
  if (!owners.structures.length && !owners.styles.length)
    return (
      <Text>
        No local rules yet. Add them in a Structure or Style&apos;s Rules
        section.
      </Text>
    );
  return (
    <div className={columnStyles}>
      {owners.structures.map((structure) => (
        <section
          key={structure.conceptId}
          className={ownerStyles}
          aria-label={`${structure.name} Structure rules`}
        >
          <Heading level={3} styles={headingStyles}>
            {structure.name} (Structure)
          </Heading>
          <StructureRules
            structure={structure}
            isReadOnly={isReadOnly}
            report={report}
            onChange={(editor) =>
              store.set(updateStructureEditorAtom, {
                structureId: structure.conceptId,
                editor,
              })
            }
          />
        </section>
      ))}
      {owners.styles.map(({ recipe, name }) => (
        <section
          key={recipe.id}
          className={ownerStyles}
          aria-label={`${name} Style rules`}
        >
          <Heading level={3} styles={headingStyles}>
            {name} (Style)
          </Heading>
          {styleRuleTargets(recipe).map((target) => (
            <StyleColorExceptions
              key={target.key}
              color={target.color}
              optionLabel={target.label}
              families={families}
              modeSets={source.modeSets}
              taxonomy={taxonomy}
              isReadOnly={isReadOnly}
              onChange={(color) => {
                try {
                  store.set(editStyleAppearanceAtom, {
                    recipeId: recipe.id,
                    preview: target.preview,
                    difference: { color },
                  });
                } catch (error) {
                  report(error);
                }
              }}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
