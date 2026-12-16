// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import { useNotify } from "../../components/notifications/notificationContext";
import {
  ActionButton,
  AlertDialog,
  Button,
  ButtonGroup,
  Content,
  Dialog,
  DialogContainer,
  Header,
  Heading,
  Link as TextLink,
  PickerItem,
  Skeleton,
  Tag,
  TagGroup,
  Text,
  TextArea,
} from "@react-spectrum/s2";
import Link from "@react-spectrum/s2/icons/Link";
import Briefcase from "@react-spectrum/s2/icons/Briefcase";
import Add from "@react-spectrum/s2/icons/Add";
import ArrowRight from "@react-spectrum/s2/icons/ChevronRight";
import { ValuePreview } from "../../components/value-preview/ValuePreview";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { Picker } from "../../components/fields/Picker";
import { TokenComboBox } from "../../components/fields/TokenComboBox";
import { ModeSetPicker } from "../../components/ModeSetControl";
import { sourceValuePreview } from "../../features/tokens/valuePreview";
import {
  canonicalTokenModeKey,
  tokenValueText,
  type BrowserToken,
  type BrowserTokenEdits,
} from "../../features/tokens/browserModel";
import {
  compatibleTokenTypes,
  modePairs,
} from "../../features/tokens/tokenAssignments";
import type { CanonicalAliasRow } from "../../features/tokens/aliasTargets";
import type { ModeSet } from "../../features/modes/model";
import {
  TAXONOMY_TOKEN_TYPE_LABELS,
  type TaxonomyDocument,
} from "../../features/taxonomy/model";
import {
  applicableModeSetIds,
  createDialogDraft,
  dialogClassification,
  dialogRowsForMode,
  resolveDialogTokens,
  type TokenDialogDraft,
} from "../../features/tokens/dialogModel";
import {
  aliasSourceToken,
  tokenClassificationScope,
} from "../../features/tokens/classificationScope";
import type { ColorOutputSettings } from "../../features/color-system/outputSettings";
import { TokenValueField } from "./TokenValueField";
import { ClassificationTerms } from "./ClassificationTerms";
import { inspectorStyles as styles } from "./tokenInspectorStyles";
import {
  modePreviewSurface,
  type ElementsSurfaceStyle,
} from "../../features/color-system/previewSurface";
import type { ColorSystemDocument } from "../../features/color-system/model";
import { modesForSelection } from "../../features/modes/combinations";
import { TOKEN_TIERS, isTokenTier } from "../../features/tokens/tier";
import {
  normalizeBrowserColorOutputs,
  opacityLinkedScaleIds,
  overrideContrastMessage,
} from "../../features/tokens/colorOutput";
import { resolveColorDocument } from "../../features/color-system/resolution";
import { useTokenReleaseStatus } from "../../features/tokens/useTokenReleaseStatus";
import { TokenStatusBadge } from "../../views/tokens/TokenBrowserView";

export interface TokenInspectorProps {
  token: BrowserToken;
  rows: CanonicalAliasRow[];
  edits: BrowserTokenEdits;
  taxonomy: TaxonomyDocument;
  modeSets: ModeSet[];
  modeKey: string;
  isEditing: boolean;
  settings: ColorOutputSettings;
  colorSystem: ColorSystemDocument;
  aliases: BrowserToken[];
  components: { id: string; label: string; count: number }[];
  usageError?: string;
  /** Shows a skeleton inside the same dialog while derived data is computed. */
  isLoading?: boolean;
  /** Fades the content in when it replaces the loading skeleton. */
  revealContent?: boolean;
  onSave: (draft: TokenDialogDraft) => void;
  onClose: () => void;
  onOpenToken: (id: string) => void;
  onOpenComponent: (id: string) => void;
}

function TokenPreview({
  token,
  showValue = true,
  opacitySurface,
}: {
  token: BrowserToken;
  showValue?: boolean;
  opacitySurface?: ElementsSurfaceStyle;
}) {
  const color = token.type === "colors" && !token.validationError;
  const opacity = token.type === "opacity" && !token.validationError;
  const value = showValue && (
    <div className={styles.previewValue}>
      {token.referenceId ? (
        <span className={styles.reference}>
          <Link />
          <TokenNameTag name={token.referenceName ?? token.referenceId} />
          <span>({tokenValueText(token)})</span>
        </span>
      ) : (
        <span className={styles.reference}>{tokenValueText(token)}</span>
      )}
    </div>
  );
  return (
    <div
      className={`${styles.preview}${!color && !opacity ? ` ${styles.previewSurface}` : ""}`}
      data-color={color || undefined}
      data-token-preview={opacity ? "opacity" : color ? "color" : "other"}
      style={color ? { backgroundColor: String(token.value) } : undefined}
    >
      {opacity ? (
        <ValuePreview
          preview={sourceValuePreview(token)}
          label={token.name}
          fillSurface
          opacitySurface={opacitySurface}
        >
          {value}
        </ValuePreview>
      ) : (
        !color && (
          <ValuePreview
            preview={sourceValuePreview(token)}
            label={token.name}
            large
          />
        )
      )}
      {!opacity && value}
    </div>
  );
}

