// Copyright 2026 Adobe. All rights reserved.
import { Link, Switch, Tab, TabList, Tabs } from "@react-spectrum/s2";
import { useAtom, useAtomValue } from "jotai";
import { useMemo, useState, type ReactNode } from "react";
import { colorTokenSetAtom } from "../../features/tokens/state";
import { isFoundationPublished } from "../../features/foundations/types";
import {
  resolvedBackgroundAtom,
  resolvedColorSystemDocumentAtom,
} from "../../features/color-system/state";
import {
  chipSamples,
  colorViewGroups,
  displayHex,
  rampColumns,
  textOnColor,
  type ColorViewRamp,
} from "../../features/color-system/viewGroups";
import { measureOutputContrast } from "../../features/color-system/outputContrast";
import { colorFeatureDocs } from "../../features/color-system/featureDocs";
import { dataVisPreviewAtom } from "../../features/color-system/data-vis/preview";
import { categoricalExample } from "../../features/color-system/data-vis/examples";
import type { DataVisDisplay } from "../../features/color-system/data-vis/preview";
import { colorPanelTabAtom } from "../../state/view/dataVisView";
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
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { rampAnchor } from "./anchors";
import type { FoundationViewProps } from "./types";

interface Selection {
  rampId: string;
  swatchId: string;
}

export function ColorView(props: FoundationViewProps) {
  const [tab, setTab] = useAtom(colorPanelTabAtom);
  const dataVis = tab === "data-vis";
  const subNav = (
    <Tabs
      aria-label="Color views"
      selectedKey={dataVis ? "data-vis" : "palette"}
      onSelectionChange={(key) =>
        setTab(key === "data-vis" ? "data-vis" : "palette")
      }
    >
      <TabList>
        <Tab id="palette">Palette</Tab>
        <Tab id="data-vis">Data vis</Tab>
      </TabList>
    </Tabs>
  );
  return dataVis ? (
    <DataVisView {...props} subNav={subNav} />
  ) : (
    <PaletteView {...props} subNav={subNav} />
  );
}

