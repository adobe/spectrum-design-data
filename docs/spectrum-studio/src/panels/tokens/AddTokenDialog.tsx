// Copyright 2026 Adobe. All rights reserved.
import {
  Button,
  ButtonGroup,
  Checkbox,
  CheckboxGroup,
  Content,
  Dialog,
  Heading,
  InlineAlert,
  PickerItem,
  ProgressBar,
  SelectBox,
  SelectBoxGroup,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState, type ReactNode } from "react";
import { Picker } from "../../components/fields/Picker";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { useNotify } from "../../components/notifications/notificationContext";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import {
  TOKEN_VALUE_KIND_LABELS,
  type TaxonomyCategory,
  type TaxonomyTerm,
} from "../../features/taxonomy/model";
import { browserTokensAtom } from "../../features/tokens/browserState";
import {
  newTokenPreview,
  newTokenSteps,
  newTokenTermType,
  newTokenType,
  newTokenValueKind,
  type NewTokenAnswers,
  type NewTokenTier,
} from "../../features/tokens/creationFlow";
import { createNewTokenAtom } from "../../features/tokens/dialogState";
import { manualTypeModeSetIds } from "../../features/tokens/manualModeSets";
import { manualModeSourceAtom } from "../../features/tokens/manualModeSetsState";
import { tokenPanelRegistry } from "../../features/tokens/view/tokenPanelRegistry";

/** Term lists longer than this use a picker instead of select boxes. */
const BOX_LIMIT = 6;

/** Plain-language names for the ways a number can order tokens. */
const ORDINAL_LABELS: Record<string, { label: string; description: string }> = {
  number: {
    label: "Fixed list (Number)",
    description: "Whole numbers that only count up.",
  },
  scaleIndex: {
    label: "Flexible scale (Scale index)",
    description: "Steps you can add below, between or above.",
  },
};

const TIERS: { id: NewTokenTier; label: string; description: string }[] = [
  {
    id: "primitive",
    label: "Primitive",
    description: "A palette color or a step on a scale.",
  },
  {
    id: "semantic",
    label: "Semantic",
    description: "A token for a shared purpose or reusable structure.",
  },
  {
    id: "component",
    label: "Component",
    description: "A token for a specific component.",
  },
];

export interface AddTokenDialogProps {
  onCreated: (id: string) => void;
  /** Prefilled answers; the walk-through then opens at the review step. */
  initialAnswers?: NewTokenAnswers;
}

