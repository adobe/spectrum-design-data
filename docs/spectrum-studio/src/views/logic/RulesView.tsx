// Copyright 2026 Adobe. All rights reserved.
import {
  AlertDialog,
  Button,
  DialogContainer,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useNotify } from "../../components/notifications/notificationContext";
import { EditOnly, useIsReadOnly } from "../../components/editable";
import {
  AuthoringBreadcrumbs,
  AuthoringCardView,
  type AuthoringCard,
} from "../../components/AuthoringCards";
import { CardVisual } from "../../components/CardVisual";
import { CategoryIcon } from "../../components/CategoryIcon";
import { RuleCard } from "../../components/logic/RuleCard";
import {
  RuleEditorDialog,
  RuleEditorPage,
} from "../../components/logic/RuleEditorDialog";
import { conditionSources } from "../../features/logic/conditional";
import {
  createRule,
  isTshirtRule,
  type Rule,
  type RuleType,
} from "../../features/logic/model";
import {
  conditionalCardVisual,
  generatorCardVisual,
  ruleCardGroups,
} from "../../features/logic/ruleCardVisuals";
import { scaleTypesAtom } from "../../features/logic/scaleTypeLibrary";
import { authoringSnapshotAtom } from "../../features/edit-session/state";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { primitiveReferencesAtom } from "../../features/tokens/primitiveReferenceState";
import {
  groupRulesByType,
  LOCAL_RULES_TAB,
  ruleSectionsForPage,
  type RulePage,
} from "../../features/logic/rulePresentation";
import { LocalRulesPanel } from "./LocalRulesPanel";
import {
  formattingTabAtom,
  rulesTabAtom,
  showRuleTypeAtom,
} from "../../state/view/logicView";
import {
  ruleDetailAtom,
  type RuleDetail,
} from "../../state/view/authoringPages";
import {
  addRuleAtom,
  removeRuleAtom,
  replaceRuleAtom,
  restoreRuleAtom,
  ruleConsumersAtom,
  rulesAtom,
  saveGeneratorDraftAtom,
} from "../../features/logic/state";

const sectionStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 12,
});
const groupTitleStyles = style({ font: "title", margin: 0 });
const tabPanelStyles = style({ marginTop: 16 });
const gridStyles = style({
  display: "grid",
  gridTemplateColumns: "[repeat(auto-fill, minmax(280px, 1fr))]",
  gap: 16,
});
const emptyStyles = style({ font: "body", color: "neutral-subdued" });
const detailStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
});

const PAGE_LABELS = {
  rules: { library: "Rule library", tabs: "Rule types" },
  formatting: { library: "Formatting rules", tabs: "Formatting types" },
} as const;

