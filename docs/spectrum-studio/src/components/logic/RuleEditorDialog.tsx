// Copyright 2026 Adobe. All rights reserved.
import { useNotify } from "../notifications/notificationContext";
import {
  Button,
  ButtonGroup,
  Content,
  Dialog,
  DialogTrigger,
  Heading,
  InlineAlert,
  PickerItem,
  TextArea,
  TextField,
} from "@react-spectrum/s2";
import { Picker } from "../fields/Picker";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import { RulePreview } from "./RulePreview";
import { draftRuleImpact } from "../../features/logic/consumers";
import { rulesAtom } from "../../features/logic/library";
import {
  createRule,
  isRule,
  isTshirtRule,
  type Rule,
} from "../../features/logic/model";
import { RuleApplicabilityField } from "./RuleApplicabilityField";
import {
  emptyGeneratorEdit,
  isRuleDraftDirty,
  prepareGeneratorEdit,
  type GeneratorEdit,
} from "../../features/logic/generatorEdit";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { structureGeneration } from "../../features/structures/model";
import { RULE_TYPES } from "../../features/logic/registry";
import { spacingDocumentAtom } from "../../features/spacing/state";
import { radiusDocumentAtom } from "../../features/radius/state";
import { iconsDocumentAtom } from "../../features/icons/documentState";
import {
  interpolationsAtom,
  scaleTypesAtom,
} from "../../features/logic/scaleTypeLibrary";
import { typographyDocumentAtom } from "../../features/typography/state";
import { RoundingRuleEditor } from "./RoundingRuleEditor";
import { RuleUsedBy } from "./RuleUsedBy";
import { sizeDocumentAtom } from "../../features/size/state";
import { primitiveReferencesAtom } from "../../features/tokens/primitiveReferenceState";
import { TshirtSizingRuleEditor } from "../../panels/logic/TshirtSizingRuleEditor";
import { authoringSnapshotAtom } from "../../features/edit-session/state";
import { ScaleNamingRuleEditor } from "../../panels/logic/ScaleNamingRuleEditor";
import { ConditionalRuleEditor } from "../../panels/logic/ConditionalRuleEditor";
import {
  conditionSources,
  conditionalIssues,
} from "../../features/logic/conditional";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";

const formStyles = style({ display: "flex", flexDirection: "column", gap: 20 });
const identityStyles = style({
  display: "grid",
  gridTemplateColumns: "[repeat(auto-fit, minmax(min(220px, 100%), 1fr))]",
  gap: 16,
  alignItems: "start",
});
const sectionTitleStyles = style({ font: "title", margin: 0 });
const pageStyles = style({ display: "flex", flexDirection: "column", gap: 24 });
const pageHeaderStyles = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 16,
});
const pageTitleStyles = style({ font: "heading", margin: 0 });
const pageColumnsStyles = style({
  display: "grid",
  gridTemplateColumns: "[repeat(auto-fit, minmax(min(420px, 100%), 1fr))]",
  gap: 32,
  alignItems: "start",
});
const pagePreviewStyles = style({ position: "sticky", top: 0 });

/** The editor as a full page with a live preview, opened from a Rules card. */
export function RuleEditorPage(
  props: Omit<RuleEditorDialogProps, "trigger"> & {
    /** Called after Save or Delete. */
    onClose: () => void;
    /** Called by Cancel; the page decides whether to confirm. */
    onCancel: () => void;
    onDirtyChange: (dirty: boolean) => void;
  },
) {
  return <RuleEditorForm {...props} close={props.onClose} layout="page" />;
}

export interface RuleEditorDialogProps {
  trigger: ReactElement;
  title: string;
  createDraft: () => Rule;
  onSave: (rule: Rule, edit?: GeneratorEdit) => void;
  onDelete?: () => void;
}

// Each card mounts this closed; the form's draft and impact work runs only once opened.
export function RuleEditorDialog({ trigger, ...props }: RuleEditorDialogProps) {
  return (
    <DialogTrigger>
      {trigger}
      <Dialog size="L">
        {({ close }) => <RuleEditorForm {...props} close={close} />}
      </Dialog>
    </DialogTrigger>
  );
}