/** Step-by-step walk-through for a new draft token. Render inside a DialogContainer. */
export function AddTokenDialog({
  onCreated,
  initialAnswers,
}: AddTokenDialogProps) {
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const existing = useAtomValue(browserTokensAtom);
  const modeSource = useAtomValue(manualModeSourceAtom);
  const create = useSetAtom(createNewTokenAtom);
  const notify = useNotify();
  const [answers, setAnswers] = useState<NewTokenAnswers>(
    initialAnswers ?? { terms: {} },
  );
  const [index, setIndex] = useState(() =>
    initialAnswers ? newTokenSteps(taxonomy, initialAnswers).length - 1 : 0,
  );
  const steps = useMemo(
    () => newTokenSteps(taxonomy, answers),
    [taxonomy, answers],
  );
  // Freezes the review once created so the closing dialog doesn't flag its own token as a duplicate.
  const [createdId, setCreatedId] = useState<string>();
  const preview = useMemo(
    () =>
      newTokenPreview(
        taxonomy,
        answers,
        existing.filter((token) => token.id !== createdId),
      ),
    [taxonomy, answers, existing, createdId],
  );
  const step = steps[Math.min(index, steps.length - 1)];
  const isLast = step.kind === "review";
  const type = newTokenType(taxonomy, answers);
  const valueKind = newTokenValueKind(taxonomy, answers);
  // Until the user changes them, the mode sets are the token type's usual ones.
  const modeSetIds = useMemo(
    () =>
      answers.modeSetIds ??
      (type
        ? [
            ...manualTypeModeSetIds(
              modeSource,
              type,
              valueKind === "fontFamily" ? "font-family" : undefined,
            ),
          ]
        : []),
    [answers.modeSetIds, modeSource, type, valueKind],
  );
  const canContinue =
    (step.kind === "tier" && !!answers.tier) ||
    (step.kind === "property" && !!type) ||
    (step.kind === "ordinal" && !!answers.ordinal) ||
    step.kind === "category" ||
    step.kind === "modes";
  const canCreate = !preview.duplicate && !preview.issues.length;

  return (
    <Dialog size="M">
      {({ close }) => (
        <>
          <Heading slot="title">Add token</Heading>
          <Content>
            <div
              className={style({
                display: "flex",
                flexDirection: "column",
                gap: 16,
              })}
            >
              <ProgressBar
                label={`Step ${index + 1} of ${steps.length}`}
                value={index + 1}
                maxValue={steps.length}
                styles={style({ width: "full" })}
              />
              {step.kind === "tier" && (
                <SelectBoxGroup
                  aria-label="What kind of token is this?"
                  orientation="horizontal"
                  selectedKeys={answers.tier ? [answers.tier] : []}
                  onSelectionChange={(keys) => {
                    const tier = [...keys][0] as NewTokenTier | undefined;
                    if (tier) setAnswers({ tier, terms: {} });
                  }}
                >
                  {TIERS.map((tier) => (
                    <SelectBox
                      key={tier.id}
                      id={tier.id}
                      textValue={tier.label}
                    >
                      <Text slot="label">{tier.label}</Text>
                      <Text slot="description">{tier.description}</Text>
                    </SelectBox>
                  ))}
                </SelectBoxGroup>
              )}
              {step.kind === "property" && (
                <TermQuestion
                  label="Choose a property"
                  description="The property decides the token type and the kind of value it takes."
                  terms={step.terms}
                  value={answers.property}
                  icon={(term) => {
                    const termType = newTokenTermType(term);
                    return termType && tokenPanelRegistry[termType].icon;
                  }}
                  onChange={(property) =>
                    setAnswers({ tier: answers.tier, property, terms: {} })
                  }
                />
              )}
              {step.kind === "ordinal" && (
                <OrdinalQuestion
                  categories={step.categories}
                  value={answers.ordinal}
                  onChange={(ordinal) => setAnswers({ ...answers, ordinal })}
                />
              )}
              {step.kind === "category" && (
                <TermQuestion
                  label={`Choose a ${step.category.name.toLowerCase()}`}
                  description={step.category.description || undefined}
                  terms={step.terms}
                  value={answers.terms[step.category.id]}
                  onChange={(termId) =>
                    setAnswers({
                      ...answers,
                      terms: { ...answers.terms, [step.category.id]: termId },
                    })
                  }
                />
              )}
              {step.kind === "modes" && (
                <CheckboxGroup
                  label="Which mode sets can change its value?"
                  description="Leave all unchecked for a single value."
                  value={modeSetIds}
                  onChange={(ids) =>
                    setAnswers({ ...answers, modeSetIds: ids })
                  }
                >
                  {modeSource.modeSets.map((modeSet) => (
                    <Checkbox key={modeSet.id} value={modeSet.id}>
                      {modeSet.name}
                    </Checkbox>
                  ))}
                </CheckboxGroup>
              )}
              {step.kind !== "tier" && step.kind !== "property" && (
                <NamePreview name={preview.name} />
              )}
              {isLast && valueKind && (
                <Text>Value: {TOKEN_VALUE_KIND_LABELS[valueKind]}</Text>
              )}
              {isLast && preview.duplicate && (
                <InlineAlert variant="negative">
                  <Heading>This token already exists</Heading>
                  <Content>Change an answer to make the name unique.</Content>
                </InlineAlert>
              )}
              {isLast && !preview.duplicate && preview.issues.length > 0 && (
                <InlineAlert variant="notice">
                  <Heading>Not ready yet</Heading>
                  <Content>{preview.issues.join(" ")}</Content>
                </InlineAlert>
              )}
              {isLast && canCreate && <Text>You'll set its value next.</Text>}
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Cancel
            </Button>
            {index > 0 && (
              <Button variant="secondary" onPress={() => setIndex(index - 1)}>
                Back
              </Button>
            )}
            {step.kind === "ordinal" && (
              <Button
                variant="secondary"
                onPress={() => {
                  setAnswers({ ...answers, ordinal: undefined });
                  setIndex(index + 1);
                }}
              >
                Skip
              </Button>
            )}
            {step.kind === "category" && (
              <Button
                variant="secondary"
                onPress={() => {
                  const terms = { ...answers.terms };
                  delete terms[step.category.id];
                  setAnswers({ ...answers, terms });
                  setIndex(index + 1);
                }}
              >
                Skip
              </Button>
            )}
            {isLast ? (
              <Button
                variant="accent"
                isDisabled={!canCreate}
                onPress={() => {
                  const id = notify.added("token", () =>
                    create({ answers: { ...answers, modeSetIds } }),
                  );
                  if (!id) return;
                  setCreatedId(id);
                  close();
                  onCreated(id);
                }}
              >
                Create
              </Button>
            ) : (
              <Button
                variant="accent"
                isDisabled={!canContinue}
                onPress={() => setIndex(index + 1)}
              >
                Next
              </Button>
            )}
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}

function TermQuestion({
  label,
  description,
  terms,
  value,
  icon,
  onChange,
}: {
  label: string;
  description?: string;
  terms: TaxonomyTerm[];
  value: string | undefined;
  icon?: (term: TaxonomyTerm) => ReactNode;
  onChange: (termId: string) => void;
}) {
  if (terms.length > BOX_LIMIT)
    return (
      <Picker
        label={label}
        labelPosition="top"
        description={description}
        placeholder="Choose one"
        selectedKey={value ?? null}
        onSelectionChange={(key) => key != null && onChange(String(key))}
        styles={style({ width: "full" })}
      >
        {terms.map((term) => (
          <PickerItem
            key={term.id}
            id={term.id}
            textValue={termLabel(term.value)}
          >
            {icon?.(term)}
            <Text slot="label">{termLabel(term.value)}</Text>
          </PickerItem>
        ))}
      </Picker>
    );
  return (
    <div
      className={style({ display: "flex", flexDirection: "column", gap: 8 })}
    >
      <Text>{label}</Text>
      <SelectBoxGroup
        aria-label={label}
        orientation="horizontal"
        selectedKeys={value ? [value] : []}
        onSelectionChange={(keys) => {
          const termId = [...keys][0];
          if (termId != null) onChange(String(termId));
        }}
      >
        {terms.map((term) => (
          <SelectBox
            key={term.id}
            id={term.id}
            textValue={termLabel(term.value)}
          >
            {icon?.(term)}
            <Text slot="label">{termLabel(term.value)}</Text>
          </SelectBox>
        ))}
      </SelectBoxGroup>
    </div>
  );
}

function OrdinalQuestion({
  categories,
  value,
  onChange,
}: {
  categories: TaxonomyCategory[];
  value: string | undefined;
  onChange: (categoryId: string) => void;
}) {
  const label = "How should these tokens be ordered?";
  return (
    <div
      className={style({ display: "flex", flexDirection: "column", gap: 8 })}
    >
      <Text>{label}</Text>
      <SelectBoxGroup
        aria-label={label}
        orientation="horizontal"
        selectedKeys={value ? [value] : []}
        onSelectionChange={(keys) => {
          const id = [...keys][0];
          if (id != null) onChange(String(id));
        }}
      >
        {categories.map((category) => {
          const text = ORDINAL_LABELS[category.key] ?? {
            label: category.name,
            description: category.description,
          };
          return (
            <SelectBox
              key={category.id}
              id={category.id}
              textValue={text.label}
            >
              <Text slot="label">{text.label}</Text>
              <Text slot="description">{text.description}</Text>
            </SelectBox>
          );
        })}
      </SelectBoxGroup>
    </div>
  );
}

function NamePreview({ name }: { name: string }) {
  return (
    <div
      role="status"
      className={style({ display: "flex", alignItems: "center", gap: 8 })}
    >
      <Text>Name:</Text>
      {name ? (
        <TokenNameTag name={name} />
      ) : (
        <Text>Answer a question to see it.</Text>
      )}
    </div>
  );
}