/** Tabbed rule library for one rule page: Rules (design) or Formatting (output). */
export function RulesView({ page = "rules" }: { page?: RulePage }) {
  const rulesTab = useAtomValue(rulesTabAtom);
  const setRulesTab = useSetAtom(rulesTabAtom);
  const formattingTab = useAtomValue(formattingTabAtom);
  const tab = page === "rules" ? rulesTab : formattingTab;
  const sections = ruleSectionsForPage(page);
  const showRuleType = useSetAtom(showRuleTypeAtom);
  const notify = useNotify();
  const rules = useAtomValue(rulesAtom);
  const addRule = useSetAtom(addRuleAtom);
  const saveGenerator = useSetAtom(saveGeneratorDraftAtom);
  const [detail, setDetail] = useAtom(ruleDetailAtom);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);

  if (page === "rules" && detail)
    return (
      <RuleDetailPage
        detail={detail}
        onLeave={(focusId) => {
          setReturnFocus(focusId);
          setDetail(null);
        }}
      />
    );

  return (
    <section aria-label={PAGE_LABELS[page].library}>
      <Tabs
        density="compact"
        aria-label={PAGE_LABELS[page].tabs}
        selectedKey={tab}
        onSelectionChange={(key) => {
          if (page === "rules" && key === LOCAL_RULES_TAB.type)
            return setRulesTab(LOCAL_RULES_TAB.type);
          const section = sections.find((section) => section.type === key);
          if (section) showRuleType(section.type);
        }}
      >
        <TabList>
          {sections.map((section) => (
            <Tab key={section.type} id={section.type}>
              {section.tabLabel}
            </Tab>
          ))}
          {page === "rules" ? (
            <Tab id={LOCAL_RULES_TAB.type}>{LOCAL_RULES_TAB.tabLabel}</Tab>
          ) : null}
        </TabList>
        {page === "rules" ? (
          <TabPanel id={LOCAL_RULES_TAB.type} styles={tabPanelStyles}>
            <section
              className={sectionStyles}
              aria-label={LOCAL_RULES_TAB.label}
            >
              <LocalRulesPanel />
            </section>
          </TabPanel>
        ) : null}
        {groupRulesByType(rules, sections).map((section) => (
          <TabPanel
            key={section.type}
            id={section.type}
            styles={tabPanelStyles}
          >
            <section className={sectionStyles} aria-label={section.label}>
              <EditOnly>
                {page === "rules" ? (
                  <Button
                    variant="accent"
                    onPress={() =>
                      setDetail({ kind: "new", type: section.type })
                    }
                  >
                    <Add />
                    <Text>Add rule</Text>
                  </Button>
                ) : (
                  <RuleEditorDialog
                    trigger={
                      <Button variant="accent">
                        <Add />
                        <Text>Add rule</Text>
                      </Button>
                    }
                    title="New rule"
                    createDraft={() => createRule(section.type)}
                    onSave={(rule, edit) =>
                      notify.added("rule", () => {
                        if (edit) saveGenerator({ rule, edit });
                        else addRule(rule);
                        showRuleType(rule.type);
                        return true;
                      })
                    }
                  />
                )}
              </EditOnly>
              {section.rules.length === 0 ? (
                <p className={emptyStyles}>No rules yet.</p>
              ) : page === "rules" ? (
                <RuleCardGroups
                  rules={section.rules}
                  onOpen={(id) => setDetail({ kind: "edit", id })}
                  focusId={returnFocus}
                  onFocused={() => setReturnFocus(null)}
                />
              ) : (
                <div className={gridStyles}>
                  {section.rules.map((rule) => (
                    <RuleCard
                      key={rule.id}
                      rule={rule}
                      index={rules.indexOf(rule)}
                    />
                  ))}
                </div>
              )}
            </section>
          </TabPanel>
        ))}
      </Tabs>
    </section>
  );
}

