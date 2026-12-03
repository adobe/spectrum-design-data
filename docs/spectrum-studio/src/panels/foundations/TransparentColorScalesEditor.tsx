// Copyright 2026 Adobe. All rights reserved.
import { useNotify } from "../../components/notifications/notificationContext";
import {
  ActionButton,
  Badge,
  Button,
  Content,
  DialogTrigger,
  Heading,
  InlineAlert,
  Link,
  Popover,
  Switch,
  Text,
  TextField,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import Delete from "@react-spectrum/s2/icons/Delete";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import {
  type ComponentRef,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Dialog } from "react-aria-components";
import { ColorPickerContents } from "../../components/color-picker/ColorPickerContents";
import { EditOnly, useIsReadOnly } from "../../components/editable";
import {
  TokenComboBox,
  type TokenComboBoxOption,
} from "../../components/fields/TokenComboBox";
import { foundationCardStyles } from "../../components/foundationCardStyles";
import { PaletteSwatchPicker } from "../../components/palette/PaletteSwatchPicker";
import { popoverDialogStyles } from "../../components/popoverLayout";
import {
  scaleCardListStyles,
  scaleCardNameStyles,
  scaleCardRowStyles,
  scaleCardTriggerStyles,
  scalePopoverEditorStyles,
} from "../../components/scaleCardStyles";
import { useNarrowScaleEditorViewport } from "../../components/useNarrowScaleEditorViewport";
import type { ColorSystemDocument } from "../../features/color-system/model";
import { colorSystemDocumentAtom } from "../../features/color-system/state";
import { paletteColorCss } from "../../features/color-system/paletteValue";
import type { TransparentScale } from "../../features/opacity/model";
import {
  addTransparentScaleAtom,
  opacityDocumentAtom,
  removeTransparentScaleAtom,
  restoreTransparentScaleAtom,
  transparentScaleSourcesAtom,
  updateTransparentScaleAtom,
} from "../../features/opacity/state";
import { transparentScaleSummary } from "../../features/opacity/transparentScales";
import { previewOverridesAtom } from "../../features/modes/previewState";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { ScaleColorPreview } from "../../views/color-system/ScaleColorPreview";

const badgeStyles = style({ width: "fit", flexShrink: 0 });
const keyColorStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
});

/** The key color as CSS, or "" when its Palette link is missing. */
function keyColorCss(
  scale: TransparentScale,
  colorDocument: ColorSystemDocument,
) {
  if ("value" in scale.keyColor) return scale.keyColor.value;
  const id = scale.keyColor.paletteColorId;
  const linked = colorDocument.palette.find((color) => color.id === id);
  return linked
    ? paletteColorCss(linked, colorDocument.settings.colorOutput)
    : "";
}

type ScaleChange = { id: string } & Partial<
  Pick<TransparentScale, "nameRef" | "static" | "keyColor">
>;

