// Copyright 2026 Adobe. All rights reserved.
// Filter-aware visual galleries for Colors, Sizes & space, and Typography.
import { useMemo, useState } from "react";
import { Choice } from "./Choice";
import { Cell } from "./Sheet";
import { oneOf, usePersisted } from "./usePersisted";
import s from "../site.module.css";
import type { TokenEntry } from "../types";
import {
  colorGallery,
  fontWeightToCss,
  pxOf,
  sizeGallery,
  typeGallery,
} from "../utils/tokens";
import g from "./TokenGalleries.module.css";

interface GalleryProps {
  tokens: readonly TokenEntry[];
  current: string;
  onPick: (name: string, neighbors: readonly string[]) => void;
  onClearFilters?: () => void;
  hasFilter?: boolean;
}

const namesOf = (list: readonly TokenEntry[]) =>
  list.map((entry) => entry.name);

function EmptyGallery({
  kind,
  onClearFilters,
}: {
  kind: string;
  onClearFilters?: () => void;
}) {
  return (
    <div className={g.band}>
      <p className={s.note}>No {kind} tokens match the active filters.</p>
      {onClearFilters ? (
        <div>
          <swc-button
            size="s"
            variant="secondary"
            fill-style="outline"
            onClick={onClearFilters}
          >
            Clear filters
          </swc-button>
        </div>
      ) : null}
    </div>
  );
}