/** Rule cards grouped by what they affect, each drawing what its rule does. */
function RuleCardGroups({
  rules,
  onOpen,
  focusId,
  onFocused,
}: {
  rules: readonly Rule[];
  onOpen: (id: string) => void;
  focusId: string | null;
  onFocused: () => void;
}) {
  const library = useAtomValue(rulesAtom);
  const references = useAtomValue(primitiveReferencesAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const snapshot = useAtomValue(authoringSnapshotAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const consumers = useAtomValue(ruleConsumersAtom);
  const readOnly = useIsReadOnly();
  const store = useStore();
  const notify = useNotify();
  const sources = useMemo(
    () => conditionSources(taxonomy, snapshot.modeSets),
    [taxonomy, snapshot.modeSets],
  );
  const groups = useMemo(
    () =>
      ruleCardGroups(rules).map((group) => ({
        ...group,
        cards: group.rules.map((rule): AuthoringCard => {
          const visual = isTshirtRule(rule)
            ? generatorCardVisual(rule, references, {
                rules: library,
                scaleTypes,
              })
            : rule.type === "conditional"
              ? conditionalCardVisual(rule, {
                  color: snapshot.colorSystem,
                  modeSets: snapshot.modeSets,
                  sources,
                  rules: library,
                })
              : ({ status: "empty" } as const);
          const uses = consumers.filter(
            (consumer) => consumer.ruleId === rule.id,
          ).length;
          return {
            id: rule.id,
            title: rule.name,
            description: [
              rule.locked && "Built-in",
              uses ? `Used by ${uses}` : "Not used yet",
            ]
              .filter(Boolean)
              .join(" · "),
            preview: (
              <CardVisual
                visual={visual}
                fallback={<CategoryIcon category="rules" />}
              />
            ),
            actions:
              readOnly || rule.locked
                ? undefined
                : [
                    {
                      id: "delete",
                      label: "Delete",
                      onAction: () =>
                        notify.remove({
                          kind: "rule",
                          noun: rule.name,
                          run: (store) => store.set(removeRuleAtom, rule.id),
                          undo: (removed) => {
                            if (removed) store.set(restoreRuleAtom, removed);
                          },
                        }),
                    },
                  ],
          };
        }),
      })),
    [
      rules,
      references,
      library,
      scaleTypes,
      snapshot.colorSystem,
      snapshot.modeSets,
      sources,
      consumers,
      readOnly,
      notify,
      store,
    ],
  );
  return (
    <>
      {groups.map((group) => (
        <section
          key={group.id}
          className={sectionStyles}
          aria-label={group.label}
        >
          <h3 className={groupTitleStyles}>{group.label}</h3>
          <AuthoringCardView
            label={group.label}
            cards={group.cards}
            focusId={focusId}
            onFocused={onFocused}
            onOpen={(id) => {
              const rule = rules.find((rule) => rule.id === id);
              if (rule && !rule.locked && !readOnly) onOpen(id);
            }}
          />
        </section>
      ))}
    </>
  );
}

/** A rule's full-page editor, with breadcrumbs back to the Rules page. */
function RuleDetailPage({
  detail,
  onLeave,
}: {
  detail: RuleDetail;
  /** Returns to the Rules page, focusing the given card. */
  onLeave: (focusId: string | null) => void;
}) {
  const rules = useAtomValue(rulesAtom);
  const addRule = useSetAtom(addRuleAtom);
  const replaceRule = useSetAtom(replaceRuleAtom);
  const saveGenerator = useSetAtom(saveGeneratorDraftAtom);
  const showRuleType = useSetAtom(showRuleTypeAtom);
  const store = useStore();
  const notify = useNotify();
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const rule =
    detail.kind === "edit"
      ? rules.find((item) => item.id === detail.id)
      : undefined;
  const focusId = detail.kind === "edit" ? detail.id : null;
  const missing = detail.kind === "edit" && !rule;
  useEffect(() => {
    // The rule was removed elsewhere, for example by undoing its addition.
    if (missing) onLeave(null);
  }, [missing, onLeave]);
  if (missing) return null;
  const requestLeave = () => {
    if (dirty) setConfirmLeave(true);
    else onLeave(focusId);
  };

  return (
    <section className={detailStyles} aria-label="Rule details">
      <AuthoringBreadcrumbs
        root="Rules"
        current={rule?.name || "New rule"}
        onBack={requestLeave}
      />
      <RuleEditorPage
        key={detail.kind === "edit" ? detail.id : `new:${detail.type}`}
        title={rule ? "Edit rule" : "New rule"}
        createDraft={() =>
          rule
            ? structuredClone(rule)
            : createRule((detail as { type: RuleType }).type)
        }
        onDirtyChange={setDirty}
        onCancel={requestLeave}
        onClose={() => onLeave(focusId)}
        onSave={(saved, edit) => {
          if (rule) {
            if (edit) saveGenerator({ rule: saved, edit });
            else replaceRule(saved);
            return;
          }
          notify.added("rule", () => {
            if (edit) saveGenerator({ rule: saved, edit });
            else addRule(saved);
            showRuleType(saved.type);
            return true;
          });
        }}
        onDelete={
          rule &&
          (() =>
            notify.remove({
              kind: "rule",
              noun: rule.name,
              run: (store) => store.set(removeRuleAtom, rule.id),
              undo: (removed) => {
                if (removed) store.set(restoreRuleAtom, removed);
              },
            }))
        }
      />
      <DialogContainer onDismiss={() => setConfirmLeave(false)}>
        {confirmLeave && (
          <AlertDialog
            variant="destructive"
            title="Discard changes"
            primaryActionLabel="Discard"
            cancelLabel="Keep editing"
            onPrimaryAction={() => {
              setConfirmLeave(false);
              onLeave(focusId);
            }}
          >
            Your unsaved changes to this rule will be lost.
          </AlertDialog>
        )}
      </DialogContainer>
    </section>
  );
}