/** Opacity tab for transparent color scales: one key color, alpha values from the Opacity levels. */
export function TransparentColorScalesEditor() {
  const notify = useNotify();
  const store = useStore();
  const isNarrow = useNarrowScaleEditorViewport();
  const scales = useAtomValue(opacityDocumentAtom).transparentScales ?? [];
  const sources = useAtomValue(transparentScaleSourcesAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const newScaleTrigger = useRef<ComponentRef<typeof Button>>(null);
  useLayoutEffect(() => {
    if (!openingId || !newScaleTrigger.current) return;
    newScaleTrigger.current.focus();
    setOpenId(openingId);
    setOpeningId(null);
  }, [openingId]);

  return (
    <section
      className={scaleCardListStyles}
      aria-label="Transparent color scales"
    >
      <EditOnly>
        <div>
          <ActionButton
            onPress={() =>
              notify.added("transparentScale", () => {
                const id = store.set(addTransparentScaleAtom);
                setOpeningId(id);
                return id;
              })
            }
          >
            <Add />
            <Text>Add transparent color scale</Text>
          </ActionButton>
        </div>
      </EditOnly>
      {scales.map((scale) => {
        const summary = transparentScaleSummary(scale, sources, registry);
        const label = termLabel(summary.label);
        return (
          <div
            key={scale.id}
            className={scaleCardRowStyles}
            data-transparent-scale-id={scale.id}
          >
            <DialogTrigger
              isOpen={openId === scale.id}
              onOpenChange={(open) =>
                setOpenId((id) =>
                  open ? scale.id : id === scale.id ? null : id,
                )
              }
            >
              <Button
                ref={openingId === scale.id ? newScaleTrigger : undefined}
                aria-label={`${label}${summary.issues.length ? ", needs attention" : ""}`}
                UNSAFE_className={`${foundationCardStyles} ${scaleCardTriggerStyles}`}
              >
                <ScaleColorPreview
                  colors={summary.colors}
                  label={`${label} colors`}
                  checkerboard
                />
                <Text UNSAFE_className={String(scaleCardNameStyles)}>
                  {termLabel(summary.familyName)}
                </Text>
                {scale.static && (
                  <Badge
                    variant="neutral"
                    fillStyle="subtle"
                    styles={badgeStyles}
                  >
                    Static
                  </Badge>
                )}
                {summary.issues.length > 0 && (
                  <Badge
                    variant="negative"
                    fillStyle="subtle"
                    styles={badgeStyles}
                  >
                    Problem
                  </Badge>
                )}
              </Button>
              <Popover
                size="M"
                padding="none"
                placement={isNarrow ? "bottom start" : "right"}
              >
                <Dialog
                  aria-label={`Edit ${label} scale`}
                  className={popoverDialogStyles}
                >
                  <TransparentScaleControls
                    scale={scale}
                    issues={summary.issues}
                  />
                </Dialog>
              </Popover>
            </DialogTrigger>
            <EditOnly>
              <ActionButton
                isQuiet
                aria-label={`Delete ${label}`}
                onPress={() =>
                  notify.remove({
                    kind: "transparentScale",
                    noun: label,
                    run: (store) =>
                      store.set(removeTransparentScaleAtom, scale.id),
                    undo: (removed) => {
                      if (removed)
                        store.set(restoreTransparentScaleAtom, removed);
                    },
                  })
                }
              >
                <Delete />
              </ActionButton>
            </EditOnly>
          </div>
        );
      })}
      <TransparentScalesGuidance />
    </section>
  );
}

const guidanceStyles = style({ marginTop: 8 });
const guidancePopoverStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 16,
  maxWidth: 320,
  font: "ui",
});
const guidanceHeadingStyles = style({ font: "heading-xs", margin: 0 });
const guidanceListStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 4,
  margin: 0,
  paddingStart: 16,
});