export function ColorsGallery({
  tokens,
  current,
  onPick,
  onClearFilters,
}: GalleryProps) {
  const data = useMemo(() => colorGallery(tokens), [tokens]);
  const total =
    data.layers.length +
    data.semanticSingles.length +
    data.semanticRamps.reduce((n, r) => n + r.steps.length, 0) +
    data.adaptiveRamps.reduce((n, r) => n + r.steps.length, 0) +
    data.staticRamps.reduce((n, r) => n + r.steps.length, 0);

  return (
    <Cell className={g.gallery} as="section" label="Color ramps" order={1}>
      <h2 className={s.cellTitle}>
        Colors{" "}
        <span className={s.count}>
          {total} shown · light above dark, static over checkerboard
        </span>
      </h2>
      {total === 0 ? (
        <EmptyGallery kind="color" onClearFilters={onClearFilters} />
      ) : (
        <>
          {data.layers.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Background layers</h3>
                <span className={s.tag}>5 elevation surfaces</span>
              </div>
              <div className={g.layerGrid}>
                {data.layers.map((step) => (
                  <button
                    key={step.name}
                    type="button"
                    className={g.layerCard}
                    aria-pressed={step.name === current}
                    onClick={() => onPick(step.name, namesOf(data.layers))}
                  >
                    <span className={g.layerSwatch} aria-hidden="true">
                      <span style={{ background: step.modes.light?.value }} />
                      <span style={{ background: step.modes.dark?.value }} />
                    </span>
                    <span className={`${s.mono} ${g.rampName}`}>
                      {step.name
                        .replace(/^background-/, "")
                        .replace(/-color$/, "")}
                    </span>
                    <span className={s.tag}>
                      {step.modes.light?.hex} · {step.modes.dark?.hex}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {data.semanticRamps.length > 0 || data.semanticSingles.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Semantic roles</h3>
                <span className={s.tag}>
                  Use these before raw palette steps
                </span>
              </div>
              <div className={g.ramps}>
                {data.semanticRamps.map((family) => {
                  const neighbors = namesOf(family.steps);
                  return (
                    <div key={family.family} className={g.ramp}>
                      <span className={`${s.mono} ${g.rampName}`}>
                        {family.family}
                      </span>
                      <div className={g.rampSteps}>
                        {family.steps.map((step) => (
                          <button
                            key={step.name}
                            type="button"
                            className={g.chip}
                            aria-pressed={step.name === current}
                            aria-label={`${step.name}: light ${step.modes.light?.hex ?? step.modes.light?.value}, dark ${step.modes.dark?.hex ?? step.modes.dark?.value}`}
                            title={step.name}
                            onClick={() => onPick(step.name, neighbors)}
                          >
                            <span
                              style={{ background: step.modes.light?.value }}
                            />
                            <span
                              style={{ background: step.modes.dark?.value }}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              {data.semanticSingles.length > 0 ? (
                <div className={g.singles}>
                  {data.semanticSingles.map((step) => (
                    <button
                      key={step.name}
                      type="button"
                      className={g.layerCard}
                      aria-pressed={step.name === current}
                      onClick={() =>
                        onPick(step.name, namesOf(data.semanticSingles))
                      }
                    >
                      <span className={`${s.mono} ${g.rampName}`}>
                        <span
                          className={s.swatch}
                          style={{
                            background:
                              step.modes.light?.value ?? step.modes.any?.value,
                          }}
                          aria-hidden="true"
                        />
                        {step.name}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {data.adaptiveRamps.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Adaptive palette</h3>
                <span className={s.tag}>
                  {data.adaptiveRamps.length} families · internal building
                  blocks
                </span>
              </div>
              <div className={g.ramps}>
                {data.adaptiveRamps.map((family) => {
                  const neighbors = namesOf(family.steps);
                  return (
                    <div key={family.family} className={g.ramp}>
                      <span className={`${s.mono} ${g.rampName}`}>
                        {family.family}
                      </span>
                      <div className={g.rampSteps}>
                        {family.steps.map((step) => (
                          <button
                            key={step.name}
                            type="button"
                            className={g.chip}
                            aria-pressed={step.name === current}
                            aria-label={`${step.name}: light ${step.modes.light?.hex ?? step.modes.light?.value}, dark ${step.modes.dark?.hex ?? step.modes.dark?.value}`}
                            title={step.name}
                            onClick={() => onPick(step.name, neighbors)}
                          >
                            <span
                              style={{ background: step.modes.light?.value }}
                            />
                            <span
                              style={{ background: step.modes.dark?.value }}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {data.staticRamps.length > 0 ? (
            <div className={g.band} data-site-static-ramps="">
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Static and transparent palette</h3>
                <span className={s.tag}>
                  {data.staticRamps.length} families · same value in light and
                  dark
                </span>
              </div>
              <div className={g.ramps}>
                {data.staticRamps.map((family) => {
                  const neighbors = namesOf(family.steps);
                  return (
                    <div key={family.family} className={g.ramp}>
                      <span className={`${s.mono} ${g.rampName}`}>
                        {family.family}
                      </span>
                      <div className={g.rampSteps}>
                        {family.steps.map((step) => {
                          const mv =
                            step.modes.any ??
                            step.modes.light ??
                            step.modes.dark;
                          const val = mv?.value ?? "";
                          const labelVal = mv?.hex ?? val;
                          return (
                            <button
                              key={step.name}
                              type="button"
                              className={`${g.chip} ${g.chipSingle}`}
                              aria-pressed={step.name === current}
                              aria-label={`${step.name}: ${labelVal}, same in light and dark`}
                              title={step.name}
                              onClick={() => onPick(step.name, neighbors)}
                            >
                              <span style={{ background: val }} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
    </Cell>
  );
}

export function SizesGallery({
  tokens,
  current,
  onPick,
  onClearFilters,
  hasFilter,
}: GalleryProps) {
  const data = useMemo(
    () => sizeGallery(tokens, Boolean(hasFilter)),
    [tokens, hasFilter],
  );
  const total =
    data.radii.length +
    data.strokes.length +
    data.icons.length +
    data.spacing.length +
    data.heights.length +
    data.widths.length;
  const pct = (px: number, max: number) =>
    `${Math.max(1, Math.min(100, (Math.abs(px) / Math.max(1, max)) * 100)).toFixed(2)}%`;
  const maxHeightPx = Math.max(
    64,
    ...data.heights.map((t) =>
      Math.abs(pxOf((t.modes.desktop ?? t.modes.any)?.value) ?? 0),
    ),
  );

  return (
    <Cell className={g.gallery} as="section" label="Sizes to scale" order={1}>
      <h2 className={s.cellTitle}>
        Sizes and space{" "}
        <span className={s.count}>
          {total} tokens · shapes drawn accurately, wide sizes proportional
        </span>
      </h2>
      {total === 0 ? (
        <EmptyGallery kind="dimension" onClearFilters={onClearFilters} />
      ) : (
        <>
          {data.radii.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Corner radii</h3>
                <span className={s.tag}>{data.radii.length} tokens</span>
              </div>
              <div className={g.tileGrid}>
                {data.radii.map((step) => {
                  const val =
                    (step.modes.desktop ?? step.modes.any)?.value ?? "0px";
                  return (
                    <button
                      key={step.name}
                      type="button"
                      className={g.tile}
                      aria-pressed={step.name === current}
                      onClick={() => onPick(step.name, namesOf(data.radii))}
                    >
                      <span
                        className={g.radiusVisual}
                        style={{ borderRadius: val === "0.5" ? "9999px" : val }}
                        aria-hidden="true"
                      />
                      <span className={`${s.mono} ${g.rampName}`}>
                        {step.name}
                      </span>
                      <span className={s.tag}>
                        {val === "0.5" ? "50% pill" : val}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {data.strokes.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Border and stroke widths</h3>
                <span className={s.tag}>
                  {data.strokes.length} tokens · 1 px to 1 px
                </span>
              </div>
              <div className={g.tileGrid}>
                {data.strokes.map((step) => {
                  const val =
                    (step.modes.desktop ?? step.modes.any)?.value ?? "1px";
                  const px = Math.max(1, pxOf(val) ?? 1);
                  return (
                    <button
                      key={step.name}
                      type="button"
                      className={g.tile}
                      aria-pressed={step.name === current}
                      onClick={() => onPick(step.name, namesOf(data.strokes))}
                    >
                      <span
                        className={g.strokeVisual}
                        style={{ blockSize: `${px}px` }}
                        aria-hidden="true"
                      />
                      <span className={`${s.mono} ${g.rampName}`}>
                        {step.name}
                      </span>
                      <span className={s.tag}>{val}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {data.icons.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Icon sizes</h3>
                <span className={s.tag}>{data.icons.length} tokens</span>
              </div>
              <div className={g.tileGrid}>
                {data.icons.map((step) => {
                  const desktop =
                    pxOf((step.modes.desktop ?? step.modes.any)?.value) ?? 16;
                  const mobile = pxOf(step.modes.mobile?.value);
                  return (
                    <button
                      key={step.name}
                      type="button"
                      className={g.tile}
                      aria-pressed={step.name === current}
                      onClick={() => onPick(step.name, namesOf(data.icons))}
                    >
                      <span
                        className={g.iconVisual}
                        style={{
                          inlineSize: `${Math.min(48, desktop)}px`,
                          blockSize: `${Math.min(48, desktop)}px`,
                        }}
                        aria-hidden="true"
                      />
                      <span className={`${s.mono} ${g.rampName}`}>
                        {step.name}
                      </span>
                      <span className={s.tag}>
                        {desktop}px
                        {mobile !== undefined && mobile !== desktop
                          ? ` · ${mobile}px mobile`
                          : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {data.spacing.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Spacing, gaps, and padding</h3>
                <span className={s.tag}>{data.spacing.length} tokens</span>
              </div>
              <ul className={g.sizeList}>
                {data.spacing.map((step) => {
                  const desktop =
                    pxOf((step.modes.desktop ?? step.modes.any)?.value) ?? 0;
                  const mobile = pxOf(step.modes.mobile?.value);
                  return (
                    <li key={step.name}>
                      <button
                        type="button"
                        className={g.sizeRow}
                        aria-pressed={step.name === current}
                        onClick={() => onPick(step.name, namesOf(data.spacing))}
                      >
                        <span className={`${s.mono} ${g.rampName}`}>
                          {step.name}
                        </span>
                        <span className={g.barTrack} aria-hidden="true">
                          <span
                            className={g.bar}
                            style={{
                              inlineSize: `${Math.max(1, Math.min(180, Math.abs(desktop)))}px`,
                            }}
                          />
                          {mobile !== undefined && mobile !== desktop ? (
                            <span
                              className={`${g.bar} ${g.barMobile}`}
                              style={{
                                inlineSize: `${Math.max(1, Math.min(180, Math.abs(mobile)))}px`,
                              }}
                            />
                          ) : null}
                        </span>
                        <span className={s.value}>
                          {desktop}px
                          {mobile !== undefined && mobile !== desktop
                            ? ` · ${mobile}px`
                            : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {data.heights.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Control heights</h3>
                <span className={s.tag}>
                  {data.heights.length} tokens · desktop above mobile
                </span>
              </div>
              <ul className={g.sizeList}>
                {data.heights.map((step) => {
                  const desktop =
                    pxOf((step.modes.desktop ?? step.modes.any)?.value) ?? 0;
                  const mobile = pxOf(step.modes.mobile?.value);
                  return (
                    <li key={step.name}>
                      <button
                        type="button"
                        className={g.sizeRow}
                        aria-pressed={step.name === current}
                        onClick={() => onPick(step.name, namesOf(data.heights))}
                      >
                        <span className={`${s.mono} ${g.rampName}`}>
                          {step.name}
                        </span>
                        <span className={g.barTrack} aria-hidden="true">
                          <span
                            className={g.bar}
                            style={{ inlineSize: pct(desktop, maxHeightPx) }}
                          />
                          {mobile !== undefined ? (
                            <span
                              className={`${g.bar} ${g.barMobile}`}
                              style={{ inlineSize: pct(mobile, maxHeightPx) }}
                            />
                          ) : null}
                        </span>
                        <span className={s.value}>
                          {desktop}px
                          {mobile !== undefined && mobile !== desktop
                            ? ` · ${mobile}px`
                            : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {data.widths.length > 0 ? (
            <div className={g.band} data-site-width-scale="">
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>
                  Container widths and large sizes
                </h3>
                <span className={s.tag}>
                  {data.widths.length} tokens · proportional scale to{" "}
                  {data.maxWidthPx}px
                </span>
              </div>
              <div className={g.rulerHead} aria-hidden="true">
                <span>Token</span>
                <span className={g.rulerTicks}>
                  <span>0</span>
                  <span>{Math.round(data.maxWidthPx * 0.25)}</span>
                  <span>{Math.round(data.maxWidthPx * 0.5)}</span>
                  <span>{Math.round(data.maxWidthPx * 0.75)}</span>
                  <span>{data.maxWidthPx}px</span>
                </span>
                <span>Value</span>
              </div>
              <ul className={g.sizeList}>
                {data.widths.map((step) => {
                  const desktop =
                    pxOf((step.modes.desktop ?? step.modes.any)?.value) ?? 0;
                  const mobile = pxOf(step.modes.mobile?.value);
                  return (
                    <li key={step.name}>
                      <button
                        type="button"
                        className={g.sizeRow}
                        data-site-size-token={step.name}
                        aria-pressed={step.name === current}
                        onClick={() => onPick(step.name, namesOf(data.widths))}
                      >
                        <span className={`${s.mono} ${g.rampName}`}>
                          {step.name}
                        </span>
                        <span className={g.barTrack} aria-hidden="true">
                          <span
                            className={g.bar}
                            data-site-size-bar={step.name}
                            style={{
                              inlineSize: pct(desktop, data.maxWidthPx),
                            }}
                          />
                          {mobile !== undefined && mobile !== desktop ? (
                            <span
                              className={`${g.bar} ${g.barMobile}`}
                              style={{
                                inlineSize: pct(mobile, data.maxWidthPx),
                              }}
                            />
                          ) : null}
                        </span>
                        <span className={s.value}>
                          {desktop}px
                          {mobile !== undefined && mobile !== desktop
                            ? ` · ${mobile}px`
                            : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </Cell>
  );
}

export function TypographyGallery({
  tokens,
  current,
  onPick,
  onClearFilters,
}: GalleryProps) {
  const [scale, setScale] = usePersisted<"desktop" | "mobile">(
    "scale",
    "desktop",
    oneOf<"desktop" | "mobile">(["desktop", "mobile"]),
  );
  const [script, setScript] = useState<"latin" | "cjk">("latin");
  const data = useMemo(() => typeGallery(tokens), [tokens]);
  const total =
    data.scale.length +
    data.composites.length +
    data.roles.reduce((n, r) => n + r.latin.length + r.cjk.length, 0) +
    data.weightsAndLines.length;

  return (
    <Cell
      className={g.gallery}
      as="section"
      label="Typography gallery"
      order={1}
    >
      <h2 className={s.cellTitle}>
        Typography{" "}
        <span className={s.count}>
          {total} tokens · live Adobe Clean Spectrum VF
        </span>
      </h2>
      <div className={g.typeControls}>
        <Choice<"desktop" | "mobile">
          legend="Scale"
          value={scale}
          options={[
            { value: "desktop", label: "Desktop" },
            { value: "mobile", label: "Mobile" },
          ]}
          onChange={setScale}
        />
        <Choice<"latin" | "cjk">
          legend="Script"
          value={script}
          options={[
            { value: "latin", label: "Latin" },
            { value: "cjk", label: "CJK" },
          ]}
          onChange={setScript}
        />
      </div>
      {total === 0 ? (
        <EmptyGallery kind="typography" onClearFilters={onClearFilters} />
      ) : (
        <>
          {data.scale.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Font size scale</h3>
                <span className={s.tag}>{data.scale.length} steps</span>
              </div>
              <ul className={g.typeList}>
                {data.scale.map((step) => {
                  const val =
                    (step.modes[scale] ?? step.modes.desktop ?? step.modes.any)
                      ?.value ?? "14px";
                  return (
                    <li key={step.name}>
                      <button
                        type="button"
                        className={g.typeRow}
                        data-site-type-token={step.name}
                        aria-pressed={step.name === current}
                        onClick={() => onPick(step.name, namesOf(data.scale))}
                      >
                        <span className={g.typeRowHead}>
                          <span className={`${s.mono} ${g.rampName}`}>
                            {step.name}
                          </span>
                          <span className={s.tag}>{val}</span>
                        </span>
                        <span
                          className={g.typeSample}
                          style={{ fontSize: val }}
                        >
                          Design tokens keep type consistent across every
                          screen.
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {data.composites.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>Composite component styles</h3>
                <span className={s.tag}>
                  {data.composites.length} ready-to-use type styles
                </span>
              </div>
              <ul className={g.typeList}>
                {data.composites.map((step) => {
                  const mv =
                    step.modes[scale] ?? step.modes.desktop ?? step.modes.any;
                  const ts = mv?.typeStyle;
                  return (
                    <li key={step.name}>
                      <button
                        type="button"
                        className={g.typeRow}
                        data-site-type-token={step.name}
                        aria-pressed={step.name === current}
                        onClick={() =>
                          onPick(step.name, namesOf(data.composites))
                        }
                      >
                        <span className={g.typeRowHead}>
                          <span className={`${s.mono} ${g.rampName}`}>
                            {step.name}
                          </span>
                          <span className={s.tag}>
                            {ts
                              ? `${ts.fontSize.value}, ${ts.lineHeight.value} line height, ${ts.fontWeight.value}`
                              : mv?.value}
                          </span>
                        </span>
                        <span
                          className={g.typeSample}
                          style={{
                            fontSize: ts?.fontSize.value,
                            fontWeight: fontWeightToCss(ts?.fontWeight.value),
                            lineHeight: ts?.lineHeight.value,
                          }}
                        >
                          Primary button and form label text
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {data.roles.map((group) => {
            const list = script === "cjk" ? group.cjk : group.latin;
            if (list.length === 0) return null;
            const neighbors = namesOf(list);
            return (
              <div key={group.role} className={g.band}>
                <div className={g.bandHead}>
                  <h3 className={g.bandTitle}>
                    {group.role} {script === "cjk" ? "(CJK)" : ""}
                  </h3>
                  <span className={s.tag}>{list.length} sizes</span>
                </div>
                <ul className={g.typeList}>
                  {list.map((step) => {
                    const val =
                      (
                        step.modes[scale] ??
                        step.modes.desktop ??
                        step.modes.any
                      )?.value ?? "14px";
                    return (
                      <li key={step.name}>
                        <button
                          type="button"
                          className={g.typeRow}
                          aria-pressed={step.name === current}
                          onClick={() => onPick(step.name, neighbors)}
                        >
                          <span className={g.typeRowHead}>
                            <span className={`${s.mono} ${g.rampName}`}>
                              {step.name}
                            </span>
                            <span className={s.tag}>{val}</span>
                          </span>
                          <span
                            className={g.typeSample}
                            style={{ fontSize: val }}
                          >
                            {script === "cjk"
                              ? "スペクトラム デザイン トークン"
                              : `${group.role} specimen`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          {data.weightsAndLines.length > 0 ? (
            <div className={g.band}>
              <div className={g.bandHead}>
                <h3 className={g.bandTitle}>
                  Weights, families, and line heights
                </h3>
                <span className={s.tag}>
                  {data.weightsAndLines.length} tokens
                </span>
              </div>
              <div className={g.singles}>
                {data.weightsAndLines.map((step) => {
                  const val =
                    (step.modes[scale] ?? step.modes.desktop ?? step.modes.any)
                      ?.value ?? "";
                  return (
                    <button
                      key={step.name}
                      type="button"
                      className={g.layerCard}
                      aria-pressed={step.name === current}
                      onClick={() =>
                        onPick(step.name, namesOf(data.weightsAndLines))
                      }
                    >
                      <span className={`${s.mono} ${g.rampName}`}>
                        {step.name}
                      </span>
                      <span className={s.tag}>{val}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
    </Cell>
  );
}