function PaletteView({
  header,
  title,
  description,
  onNavigate,
  subNav,
}: FoundationViewProps & { subNav: ReactNode }) {
  const tokens = useAtomValue(colorTokenSetAtom).tokens;
  const { scales: allScales, settings } = useAtomValue(
    resolvedColorSystemDocumentAtom,
  );
  const scales = useMemo(
    () => allScales.filter(isFoundationPublished),
    [allScales],
  );
  const background = useAtomValue(resolvedBackgroundAtom);
  const [showValues, setShowValues] = useState(false);
  const [selected, setSelected] = useState<Selection | null>(null);
  const details = useFoundationTokenDetails();
  const groups = useMemo(
    () => colorViewGroups(tokens, scales),
    [tokens, scales],
  );
  const families = groups
    .filter((group) => group.id !== "static")
    .flatMap((group) => group.ramps);

  const ramp = (item: ColorViewRamp) => {
    const swatch =
      selected?.rampId === item.id
        ? item.swatches.find((entry) => entry.id === selected.swatchId)
        : undefined;
    return (
      <div className="fvRamp" id={rampAnchor(item.id)} key={item.id}>
        {item.label && (
          <RampHead name={item.label} count={item.swatches.length} />
        )}
        <RampStrip
          count={item.swatches.length}
          columns={rampColumns(item.swatches.length)}
        >
          {item.swatches.map((entry) => (
            <RampSwatch
              key={entry.id}
              style={{
                background: entry.value,
                color: textOnColor(entry.value, background.gamut),
              }}
              isSelected={swatch?.id === entry.id}
              title={`${entry.name} · ${displayHex(entry.value)}`}
              onChange={(isSelected) =>
                setSelected(
                  isSelected ? { rampId: item.id, swatchId: entry.id } : null,
                )
              }
            >
              <span>{entry.step}</span>
              {showValues && (
                <span className="fvSwatchValue">{displayHex(entry.value)}</span>
              )}
            </RampSwatch>
          ))}
        </RampStrip>
        <DetailReveal>
          {swatch && (
            <div className="fvDetail">
              <span
                className="fvDetailSwatch"
                style={{ background: swatch.value }}
              />
              <div>
                <div>
                  <TokenNameTag name={swatch.name} />
                </div>
                <div className="fvMuted">{`${displayHex(swatch.value)} · ${swatch.value}`}</div>
              </div>
              <div>
                {"Contrast on background "}
                <strong>{`${measureOutputContrast(swatch.value, background.css, background.gamut).toFixed(2)}:1`}</strong>
              </div>
              <CopyNameButton text={swatch.name} />
              <ViewDetailsButton name={swatch.name} details={details} />
            </div>
          )}
        </DetailReveal>
      </div>
    );
  };

  const sections: ViewModeSection[] = [
    ...(families.length
      ? [
          {
            id: "palette",
            title: "Palette",
            content: (
              <ViewStage>
                <div className="fvFamilyGrid">
                  {families.map((item) => (
                    <FamilyChip
                      key={item.id}
                      id={item.id}
                      name={item.label}
                      colors={chipSamples(item.swatches).map(
                        (entry) => entry.value,
                      )}
                    />
                  ))}
                </div>
              </ViewStage>
            ),
          },
        ]
      : []),
    ...groups.map((group) => ({
      id: group.id,
      title: group.title,
      content: <ViewStage>{group.ramps.map(ramp)}</ViewStage>,
    })),
    {
      id: "how-it-works",
      title: "How it works",
      content: (
        <>
          {colorFeatureDocs(settings).map((doc) => (
            <div key={doc.id} className="fvFeatureDoc">
              <h3>{doc.title}</h3>
              {doc.paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {doc.link && (
                <Link href={doc.link.href} target="_blank" isStandalone>
                  {doc.link.label}
                </Link>
              )}
            </div>
          ))}
        </>
      ),
    },
    {
      id: "related",
      title: "Related",
      content: <RelatedPages ids={["opacity"]} onNavigate={onNavigate} />,
    },
  ];

  return (
    <>
      <ViewModePage
        id="colors"
        header={header}
        title={title}
        description={description}
        subNav={subNav}
        tools={
          <Switch isSelected={showValues} onChange={setShowValues}>
            Show values on swatches
          </Switch>
        }
        sections={sections}
      />
      {details.dialog}
    </>
  );
}

const KIND_TITLES = {
  categorical: "Categorical",
  sequential: "Sequential",
  diverging: "Diverging",
} as const;

function DataVisView({
  header,
  title,
  description,
  subNav,
}: FoundationViewProps & { subNav: ReactNode }) {
  const preview = useAtomValue(dataVisPreviewAtom);
  const background = useAtomValue(resolvedBackgroundAtom);
  const sections: ViewModeSection[] = (
    ["categorical", "sequential", "diverging"] as const
  ).flatMap((kind) => {
    const displays = preview.displays.filter(
      (display) =>
        display.definition.kind === kind &&
        isFoundationPublished(display.definition),
    );
    return displays.length
      ? [
          {
            id: kind,
            title: KIND_TITLES[kind],
            content: (
              <>
                {displays.map((display) => (
                  <ViewStage key={display.definition.id}>
                    <DataVisScaleView
                      display={display}
                      gamut={background.gamut}
                    />
                  </ViewStage>
                ))}
              </>
            ),
          },
        ]
      : [];
  });
  return (
    <ViewModePage
      id="colors"
      header={header}
      title={title}
      description={description}
      subNav={subNav}
      empty={
        sections.length ? undefined : "No published data visualization scales."
      }
      sections={sections}
    />
  );
}

function DataVisScaleView({
  display,
  gamut,
}: {
  display: DataVisDisplay;
  gamut: Parameters<typeof textOnColor>[1];
}) {
  const name = display.definition.name;
  if (display.status === "error")
    return (
      <div className="fvRamp">
        <RampHead name={name} count={0} />
        <p role="alert">{display.error}</p>
      </div>
    );
  const observations = display.observations;
  if (display.definition.kind === "categorical") {
    const example = categoricalExample(observations.length).donut;
    const largest = Math.max(...example.map((record) => record.metric1), 0);
    return (
      <div className="fvRamp" id={rampAnchor(display.definition.id)}>
        <RampHead name={name} count={observations.length} />
        <div className="fvTiles">
          {observations.map((entry, index) => (
            <div className="fvTile" key={entry.id}>
              <div
                className="fvTileSwatch"
                style={{ background: entry.value }}
              />
              <span>{`${index + 1}. ${entry.label}`}</span>
              <code className="fvCode fvMuted">{displayHex(entry.value)}</code>
            </div>
          ))}
        </div>
        <h3>In a chart</h3>
        <div className="fvBars">
          {observations.map((entry, index) => (
            <div className="fvBarRow" key={entry.id}>
              <span>{entry.label}</span>
              <div
                className="fvBar"
                style={{
                  background: entry.value,
                  width: `${largest ? (example[index].metric1 / largest) * 100 : 0}%`,
                }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="fvRamp" id={rampAnchor(display.definition.id)}>
      <RampHead name={name} count={observations.length} />
      <RampStrip
        count={observations.length}
        columns={rampColumns(observations.length)}
      >
        {observations.map((entry) => (
          <div
            key={entry.id}
            className="fvSwatch"
            data-static
            style={{
              background: entry.value,
              color: textOnColor(entry.value, gamut),
            }}
            title={`${entry.label} · ${displayHex(entry.value)}`}
          >
            <span>{entry.label}</span>
          </div>
        ))}
      </RampStrip>
    </div>
  );
}