function GuidanceTerm({
  term,
  title,
  children,
}: {
  term: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <DialogTrigger>
      <Link>{term}</Link>
      <Popover placement="top">
        <Dialog aria-label={title} className={guidancePopoverStyles}>
          <h3 className={guidanceHeadingStyles}>{title}</h3>
          {children}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** Explains when to prefer the Color scales generator over these scales. */
function TransparentScalesGuidance() {
  return (
    <InlineAlert variant="informative" styles={guidanceStyles}>
      <Heading>Choosing transparent colors</Heading>
      <Content>
        Each swatch uses a fixed alpha value, so its{" "}
        <GuidanceTerm term="contrast can vary" title="Why contrast varies">
          <p style={{ margin: 0 }}>
            A fixed alpha looks different depending on what's behind it and what
            color it's made from.
          </p>
          <ul className={guidanceListStyles}>
            <li>
              <strong>By mode:</strong> the same swatch can be readable in light
              mode and too faint in dark mode.
            </li>
            <li>
              <strong>By key color:</strong> black 800 and a brand color 800
              share an alpha value, not a contrast.
            </li>
          </ul>
          <p style={{ margin: 0 }}>
            Check contrast in each mode before using these for text or icons.
          </p>
        </GuidanceTerm>{" "}
        between modes and key colors. For transparent colors with dependable
        contrast,{" "}
        <GuidanceTerm
          term="generate them from your color scales"
          title="Generate transparent colors instead"
        >
          <p style={{ margin: 0 }}>
            In <strong>Color › System settings</strong>, set{" "}
            <strong>Color scale type</strong> to:
          </p>
          <ul className={guidanceListStyles}>
            <li>
              <strong>Transparent</strong> to output every color scale as
              transparent colors that follow your contrast steps.
            </li>
            <li>
              <strong>Dynamic blend</strong> for colors that adapt to each
              mode's background, for the most consistent contrast.
            </li>
          </ul>
          <p style={{ margin: 0 }}>
            This changes the whole color system, not just a few scales.
          </p>
        </GuidanceTerm>
        .
      </Content>
    </InlineAlert>
  );
}

function TransparentScaleControls({
  scale,
  issues,
}: {
  scale: TransparentScale;
  issues: readonly string[];
}) {
  const notify = useNotify();
  const readOnly = useIsReadOnly();
  const previewing = Object.keys(useAtomValue(previewOverridesAtom)).length > 0;
  const locked = readOnly || previewing;
  const colorDocument = useAtomValue(colorSystemDocumentAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const update = useSetAtom(updateTransparentScaleAtom);
  const family = registry.categories.find(
    (category) => category.key === "colorFamily",
  );
  const familyOptions: TokenComboBoxOption[] = registry.terms
    .filter((term) => term.categoryId === family?.id)
    .map((term) => ({
      id: term.id,
      kind: "preset",
      name: String(term.value),
      displayValue: String(term.value),
    }));
  const change = (input: Omit<ScaleChange, "id">) => {
    try {
      update({ id: scale.id, ...input });
    } catch (failure) {
      notify.error(failure);
    }
  };
  const keyCss = keyColorCss(scale, colorDocument);
  const linkedId =
    "paletteColorId" in scale.keyColor
      ? scale.keyColor.paletteColorId
      : undefined;

  return (
    <div className={scalePopoverEditorStyles}>
      {issues.length > 0 && (
        <InlineAlert variant="negative">
          <Heading>Check this scale</Heading>
          <Content>{issues.join(" ")}</Content>
        </InlineAlert>
      )}
      <TokenComboBox
        label="Color family"
        options={familyOptions}
        selectedKey={scale.nameRef.termId}
        displayMode="values"
        isRequired
        isDisabled={locked}
        description="Scales created from a single key color via transparencies"
        onChange={(termId) => {
          if (termId && family)
            change({ nameRef: { categoryId: family.id, termId } });
        }}
      />
      <Switch
        isSelected={scale.static}
        isDisabled={locked}
        onChange={(value) => change({ static: value })}
      >
        Static
      </Switch>
      <div className={keyColorStyles}>
        {locked ? (
          <>
            <PaletteSwatchPicker
              isReadOnly
              palette={colorDocument.palette}
              outputGamut={colorDocument.settings.colorOutput}
              linkedId={linkedId}
              onLink={() => undefined}
              onUnlink={() => undefined}
            />
            <TextField
              label="Key color"
              isReadOnly
              value={keyCss}
              styles={style({ width: "full", minWidth: 0 })}
            />
          </>
        ) : (
          <>
            <PaletteSwatchPicker
              presentation="swatches"
              palette={colorDocument.palette}
              outputGamut={colorDocument.settings.colorOutput}
              linkedId={linkedId}
              onLink={(paletteColorId) =>
                change({ keyColor: { paletteColorId } })
              }
              onUnlink={() =>
                change({ keyColor: { value: keyCss || "rgb(0, 0, 0)" } })
              }
            />
            <ColorPickerContents
              color={keyCss}
              onChange={(value) => change({ keyColor: { value } })}
            />
          </>
        )}
      </div>
    </div>
  );
}