function RuleEditorForm({
  title,
  createDraft,
  onSave,
  onDelete,
  close,
  layout = "dialog",
  onCancel,
  onDirtyChange,
}: Omit<RuleEditorDialogProps, "trigger"> & {
  close: () => void;
  layout?: "dialog" | "page";
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const notify = useNotify();
  const [initial] = useState<Rule>(createDraft);
  const [draft, setDraft] = useState<Rule>(initial);
  const [inlineEditing, setInlineEditing] = useState(false);
  const [generatorEdit, setGeneratorEdit] = useState(emptyGeneratorEdit);
  const rules = useAtomValue(rulesAtom);
  const typography = useAtomValue(typographyDocumentAtom);
  const spacing = useAtomValue(spacingDocumentAtom);
  const radius = useAtomValue(radiusDocumentAtom);
  const icons = useAtomValue(iconsDocumentAtom);
  const size = useAtomValue(sizeDocumentAtom);
  const references = useAtomValue(primitiveReferencesAtom);
  const snapshot = useAtomValue(authoringSnapshotAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const interpolations = useAtomValue(interpolationsAtom);
  const prepared = useMemo(() => {
    if (!isTshirtRule(draft)) return { snapshot, error: "" };
    try {
      return {
        snapshot: {
          ...snapshot,
          ...prepareGeneratorEdit(
            draft,
            generatorEdit,
            taxonomy,
            snapshot.structures!,
          ),
        },
        error: "",
      };
    } catch (failure) {
      return {
        snapshot,
        error: failure instanceof Error ? failure.message : String(failure),
      };
    }
  }, [draft, generatorEdit, taxonomy, snapshot]);
  const impact = useMemo(() => {
    try {
      return {
        items: draftRuleImpact(draft, rules, {
          typography,
          spacing,
          size,
          radius,
          icons,
          scaleTypes,
          interpolations,
          structures: snapshot.structures,
          snapshot,
          draftSnapshot: prepared.snapshot,
          color: snapshot.colorSystem,
        }),
        error: "",
      };
    } catch (failure) {
      return {
        items: [],
        error: failure instanceof Error ? failure.message : String(failure),
      };
    }
  }, [
    draft,
    rules,
    typography,
    spacing,
    size,
    radius,
    icons,
    scaleTypes,
    interpolations,
    snapshot,
    prepared,
  ]);
  const isNameValid = draft.name.trim().length > 0;
  const canChangeType = !rules.some((rule) => rule.id === draft.id);
  const sources = useMemo(
    () => conditionSources(taxonomy, snapshot.modeSets),
    [taxonomy, snapshot.modeSets],
  );
  const conditionErrors =
    draft.type === "conditional" ? conditionalIssues(draft, sources) : [];
  const removedUses = isTshirtRule(draft)
    ? [
        ...new Set(
          (snapshot.structures?.structures ?? [])
            .filter((structure) =>
              structureGeneration(structure).applications.some(
                (application) => application.ruleId === draft.id,
              ),
            )
            .flatMap((structure) => structureGeneration(structure).sizeTermIds)
            .filter(
              (id) => !draft.mappings.some((mapping) => mapping.termId === id),
            ),
        ),
      ].map((termId) => ({
        termId,
        label: (snapshot.structures?.structures ?? [])
          .filter(
            (structure) =>
              structureGeneration(structure).sizeTermIds.includes(termId) &&
              structureGeneration(structure).applications.some(
                (application) => application.ruleId === draft.id,
              ),
          )
          .map((structure) => structure.name)
          .join(", "),
      }))
    : [];
  const renamedTerms = generatorEdit.terms.filter((term) =>
    taxonomy.terms.some(
      (before) => before.id === term.id && before.value !== term.value,
    ),
  );
  const dirty = isRuleDraftDirty(initial, draft, generatorEdit);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const fields = (
    <div className={formStyles} data-component="RuleEditorDialog">
      <div className={identityStyles}>
        <TextField
          label="Name"
          isRequired
          value={draft.name}
          validationBehavior="aria"
          isInvalid={!isNameValid}
          errorMessage="Enter a name."
          onChange={(name) => setDraft((current) => ({ ...current, name }))}
        />
        <Picker
          label="Type"
          labelPosition="top"
          selectedKey={draft.type}
          isDisabled={!canChangeType || inlineEditing}
          disabledKeys={RULE_TYPES.filter((type) => !type.isAvailable).map(
            (type) => type.id,
          )}
          onSelectionChange={(key) => {
            if (
              key === "conditional" ||
              key === "rounding" ||
              key === "tshirt-sizing" ||
              key === "generator" ||
              key === "scale-naming"
            ) {
              setGeneratorEdit(emptyGeneratorEdit());
              setDraft((current) => ({
                ...createRule(key),
                id: current.id,
                name: current.name,
                description: current.description,
              }));
            }
          }}
        >
          {RULE_TYPES.map((type) => (
            <PickerItem key={type.id} id={type.id} textValue={type.label}>
              {type.isAvailable ? type.label : `${type.label} (coming soon)`}
            </PickerItem>
          ))}
        </Picker>
      </div>
      <TextArea
        label="Description"
        value={draft.description}
        onChange={(description) =>
          setDraft((current) => ({ ...current, description }))
        }
      />
      {!isTshirtRule(draft) && (
        <RuleApplicabilityField
          rule={draft}
          isReadOnly={inlineEditing}
          onChange={(applicability) =>
            setDraft((rule) => ({ ...rule, applicability }))
          }
        />
      )}
      {draft.type === "conditional" ? (
        <ConditionalRuleEditor
          rule={draft}
          sources={sources}
          modeSets={snapshot.modeSets}
          color={snapshot.colorSystem}
          rules={rules}
          onChange={setDraft}
          onEditingChange={setInlineEditing}
        />
      ) : draft.type === "rounding" ? (
        <RoundingRuleEditor
          rule={draft}
          references={references}
          onChange={setDraft}
          onEditingChange={setInlineEditing}
        />
      ) : draft.type === "scale-naming" ? (
        <ScaleNamingRuleEditor rule={draft} onChange={setDraft} />
      ) : (
        <TshirtSizingRuleEditor
          rule={draft}
          references={references}
          onChange={setDraft}
          taxonomy={taxonomy}
          edit={generatorEdit}
          onEditChange={setGeneratorEdit}
          removedUses={removedUses}
        />
      )}
      {renamedTerms.map((term) => (
        <InlineAlert key={term.id} variant="notice">
          <Heading>Shared Size term will be renamed</Heading>
          <Content>
            {termLabel(
              taxonomy.terms.find((item) => item.id === term.id)!.value,
            )}{" "}
            → {termLabel(term.value)}. Used by{" "}
            {rules
              .filter(isTshirtRule)
              .filter((rule) =>
                rule.mappings.some((mapping) => mapping.termId === term.id),
              )
              .map((rule) => rule.name)
              .concat(
                (snapshot.structures?.structures ?? [])
                  .filter((structure) =>
                    structureGeneration(structure).sizeTermIds.includes(
                      term.id,
                    ),
                  )
                  .map((structure) => structure.name),
              )
              .join(", ") || "this rule"}
            . The Registry term and all of its uses share this name.
          </Content>
        </InlineAlert>
      ))}
      {prepared.error && (
        <InlineAlert variant="negative">
          <Heading>Check Generator options</Heading>
          <Content>{prepared.error}</Content>
        </InlineAlert>
      )}
      <h3 className={sectionTitleStyles}>Used by</h3>
      <RuleUsedBy impacts={impact.items} />
      {impact.error && (
        <InlineAlert variant="negative">
          <Heading>Check affected output</Heading>
          <Content>{impact.error}</Content>
        </InlineAlert>
      )}
    </div>
  );
  const actions = (
    <ButtonGroup>
      {onDelete && (
        <Button
          variant="negative"
          fillStyle="outline"
          onPress={() => {
            onDelete();
            close();
          }}
        >
          Delete rule
        </Button>
      )}
      <Button variant="secondary" onPress={onCancel ?? close}>
        Cancel
      </Button>
      <Button
        variant="accent"
        isDisabled={
          !isNameValid ||
          !isRule(draft) ||
          !!impact.error ||
          impact.items.some((item) => item.errors?.length) ||
          !!prepared.error ||
          inlineEditing ||
          conditionErrors.length > 0
        }
        onPress={() => {
          try {
            onSave(
              { ...draft, name: draft.name.trim() },
              isTshirtRule(draft) ? generatorEdit : undefined,
            );
            close();
          } catch (failure) {
            notify.error(
              failure instanceof Error ? failure.message : String(failure),
            );
          }
        }}
      >
        Save
      </Button>
    </ButtonGroup>
  );

  if (layout === "page")
    return (
      <section
        className={pageStyles}
        aria-label="Rule details"
        data-component="RuleEditorPage"
      >
        <div className={pageHeaderStyles}>
          <h2 className={pageTitleStyles}>{title}</h2>
          {actions}
        </div>
        <div className={pageColumnsStyles}>
          {fields}
          <div className={pagePreviewStyles}>
            <RulePreview rule={draft} />
          </div>
        </div>
      </section>
    );
  return (
    <>
      <Heading slot="title">{title}</Heading>
      <Content>{fields}</Content>
      {actions}
    </>
  );
}
