// Copyright 2026 Adobe. All rights reserved.
import { SegmentedControl, SegmentedControlItem } from "@react-spectrum/s2";
import { useAtomValue } from "jotai";
import { isFoundationPublished } from "../../features/foundations/types";
import { useMemo, useState, type CSSProperties } from "react";
import {
  colorSystemDocumentAtom,
  resolvedBackgroundAtom,
  resolvedColorSystemDocumentAtom,
} from "../../features/color-system/state";
import {
  checkerboardSurfaceStyle,
  modePreviewSurface,
} from "../../features/color-system/previewSurface";
import {
  chipSamples,
  colorViewGroups,
  displayHex,
  rampColumns,
  textOnColor,
} from "../../features/color-system/viewGroups";
import { colorTokenSetAtom } from "../../features/tokens/state";
import {
  TokenComboBox,
  type TokenComboBoxOption,
} from "../../components/fields/TokenComboBox";
import { modeSetsAtom } from "../../features/modes/documentState";
import { activeModesAtom } from "../../features/modes/selection";
import {
  opacityDocumentAtom,
  opacityResultAtom,
  transparentScaleSourcesAtom,
} from "../../features/opacity/state";
import {
  defaultScaleColor,
  labelOnBackdrop,
  opacityScaleSwatches,
  opacityViewGroups,
  type OpacityViewRamp,
} from "../../features/opacity/viewGroups";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { measureOutputContrast } from "../../features/color-system/outputContrast";
import { overCheckerboard } from "../../components/transparencyBackground";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { formatOpacityPercent } from "../opacity/opacityPresentation";
import {
  ViewModePage,
  ViewStage,
  type ViewModeSection,
} from "../view-mode/ViewModePage";
import {
  DetailReveal,
  FamilyChip,
  RampHead,
  RampStrip,
  RampSwatch,
  RelatedPages,
} from "./parts";
import { CopyNameButton, ViewDetailsButton } from "../view-mode/parts";
import { useFoundationTokenDetails } from "./useFoundationTokenDetails";
import { rampAnchor } from "./anchors";
import type { FoundationViewProps } from "./types";

type Backdrop = "background" | "checker";

/** Backgrounds of the current modes, then of every other mode on each axis. */
function useModeBackdrops() {
  const current = useAtomValue(resolvedBackgroundAtom);
  const colorSystem = useAtomValue(colorSystemDocumentAtom);
  const modeSets = useAtomValue(modeSetsAtom);
  const active = useAtomValue(activeModesAtom);
  return useMemo(() => {
    const backdrops = [current.css];
    for (const [axis, set] of modeSets.entries()) {
      for (const mode of set.modes) {
        if (active.some((item) => item.id === mode.id)) continue;
        const modes = modeSets.map((other, index) =>
          index === axis
            ? mode
            : (other.modes.find((item) =>
                active.some((entry) => entry.id === item.id),
              ) ?? other.modes[0]),
        );
        try {
          const background = modePreviewSurface(colorSystem, modes, modeSets)
            .backgroundColor as string;
          if (!backdrops.includes(background)) backdrops.push(background);
        } catch {
          // A mode whose colors cannot resolve offers no backdrop.
        }
      }
    }
    return backdrops;
  }, [current.css, colorSystem, modeSets, active]);
}

interface Selection {
  rampId: string;
  swatchId: string;
}