export function TokenInspector(props: TokenInspectorProps) {
  const notify = useNotify();
  const { rows, edits, taxonomy, isEditing, token: original } = props;
  const [draft, setDraft] = useState(() =>
    createDialogDraft(original, props.modeKey),
  );
  const [error, setError] = useState("");
  const [pendingNavigation, setPendingNavigation] = useState<
    (() => void) | null
  >(null);
  const [aliasOpen, setAliasOpen] = useState(false);
  const [aliasClassification, setAliasClassification] = useState({});
  const [aliasError, setAliasError] = useState("");
  const [replacementPreview, setReplacementPreview] = useState<string>();
  const changed = useMemo(
    () =>
      JSON.stringify(draft) !==
      JSON.stringify({
        ...createDialogDraft(original, props.modeKey),
        modeKey: draft.modeKey,
      }),
    [draft, original, props.modeKey],
  );
  const tokens = useMemo(() => {
    if (props.isLoading) return [];
    const document = resolveColorDocument(
      props.colorSystem,
      modesForSelection(
        props.modeSets,
        Object.fromEntries(modePairs(draft.modeKey)),
      ),
      undefined,
      { modeSets: props.modeSets },
    );
    const resolved = resolveDialogTokens(
      rows,
      edits,
      taxonomy,
      draft.modeKey,
      draft,
    );
    return normalizeBrowserColorOutputs(
      resolved,
      document.settings.colorOutput,
      new Map(),
      opacityLinkedScaleIds(document),
      document,
    ).map((token, index) =>
      token.valueOverridden
        ? token
        : { ...token, value: resolved[index].value },
    );
  }, [
    rows,
    edits,
    taxonomy,
    draft,
    props.colorSystem,
    props.modeSets,
    props.isLoading,
  ]);
  const token = tokens.find((item) => item.id === original.id) ?? original;
  const aliasToken = aliasSourceToken(token);
  const editable = isEditing && !original.alias;
  const deprecated = draft.deprecated;
  const release = useTokenReleaseStatus(
    {
      ...token,
      rowId:
        dialogRowsForMode(rows, draft.modeKey).find(
          (row) => row.token.id === token.id,
        )?.rowId ?? token.rowId,
      status: deprecated ? "deprecated" : "draft",
    },
    draft.modeKey,
    undefined,
    { edits, modeSets: props.modeSets },
  );
  const version =
    release.lifecycle === "deprecated"
      ? release.deprecatedIn
      : release.introduced;
  const generated =
    !token.manual &&
    !token.paletteColorId &&
    !token.dataVis?.static &&
    !token.alias;
  const projection = dialogClassification(
    token,
    draft.classification,
    taxonomy,
  );
  const formulaProjection = dialogClassification(token, undefined, taxonomy);
  const selected = Object.fromEntries(modePairs(draft.modeKey));
  const opacitySurface = useMemo(
    () =>
      original.type === "opacity" && !props.isLoading
        ? modePreviewSurface(
            props.colorSystem,
            modesForSelection(
              props.modeSets,
              Object.fromEntries(
                props.modeSets.map((set) => [
                  set.id,
                  Object.fromEntries(modePairs(draft.modeKey))[set.id] ??
                    set.defaultModeId,
                ]),
              ),
            ),
            props.modeSets,
          )
        : undefined,
    [
      original.type,
      props.colorSystem,
      props.modeSets,
      draft.modeKey,
      props.isLoading,
    ],
  );
  const applicableIds = applicableModeSetIds(token.id, rows);
  const modeSets = props.modeSets.filter(
    (set) => applicableIds.has(set.id) && set.modes.length > 1,
  );
  const replacement = tokens.find(
    (item) => item.id === (replacementPreview ?? draft.replacementIds[0]),
  );
  const replacements = tokens.filter(
    (item) =>
      item.id !== token.id && !item.alias && compatibleTokenTypes(token, item),
  );
  const aliases = [
    ...new Map(
      [
        ...tokens.filter(
          (item) => item.id !== token.id && item.referenceId === token.id,
        ),
        ...props.aliases.filter((item) => item.alias),
      ].map((item) => [item.id, item]),
    ).values(),
  ];
  function navigate(action: () => void) {
    if (changed) setPendingNavigation(() => action);
    else action();
  }
  function save() {
    try {
      props.onSave(draft);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }
  function resetValue() {
    const row = rows.find(
      (item) =>
        item.token.id === token.id &&
        modePairs(item.context).every(
          ([axis, mode]) => selected[axis] === mode,
        ),
    );
    const key = row?.context ?? draft.modeKey;
    setDraft({ ...draft, assignments: { ...draft.assignments, [key]: null } });
  }
  const title = projection.issues.length ? token.name : projection.name;
  // Keeps the same DialogContainer/Dialog position as the loaded view so the
  // modal stays mounted and does not replay its entry animation.
  if (props.isLoading)
    return (
      <>
        <DialogContainer onDismiss={props.onClose}>
          <Dialog size="L">
            <Heading slot="title">{title}</Heading>
            <Content>
              <Skeleton isLoading>
                <div
                  className={styles.root}
                  data-component="TokenInspectorLoading"
                  aria-busy="true"
                >
                  <Text>Loading token details placeholder text</Text>
                  <Text>Loading token value and mode details</Text>
                  <Text>Loading classification terms and aliases</Text>
                  <Text>Loading component usage</Text>
                </div>
              </Skeleton>
            </Content>
          </Dialog>
        </DialogContainer>
      </>
    );
  return (
    <>
      <DialogContainer onDismiss={() => navigate(props.onClose)}>
        <Dialog size="L" isKeyboardDismissDisabled={!!pendingNavigation}>
          <Heading slot="title">{title}</Heading>
          <Header>
            <TokenStatusBadge status={release} />
            {version && <Text>{`v${version}`}</Text>}
          </Header>
          <Content>
            <div
              className={`${styles.root}${props.revealContent ? " reveal-fade-in" : ""}`}
              data-component="TokenInspector"
            >
              <div className={styles.wrap}>
                {modeSets.map((set) => (
                  <ModeSetPicker
                    key={set.id}
                    modeSet={set}
                    selectedKey={selected[set.id] ?? set.defaultModeId}
                    onSelectionChange={(id) =>
                      setDraft({
                        ...draft,
                        modeKey: canonicalTokenModeKey({
                          ...selected,
                          [set.id]: id,
                        }),
                      })
                    }
                  />
                ))}
              </div>
              {error && (
                <p className={styles.warning} role="alert">
                  {error}
                </p>
              )}
              <div
                className={
                  deprecated && replacement
                    ? styles.comparison
                    : editable && !deprecated
                      ? styles.editing
                      : styles.values
                }
                data-editing={(editable && !deprecated) || undefined}
                data-comparison={(deprecated && !!replacement) || undefined}
              >
                <TokenPreview
                  token={token}
                  showValue={!editable || deprecated}
                  opacitySurface={opacitySurface}
                />
                {deprecated && replacement && (
                  <>
                    <span className={styles.arrow} aria-label="Replaced by">
                      <ArrowRight />
                    </span>
                    <TokenPreview
                      token={replacement}
                      opacitySurface={opacitySurface}
                    />
                  </>
                )}
                {editable && !deprecated && (
                  <TokenValueField
                    key={draft.modeKey}
                    token={token}
                    tokens={tokens}
                    settings={props.settings}
                    generated={generated}
                    onChange={(assignment) => {
                      const context =
                        rows.find(
                          (row) =>
                            row.token.id === token.id &&
                            modePairs(row.context).every(
                              ([axis, mode]) => selected[axis] === mode,
                            ),
                        )?.context ?? draft.modeKey;
                      setDraft({
                        ...draft,
                        assignments: {
                          ...draft.assignments,
                          [context]: assignment,
                        },
                      });
                    }}
                    onReset={resetValue}
                  />
                )}
              </div>
              {token.validationError && (
                <p role="alert">{token.validationError}</p>
              )}
              {token.contrastWarning && (
                <p className={styles.warning} role="status">
                  {overrideContrastMessage(token.contrastWarning)}. This value
                  has {token.contrastWarning.actualContrast.toFixed(2)}:1
                  contrast against {token.contrastWarning.background}. Choose a
                  different color to meet the target, or save this override.
                </p>
              )}
              {editable && (
                <>
                  {token.manual && (
                    <Picker
                      label="Token tier"
                      selectedKey={draft.tier ?? null}
                      onSelectionChange={(tier) => {
                        if (isTokenTier(tier)) setDraft({ ...draft, tier });
                      }}
                    >
                      {TOKEN_TIERS.map((tier) => (
                        <PickerItem key={tier} id={tier}>
                          {tier[0].toUpperCase() + tier.slice(1)}
                        </PickerItem>
                      ))}
                    </Picker>
                  )}
                  <section className={styles.stack} aria-label="Classification">
                    <Text>Classification</Text>
                    <ClassificationTerms
                      taxonomy={taxonomy}
                      tier={token.tier}
                      scope={tokenClassificationScope(token)}
                      value={draft.classification ?? projection.classification}
                      onChange={(classification) =>
                        setDraft({ ...draft, classification })
                      }
                      formulaValue={
                        generated && draft.classification
                          ? formulaProjection.classification
                          : undefined
                      }
                      description={
                        generated && !draft.classification
                          ? "Classification generated by formula"
                          : undefined
                      }
                      errorMessage={
                        generated && draft.classification ? (
                          <>
                            Classification overrides formula-generated
                            classification.{" "}
                            <TextLink
                              onPress={() =>
                                setDraft({
                                  ...draft,
                                  classification: undefined,
                                })
                              }
                            >
                              Reset classification
                            </TextLink>
                            .
                          </>
                        ) : undefined
                      }
                    />
                  </section>
                  <Picker
                    label="Local deprecation"
                    labelPosition="top"
                    selectedKey={deprecated ? "deprecated" : "active"}
                    onSelectionChange={(key) =>
                      setDraft({ ...draft, deprecated: key === "deprecated" })
                    }
                  >
                    <PickerItem id="active">Not marked</PickerItem>
                    <PickerItem id="deprecated">
                      Marked for deprecation
                    </PickerItem>
                  </Picker>
                </>
              )}
              {deprecated && (
                <section
                  className={styles.deprecation}
                  aria-label="Deprecation"
                >
                  {editable ? (
                    <>
                      <TextArea
                        label="Deprecation comment"
                        value={draft.deprecatedComment}
                        onChange={(deprecatedComment) =>
                          setDraft({ ...draft, deprecatedComment })
                        }
                        isRequired={draft.replacementIds.length > 1}
                      />
                      <div className={styles.stack}>
                        <TokenComboBox
                          label="Replacement token"
                          selectedKey={null}
                          options={replacements
                            .filter(
                              (item) => !draft.replacementIds.includes(item.id),
                            )
                            .map((item) => ({
                              id: item.id,
                              name: item.name,
                              kind: "token" as const,
                              displayValue: tokenValueText(item),
                              error: item.validationError,
                            }))}
                          onChange={(id) => {
                            if (id)
                              setDraft({
                                ...draft,
                                replacementIds: [...draft.replacementIds, id],
                              });
                          }}
                        />
                        {!draft.replacementIds.length && <Text>None</Text>}
                        <TagGroup
                          aria-label="Replacement tokens"
                          onAction={(id) => setReplacementPreview(String(id))}
                          onRemove={(ids) => {
                            setDraft({
                              ...draft,
                              replacementIds: draft.replacementIds.filter(
                                (id) => !ids.has(id),
                              ),
                            });
                            setReplacementPreview(undefined);
                          }}
                        >
                          {draft.replacementIds.map((id) => (
                            <Tag id={id} key={id}>
                              {tokens.find((item) => item.id === id)?.name ??
                                id}
                            </Tag>
                          ))}
                        </TagGroup>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>{draft.deprecatedComment}</p>
                      <TagGroup
                        aria-label="Replacement tokens"
                        onAction={(id) => setReplacementPreview(String(id))}
                      >
                        {draft.replacementIds.map((id) => (
                          <Tag key={id} id={id}>
                            {tokens.find((item) => item.id === id)?.name ?? id}
                          </Tag>
                        ))}
                      </TagGroup>
                    </>
                  )}
                  {replacement && replacement.value !== token.value && (
                    <p className={styles.warning} role="status">
                      Values are not the same
                    </p>
                  )}
                </section>
              )}
              {editable ? (
                <TextArea
                  label="Description"
                  value={draft.description}
                  onChange={(description) =>
                    setDraft({ ...draft, description })
                  }
                />
              ) : (
                draft.description && (
                  <p className={styles.description}>{draft.description}</p>
                )
              )}
              <section className={styles.stack} aria-label="Aliases">
                <Text>Aliases ({aliases.length + draft.aliases.length})</Text>
                <TagGroup
                  aria-label="Aliases"
                  size="S"
                  onAction={(id) =>
                    navigate(() => props.onOpenToken(String(id)))
                  }
                >
                  {aliases.map((item) => (
                    <Tag key={item.id} id={item.id} textValue={item.name}>
                      <Link />
                      <Text>{item.name}</Text>
                    </Tag>
                  ))}
                </TagGroup>
                {draft.aliases.map((alias) => (
                  <Text key={alias.id}>
                    {
                      dialogClassification(
                        token,
                        alias.classification,
                        taxonomy,
                      ).name
                    }{" "}
                    (Draft)
                  </Text>
                ))}
                {editable && !deprecated && (
                  <ActionButton onPress={() => setAliasOpen(true)}>
                    <Add />
                    <Text>Create new alias</Text>
                  </ActionButton>
                )}
              </section>
              <section
                className={styles.stack}
                aria-label="Components using this token"
              >
                <Text>
                  Components using this token
                  {props.usageError ? "" : ` (${props.components.length})`}
                </Text>
                {props.usageError && <p role="status">{props.usageError}</p>}
                <TagGroup
                  aria-label="Components using this token"
                  size="S"
                  onAction={(id) =>
                    navigate(() => props.onOpenComponent(String(id)))
                  }
                >
                  {props.components.map((item) => (
                    <Tag
                      key={item.id}
                      id={item.id}
                      textValue={`${item.label} (${item.count})`}
                    >
                      <Briefcase />
                      <Text>
                        {item.label} ({item.count})
                      </Text>
                    </Tag>
                  ))}
                </TagGroup>
              </section>
              {editable && !!projection.issues.length && (
                <p role="status">{projection.issues.join(" ")}</p>
              )}
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={props.onClose}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable && (
              <Button
                variant="accent"
                onPress={() => {
                  if (save()) props.onClose();
                }}
              >
                Save
              </Button>
            )}
          </ButtonGroup>
        </Dialog>
      </DialogContainer>
      <DialogContainer onDismiss={() => setAliasOpen(false)}>
        {aliasOpen && (
          <Dialog size="M">
            <Heading slot="title">Create new alias</Heading>
            <Content>
              <div className={styles.stack}>
                <Text>
                  Token type:{" "}
                  <strong>
                    {TAXONOMY_TOKEN_TYPE_LABELS[
                      token.type as keyof typeof TAXONOMY_TOKEN_TYPE_LABELS
                    ] ?? token.type}
                  </strong>
                </Text>
                <Text>Classification</Text>
                <ClassificationTerms
                  tier={token.tier}
                  value={aliasClassification}
                  taxonomy={taxonomy}
                  scope={tokenClassificationScope(aliasToken)}
                  onChange={setAliasClassification}
                />
                <Text>References {token.name} in all supported modes.</Text>
                {aliasError && <p role="alert">{aliasError}</p>}
              </div>
            </Content>
            <ButtonGroup>
              <Button variant="secondary" onPress={() => setAliasOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="accent"
                onPress={() => {
                  const projection = dialogClassification(
                    aliasToken,
                    aliasClassification,
                    taxonomy,
                  );
                  if (projection.issues.length) {
                    setAliasError(projection.issues.join(" "));
                    return;
                  }
                  const aliasName = projection.name;
                  if (
                    tokens.some((item) => item.name === aliasName) ||
                    draft.aliases.some(
                      (alias) =>
                        dialogClassification(
                          aliasToken,
                          alias.classification,
                          taxonomy,
                        ).name === aliasName,
                    )
                  ) {
                    setAliasError(
                      `A token named ${aliasName} already exists. Choose a different classification.`,
                    );
                    return;
                  }
                  setDraft({
                    ...draft,
                    aliases: [
                      ...draft.aliases,
                      {
                        id: crypto.randomUUID(),
                        classification: aliasClassification,
                      },
                    ],
                  });
                  setAliasOpen(false);
                  setAliasClassification({});
                  setAliasError("");
                }}
              >
                Create alias
              </Button>
            </ButtonGroup>
          </Dialog>
        )}
      </DialogContainer>
      <DialogContainer onDismiss={() => setPendingNavigation(null)}>
        {pendingNavigation && (
          <AlertDialog
            title="Discard unapplied changes"
            variant="warning"
            primaryActionLabel="Discard"
            cancelLabel="Keep editing"
            onPrimaryAction={() => {
              const action = pendingNavigation;
              setPendingNavigation(null);
              notify.quietly(action);
            }}
          >
            Your token changes have not been saved. Discard them to continue.
          </AlertDialog>
        )}
      </DialogContainer>
    </>
  );
}