export function OpacityView({
  header,
  title,
  description,
  onNavigate,
}: FoundationViewProps) {
  const sources = useAtomValue(transparentScaleSourcesAtom);
  const document = useAtomValue(opacityDocumentAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const background = useAtomValue(resolvedBackgroundAtom);
  const { scales: colorScales, settings } = useAtomValue(
    resolvedColorSystemDocumentAtom,
  );
  const output = settings.colorOutput;
  const colorTokens = useAtomValue(colorTokenSetAtom).tokens;
  const levels = useAtomValue(opacityResultAtom).levels;
  const backdrops = useModeBackdrops();
  const [backdrop, setBackdrop] = useState<Backdrop>("background");
  const [selected, setSelected] = useState<Selection | null>(null);
  const details = useFoundationTokenDetails();
  const [scaleColorId, setScaleColorId] = useState<string | null>(null);
  const checker = backdrop === "checker";

  const colorGroups = useMemo(
    () =>
      colorViewGroups(colorTokens, colorScales.filter(isFoundationPublished)),
    [colorTokens, colorScales],
  );
  const colorChoices = useMemo(
    () =>
      colorGroups.flatMap((group) =>
        group.ramps.flatMap((item) => item.swatches),
      ),
    [colorGroups],
  );
  const scaleColorOptions = useMemo<TokenComboBoxOption[]>(
    () =>
      colorChoices.map((choice) => ({
        id: choice.id,
        kind: "token",
        name: choice.name,
        displayValue: displayHex(choice.value),
        swatch: choice.value,
      })),
    [colorChoices],
  );
  const scaleColor =
    colorChoices.find((choice) => choice.id === scaleColorId) ??
    defaultScaleColor(colorGroups);
  const scaleRamp: OpacityViewRamp | undefined =
    scaleColor && levels.length
      ? {
          id: "opacity-scale",
          label: scaleColor.name,
          swatches: opacityScaleSwatches(levels, scaleColor.value),
          backdrop: background.css,
        }
      : undefined;

  const groups = useMemo(() => {
    const scales = (document.transparentScales ?? []).map((scale) => {
      const family = registry.terms.find(
        (term) => term.id === scale.nameRef.termId,
      )?.value;
      return {
        id: scale.id,
        static: scale.static,
        label: typeof family === "string" ? family : scale.id,
      };
    });
    return opacityViewGroups(
      sources.flatMap((source) =>
        typeof source.value === "string"
          ? [{ ...source, value: source.value }]
          : [],
      ),
      scales,
      backdrops,
      background.gamut,
    );
  }, [document, registry, sources, backdrops, background.gamut]);
  const ramps = groups.flatMap((group) => group.ramps);

  const checkerStyle = (item: OpacityViewRamp, value: string) =>
    ({
      ...checkerboardSurfaceStyle(item.backdrop, output),
      ...overCheckerboard(`linear-gradient(${value}, ${value})`),
    }) as CSSProperties;

  const ramp = (item: OpacityViewRamp) => {
    const swatch =
      selected?.rampId === item.id
        ? item.swatches.find((entry) => entry.id === selected.swatchId)
        : undefined;
    return (
      <ViewStage
        key={item.id}
        style={
          checker
            ? { backgroundColor: "transparent", color: "inherit" }
            : {
                backgroundColor: item.backdrop,
                color: textOnColor(item.backdrop),
              }
        }
      >
        <div className="fvRamp" id={rampAnchor(item.id)}>
          <RampHead name={item.label} count={item.swatches.length} />
          <RampStrip
            count={item.swatches.length}
            columns={rampColumns(item.swatches.length)}
          >
            {item.swatches.map((entry) => (
              <RampSwatch
                key={entry.id}
                checker={checker}
                style={
                  checker
                    ? checkerStyle(item, entry.value)
                    : {
                        background: entry.value,
                        color: labelOnBackdrop(
                          entry.value,
                          item.backdrop,
                          background.gamut,
                        ),
                      }
                }
                isSelected={swatch?.id === entry.id}
                title={`${entry.name} · ${formatOpacityPercent(entry.alpha)}`}
                onChange={(isSelected) =>
                  setSelected(
                    isSelected ? { rampId: item.id, swatchId: entry.id } : null,
                  )
                }
              >
                <span className="fvLabel">{entry.step}</span>
                <span className="fvLabel">
                  {formatOpacityPercent(entry.alpha)}
                </span>
              </RampSwatch>
            ))}
          </RampStrip>
          <DetailReveal>
            {swatch && (
              <div className="fvDetail">
                <span
                  className="fvDetailSwatch"
                  style={
                    checker
                      ? checkerStyle(item, swatch.value)
                      : {
                          background: `linear-gradient(${swatch.value}, ${swatch.value}), ${item.backdrop}`,
                        }
                  }
                />
                <div>
                  <div>
                    <TokenNameTag name={swatch.name} />
                  </div>
                  <div className="fvMuted">{`Opacity ${formatOpacityPercent(swatch.alpha)} · ${swatch.value}`}</div>
                </div>
                <div>
                  {"Contrast on background "}
                  <strong>{`${measureOutputContrast(swatch.value, item.backdrop, background.gamut).toFixed(2)}:1`}</strong>
                </div>
                <CopyNameButton text={swatch.name} />
                <ViewDetailsButton name={swatch.name} details={details} />
              </div>
            )}
          </DetailReveal>
        </div>
      </ViewStage>
    );
  };

  const sections: ViewModeSection[] = [
    ...(ramps.length
      ? [
          {
            id: "overview",
            title: "Overview",
            content: (
              <div className="fvFamilyGrid">
                {ramps.map((item) => (
                  <FamilyChip
                    key={item.id}
                    id={item.id}
                    name={item.label}
                    background={item.backdrop}
                    colors={chipSamples(item.swatches).map(
                      (entry) => entry.value,
                    )}
                  />
                ))}
              </div>
            ),
          },
        ]
      : [
          {
            id: "overview",
            title: "Overview",
            content: <p role="status">No transparent colors</p>,
          },
        ]),
    {
      id: "opacity-scale",
      title: "Opacity scale",
      content: (
        <>
          <div className="fvPageTools">
            <div className="fvFieldNarrow">
              <TokenComboBox
                label="Color"
                isRequired
                options={scaleColorOptions}
                selectedKey={scaleColor?.id ?? null}
                onChange={(id) => {
                  if (id) setScaleColorId(id);
                }}
              />
            </div>
          </div>
          {scaleRamp ? ramp(scaleRamp) : <p role="status">No opacity levels</p>}
        </>
      ),
    },
    ...groups.map((group) => ({
      id: group.id,
      title: group.title,
      content: <>{group.ramps.map(ramp)}</>,
    })),
    {
      id: "related",
      title: "Related",
      content: <RelatedPages ids={["colors"]} onNavigate={onNavigate} />,
    },
  ];

  return (
    <>
      <ViewModePage
        id="opacity"
        header={header}
        title={title}
        description={description}
        tools={
          <SegmentedControl
            aria-label="Show over"
            selectedKey={backdrop}
            onSelectionChange={(key) =>
              setBackdrop(key === "checker" ? "checker" : "background")
            }
          >
            <SegmentedControlItem id="background">
              Intended background
            </SegmentedControlItem>
            <SegmentedControlItem id="checker">
              Checkerboard
            </SegmentedControlItem>
          </SegmentedControl>
        }
        sections={sections}
      />
      {details.dialog}
    </>
  );
}
