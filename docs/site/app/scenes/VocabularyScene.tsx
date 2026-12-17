// Copyright 2026 Adobe. All rights reserved.
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { InfoTip } from "../components/InfoTip";
import { Defs, U, hatch } from "../components/marks";
import { Schedule, type ScheduleColumn } from "../components/Schedule";
import { Caption, Cell } from "../components/Sheet";
import { useStepShortcut } from "../components/useStepShortcut";
import { useWidth } from "../components/useWidth";
import { loadComponents, loadTokens, loadVocabulary, useLoaded } from "../data";
import type { Navigate, SiteLocation } from "../location";
import { useOverlays } from "../overlays/OverlayContext";
import {
  ResponsivePopover,
  type PopoverCloseSource,
} from "../overlays/ResponsivePopover";
import s from "../site.module.css";
import {
  matchingComponentsForTerm,
  matchingTokensForTerm,
} from "../search/preview";
import type { VocabularyFile, VocabularyTerm } from "../types";
import { compactModeLabel } from "../utils/tokens";
import v from "./VocabularyScene.module.css";

type VocabLocation = Extract<SiteLocation, { scene: "vocab" }>;

interface VocabularySceneProps {
  location: VocabLocation;
  navigate: Navigate;
}

const DEFAULT_FILE = "anatomy-terms";
const CORE_FILES = [
  "anatomy-terms",
  "categories",
  "components",
  "glossary",
  "navigation-terms",
  "platforms",
  "scale-values",
  "sizes",
  "states",
  "token-terminology",
  "variants",
] as const;

const CORE_SET = new Set<string>(CORE_FILES);
const PEEK_CAP = 12;

interface ActivePeek {
  term: VocabularyTerm;
  anchor: { getBoundingClientRect: () => DOMRect };
  triggerEl: HTMLButtonElement;
}

function humanizeFile(file: string): string {
  const words = file.replace(/-/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : file;
}

function matchesTermFilter(term: VocabularyTerm, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    term.id,
    term.label,
    term.description,
    term.definition,
    ...(term.aliases ?? []),
  ].some((part) => (part ? part.toLowerCase().includes(q) : false));
}

function hasDrawing(file: string): file is "sizes" | "scale-values" | "states" {
  return file === "sizes" || file === "scale-values" || file === "states";
}

export default function VocabularyScene({
  location,
  navigate,
}: VocabularySceneProps) {
  const vocabulary = useLoaded(loadVocabulary);

  if (!vocabulary) {
    return (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading vocabulary" />
      </div>
    );
  }

  return (
    <VocabularySheet
      vocabulary={vocabulary}
      location={location}
      navigate={navigate}
    />
  );
}

function VocabularySheet({
  vocabulary,
  location,
  navigate,
}: VocabularySceneProps & {
  vocabulary: VocabularyFile[];
}) {
  const { openComponentPreview, openTokenPopover } = useOverlays();
  const rootRef = useRef<HTMLDivElement>(null);
  const scheduleWrapRef = useRef<HTMLDivElement>(null);
  const filterId = useId();

  const byFile = useMemo(
    () => new Map(vocabulary.map((item) => [item.file, item])),
    [vocabulary],
  );
  const coreFiles = useMemo(
    () =>
      CORE_FILES.map((slug) => byFile.get(slug)).filter(
        (item): item is VocabularyFile => Boolean(item),
      ),
    [byFile],
  );
  const moreFiles = useMemo(
    () =>
      vocabulary
        .filter((item) => !CORE_SET.has(item.file))
        .sort((a, b) => a.file.localeCompare(b.file)),
    [vocabulary],
  );
  const orderedFiles = useMemo(
    () => [...coreFiles, ...moreFiles],
    [coreFiles, moreFiles],
  );
  const totalTerms = useMemo(
    () => vocabulary.reduce((sum, item) => sum + item.values.length, 0),
    [vocabulary],
  );

  const activeFile =
    byFile.get(location.file ?? "") ??
    byFile.get(DEFAULT_FILE) ??
    vocabulary[0];
  const activeIsMore = !CORE_SET.has(activeFile.file);
  const selectedTerm = useMemo(
    () =>
      location.term && activeFile.values.some((t) => t.id === location.term)
        ? location.term
        : undefined,
    [location.term, activeFile],
  );

  const [morePref, setMorePref] = useState<{
    open: boolean;
    closedForFile: string | null;
  }>({
    open: activeIsMore,
    closedForFile: null,
  });
  const moreOpen =
    morePref.open ||
    (activeIsMore && morePref.closedForFile !== activeFile.file);

  const [filterState, setFilterState] = useState<{
    file: string;
    query: string;
  }>({ file: activeFile.file, query: "" });
  const filterQuery =
    filterState.file === activeFile.file ? filterState.query : "";
  const setFilterQuery = (query: string) =>
    setFilterState({ file: activeFile.file, query });

  const [peekState, setPeekState] = useState<{
    file: string;
    peek: ActivePeek;
  } | null>(null);
  const activePeek =
    peekState && peekState.file === activeFile.file ? peekState.peek : null;
  const lastDismissedRef = useRef<{ termId: string; at: number } | null>(null);

  const closePeek = useCallback(
    (source?: "escape" | "outside" | "programmatic") => {
      setPeekState((current) => {
        if (source === "outside" && current) {
          lastDismissedRef.current = {
            termId: current.peek.term.id,
            at: performance.now(),
          };
        } else {
          lastDismissedRef.current = null;
        }
        return null;
      });
    },
    [],
  );

  const openPeek = useCallback(
    (term: VocabularyTerm, triggerEl: HTMLButtonElement) => {
      const last = lastDismissedRef.current;
      if (
        last &&
        performance.now() - last.at < 250 &&
        last.termId === term.id
      ) {
        lastDismissedRef.current = null;
        return;
      }
      lastDismissedRef.current = null;
      setPeekState((current) => {
        if (
          current &&
          current.file === activeFile.file &&
          current.peek.term.id === term.id
        )
          return null;
        return {
          file: activeFile.file,
          peek: {
            term,
            anchor: {
              getBoundingClientRect: () => triggerEl.getBoundingClientRect(),
            },
            triggerEl,
          },
        };
      });
    },
    [activeFile.file],
  );

  const selectFile = useCallback(
    (file: string, replace = false) => {
      closePeek("programmatic");
      navigate({ scene: "vocab", file }, { replace });
    },
    [closePeek, navigate],
  );

  const selectTerm = useCallback(
    (termId: string) => {
      const nextTerm = selectedTerm === termId ? undefined : termId;
      navigate(
        { scene: "vocab", file: activeFile.file, term: nextTerm },
        { replace: true },
      );
    },
    [activeFile.file, navigate, selectedTerm],
  );

  const stepFile = useCallback(
    (delta: number) => {
      if (orderedFiles.length === 0) return;
      const index = orderedFiles.findIndex(
        (item) => item.file === activeFile.file,
      );
      const next =
        orderedFiles[
          (Math.max(index, 0) + delta + orderedFiles.length) %
            orderedFiles.length
        ];
      if (next) {
        if (!CORE_SET.has(next.file))
          setMorePref({ open: true, closedForFile: null });
        selectFile(next.file, true);
      }
    },
    [activeFile.file, orderedFiles, selectFile],
  );

  useStepShortcut(rootRef, stepFile);

  // Deep-linked term: scroll the selected row into view.
  useEffect(() => {
    if (!selectedTerm) return;
    const frame = window.requestAnimationFrame(() => {
      const row = scheduleWrapRef.current?.querySelector<HTMLTableRowElement>(
        'tr[aria-current="true"]',
      );
      row?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeFile.file, selectedTerm]);

  const onIndexKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const visible = moreOpen ? orderedFiles : coreFiles;
    const index = visible.findIndex((item) => item.file === activeFile.file);
    const moveTo = (nextIndex: number) => {
      const clamped = Math.min(visible.length - 1, Math.max(0, nextIndex));
      const target = visible[clamped];
      if (!target) return;
      event.preventDefault();
      selectFile(target.file, true);
      const btn = rootRef.current?.querySelector<HTMLButtonElement>(
        `button[data-vocab-file="${CSS.escape(target.file)}"]`,
      );
      btn?.focus();
    };
    if (event.key === "ArrowDown") moveTo(index + 1);
    else if (event.key === "ArrowUp") moveTo(index - 1);
    else if (event.key === "Home") moveTo(0);
    else if (event.key === "End") moveTo(visible.length - 1);
  };

  const filteredTerms = useMemo(
    () =>
      activeFile.values.filter((term) => matchesTermFilter(term, filterQuery)),
    [activeFile, filterQuery],
  );

  const fileName = humanizeFile(activeFile.file);
  const isGlossary = activeFile.file === "glossary";
  const drawingFile = hasDrawing(activeFile.file) ? activeFile.file : null;

  const columns = useMemo<readonly ScheduleColumn<VocabularyTerm>[]>(
    () => [
      {
        key: "id",
        label: "ID",
        kind: "id",
        render: (row) => row.id,
      },
      {
        key: "label",
        label: "Label",
        render: (row) =>
          row.label ?? (
            <span className={v.muted} aria-label="None">
              –
            </span>
          ),
      },
      {
        key: "description",
        label: isGlossary ? "Definition" : "Description",
        kind: "prose",
        render: (row) => {
          const text = isGlossary
            ? (row.definition ?? row.description)
            : (row.description ?? row.definition);
          return text ? (
            text
          ) : (
            <span className={v.muted} aria-label="None">
              –
            </span>
          );
        },
      },
      {
        key: "aliases",
        label: "Aliases",
        info: "vocab.aliases",
        render: (row) =>
          row.aliases && row.aliases.length > 0 ? (
            <ul
              className={v.aliasList}
              aria-label={`Aliases for ${row.label ?? row.id}`}
            >
              {row.aliases.map((alias) => (
                <li key={alias}>
                  <swc-badge size="s" variant="neutral" subtle>
                    <span className={s.mono}>{alias}</span>
                  </swc-badge>
                </li>
              ))}
            </ul>
          ) : (
            <span className={v.muted} aria-label="None">
              –
            </span>
          ),
      },
      {
        key: "usedBy",
        label: "Used by",
        kind: "num",
        render: (row) => {
          const compCount = row.counts?.components ?? 0;
          const tokCount = row.counts?.tokens ?? 0;
          const total = compCount + tokCount;
          if (total === 0) return <span className={v.muted}>0</span>;
          const isOpen = activePeek?.term.id === row.id;
          return (
            <button
              type="button"
              className={`${s.textButton} ${v.usedByBtn}`}
              aria-expanded={isOpen}
              aria-label={`${total.toLocaleString("en-US")} uses for ${row.label ?? row.id}: ${compCount} components, ${tokCount} tokens`}
              data-site-vocab-usedby={row.id}
              onClick={(event) => openPeek(row, event.currentTarget)}
            >
              {total.toLocaleString("en-US")}
            </button>
          );
        },
      },
    ],
    [activePeek?.term.id, isGlossary, openPeek],
  );

  const termCountLabel = `${activeFile.values.length.toLocaleString("en-US")} ${activeFile.values.length === 1 ? "term" : "terms"} · ${activeFile.file}.json`;

  return (
    <div ref={rootRef} className={v.sheet} data-site-vocab={activeFile.file}>
      <Cell className={s.sectionHead} order={0}>
        <div className={v.sheetTitleGroup}>
          <h1 className={s.sectionTitle}>Vocabulary</h1>
          <InfoTip id="vocab.index" label="Vocabularies" size="s" />
        </div>
        <p className={s.sectionMeta}>
          {totalTerms.toLocaleString("en-US")} terms · {vocabulary.length} files
        </p>
      </Cell>

      <div className={v.layout}>
        <Cell as="aside" className={v.indexCell} label="Vocabularies" order={1}>
          <nav
            className={v.indexSticky}
            aria-label="Vocabularies"
            data-scroll-fade="y"
            onKeyDown={onIndexKeyDown}
          >
            <h2 className={v.indexHeading}>Core vocabularies</h2>
            <ul className={v.indexList}>
              {coreFiles.map((item) => (
                <li key={item.file}>
                  <button
                    type="button"
                    className={v.indexItem}
                    data-vocab-file={item.file}
                    aria-current={
                      item.file === activeFile.file ? "page" : undefined
                    }
                    onClick={() => selectFile(item.file)}
                  >
                    <span className={v.indexName}>
                      {humanizeFile(item.file)}
                    </span>
                    <span className={v.indexCount}>{item.values.length}</span>
                  </button>
                </li>
              ))}
            </ul>

            <details
              className={v.moreDetails}
              open={moreOpen}
              onToggle={(event) => {
                const isOpen = event.currentTarget.open;
                setMorePref({
                  open: isOpen,
                  closedForFile: isOpen ? null : activeFile.file,
                });
              }}
            >
              <summary className={v.moreSummary}>
                <span>{moreFiles.length} more vocabularies</span>
                <svg
                  className={v.moreChevron}
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M4.25 2.5L7.75 6L4.25 9.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </summary>
              <div className={v.moreListWrap}>
                <ul className={v.indexList}>
                  {moreFiles.map((item) => (
                    <li key={item.file}>
                      <button
                        type="button"
                        className={v.indexItem}
                        data-vocab-file={item.file}
                        aria-current={
                          item.file === activeFile.file ? "page" : undefined
                        }
                        onClick={() => selectFile(item.file)}
                      >
                        <span className={v.indexName}>
                          {humanizeFile(item.file)}
                        </span>
                        <span className={v.indexCount}>
                          {item.values.length}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </nav>
        </Cell>

        <div className={v.content}>
          <Cell className={v.headCell} order={2}>
            <div className={v.fileHeadRow}>
              <div className={v.fileTitleGroup}>
                <h2 className={v.fileTitle}>{fileName}</h2>
                <InfoTip
                  explainer={{
                    title: fileName,
                    body: activeFile.description,
                    source: `packages/design-data/registry/${activeFile.file}.json`,
                  }}
                  label={fileName}
                  size="s"
                />
              </div>
              <p className={s.sectionMeta}>{termCountLabel}</p>
            </div>

            <div className={v.filterRow}>
              <div className={`${s.field} ${v.filterField}`}>
                <label className={s.fieldLabel} htmlFor={filterId}>
                  Filter terms
                </label>
                <input
                  id={filterId}
                  className={s.input}
                  type="search"
                  value={filterQuery}
                  placeholder="ID, label, description, or alias"
                  onChange={(event) => setFilterQuery(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
              {filterQuery.trim() ? (
                <p className={v.filterMeta}>
                  {filteredTerms.length.toLocaleString("en-US")} of{" "}
                  {activeFile.values.length.toLocaleString("en-US")} matching
                </p>
              ) : null}
            </div>
          </Cell>

          {drawingFile ? (
            <VocabularyDrawing
              file={drawingFile}
              values={activeFile.values}
              selectedTerm={selectedTerm}
              onSelectTerm={selectTerm}
            />
          ) : null}

          <Cell className={v.scheduleCell} order={drawingFile ? 4 : 3}>
            <div ref={scheduleWrapRef}>
              <Schedule
                key={activeFile.file}
                caption={`${fileName} terms`}
                captionHidden
                columns={columns}
                rows={filteredTerms}
                rowKey={(row) => row.id}
                limit={
                  selectedTerm ? Math.max(50, activeFile.values.length) : 50
                }
                selectedKey={selectedTerm}
                empty={
                  <div className={v.empty}>
                    <p className={s.note}>
                      No terms in {fileName} match “{filterQuery.trim()}”.
                    </p>
                    <button
                      type="button"
                      className={s.textButton}
                      onClick={() => setFilterQuery("")}
                    >
                      Clear filter
                    </button>
                  </div>
                }
              />
            </div>
          </Cell>
        </div>
      </div>

      {activePeek ? (
        <UsedByPopover
          key={activePeek.term.id}
          active={activePeek}
          onClose={closePeek}
          onPickComponent={(componentName) => {
            closePeek("programmatic");
            openComponentPreview({ componentName });
          }}
          onPickToken={(tokenName) => {
            const triggerEl = activePeek.triggerEl;
            closePeek("programmatic");
            openTokenPopover({ tokenName, anchor: triggerEl });
          }}
        />
      ) : null}
    </div>
  );
}

function VocabularyDrawing({
  file,
  values,
  selectedTerm,
  onSelectTerm,
}: {
  file: "sizes" | "scale-values" | "states";
  values: VocabularyTerm[];
  selectedTerm?: string;
  onSelectTerm: (id: string) => void;
}) {
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();
  const drawingId = useId().replace(/:/g, "");

  if (file === "sizes") {
    const count = values.length;
    const minWidth = Math.max(560, count * 56);
    const width = Math.max(minWidth, frameWidth);
    const padX = U * 1.25;
    const baselineY = U * 14;
    const labelY = baselineY + U * 2.5;
    const height = labelY + U * 2;
    const gap = U * 1.25;
    const usableW = width - padX * 2 - gap * Math.max(0, count - 1);
    const weights = values.map(
      (_, i) => 0.65 + (i / Math.max(1, count - 1)) * 0.7,
    );
    const weightSum = weights.reduce((a, b) => a + b, 0);
    const minH = U * 2;
    const maxH = U * 10.5;

    let cursorX = padX;
    const boxes = values.map((term, i) => {
      const boxW = (usableW * weights[i]) / weightSum;
      const boxH = minH + ((maxH - minH) * i) / Math.max(1, count - 1);
      const x = cursorX;
      const y = baselineY - boxH;
      cursorX += boxW + gap;
      return { term, x, y, w: boxW, h: boxH };
    });

    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    const captionMeta =
      values.length > 0
        ? `${values.length} steps from ${values[0].id} to ${values[values.length - 1].id}`
        : "0 steps";

    return (
      <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
        <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
          <svg
            className={v.svg}
            width={width}
            height={height}
            role="img"
            aria-label={`Size ladder showing ${captionMeta}`}
          >
            <Defs id={drawingId} />
            <line
              className={v.axisLine}
              x1={padX - U}
              y1={baselineY}
              x2={width - padX + U}
              y2={baselineY}
            />
            {first && last ? (
              <line
                className={v.guideLine}
                x1={first.x + first.w / 2}
                y1={first.y}
                x2={last.x + last.w / 2}
                y2={last.y}
              />
            ) : null}
            {boxes.map(({ term, x, y, w, h }) => {
              const selected = term.id === selectedTerm;
              return (
                <g
                  key={term.id}
                  className={v.svgTrigger}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  aria-label={`${term.label ?? term.id} (${term.id})`}
                  onClick={() => onSelectTerm(term.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectTerm(term.id);
                    }
                  }}
                >
                  <rect
                    className={`${v.box} ${selected ? v.boxSelected : ""}`}
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={2}
                  />
                  {selected ? (
                    <rect
                      className={s.hatch}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={2}
                      fill={hatch(drawingId)}
                      opacity={0.7}
                    />
                  ) : null}
                  <text
                    className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                    x={x + w / 2}
                    y={labelY}
                    textAnchor="middle"
                  >
                    {term.id}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <Caption title="Size ladder" meta={captionMeta} />
      </Cell>
    );
  }

  if (file === "scale-values") {
    const stops = values
      .map((term) => ({ term, num: Number(term.id) }))
      .filter((entry) => Number.isFinite(entry.num));
    const maxNum = stops.length
      ? Math.max(...stops.map((entry) => entry.num))
      : 1;
    const minNum = stops.length
      ? Math.min(...stops.map((entry) => entry.num))
      : 0;
    const width = Math.max(880, frameWidth);
    const padX = U * 3.5;
    const trackW = width - padX * 2;
    const axisY = U * 7.5;
    const height = U * 13.5;

    const xFor = (num: number) => padX + (num / maxNum) * trackW;
    const captionMeta =
      stops.length > 0
        ? `${stops.length} stops from ${minNum} to ${maxNum}`
        : "0 stops";

    return (
      <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
        <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
          <svg
            className={v.svg}
            width={width}
            height={height}
            role="img"
            aria-label={`Numeric scale ruler with ${captionMeta}`}
          >
            <Defs id={drawingId} />
            <line
              className={v.axisLine}
              x1={padX}
              y1={axisY}
              x2={width - padX}
              y2={axisY}
            />
            {stops.map(({ term, num }) => {
              const x = xFor(num);
              const selected = term.id === selectedTerm;
              const isFineOdd = num < 100 && num % 50 !== 0;
              const isMajor = num % 100 === 0;
              const tickTop = isFineOdd
                ? axisY - U * 2.5
                : isMajor
                  ? axisY - U * 2
                  : axisY - U * 1.25;
              const tickBottom = isFineOdd
                ? axisY + U * 1
                : isMajor
                  ? axisY + U * 2
                  : axisY + U * 1.75;
              const labelY = isFineOdd ? axisY - U * 3.5 : axisY + U * 4.25;
              return (
                <g
                  key={term.id}
                  className={v.svgTrigger}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  aria-label={`${term.label ?? term.id} (${term.id})`}
                  onClick={() => onSelectTerm(term.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectTerm(term.id);
                    }
                  }}
                >
                  <rect
                    x={x - U}
                    y={axisY - U * 4}
                    width={U * 2}
                    height={U * 8}
                    fill="transparent"
                  />
                  {selected ? (
                    <rect
                      className={s.hatch}
                      x={x - U}
                      y={tickTop}
                      width={U * 2}
                      height={tickBottom - tickTop}
                      fill={hatch(drawingId)}
                      opacity={0.7}
                    />
                  ) : null}
                  <line
                    className={`${v.tickLine} ${selected ? v.tickSelected : ""}`}
                    x1={x}
                    y1={tickTop}
                    x2={x}
                    y2={tickBottom}
                  />
                  <text
                    className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                    x={x}
                    y={labelY}
                    textAnchor="middle"
                  >
                    {term.id}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <Caption title="Scale ruler" meta={captionMeta} />
      </Cell>
    );
  }

  // States: a horizontal strip of labeled boxes in registry file order.
  const padX = U * 2;
  const gap = U;
  const boxH = U * 5;
  const boxY = U * 2;
  const idLabelY = boxY + boxH + U * 2.25;
  const height = idLabelY + U * 1.5;
  const baseWidths = values.map((term) =>
    Math.max(
      66,
      Math.max((term.label ?? term.id).length, term.id.length) * 7.2 + 20,
    ),
  );
  const intrinsicWidth =
    padX * 2 +
    baseWidths.reduce((a, b) => a + b, 0) +
    gap * Math.max(0, values.length - 1);
  const width = Math.max(intrinsicWidth, frameWidth);
  const extraPerBox =
    values.length > 0 && width > intrinsicWidth
      ? (width - intrinsicWidth) / values.length
      : 0;

  let xCursor = padX;
  const items = values.map((term, i) => {
    const w = baseWidths[i] + extraPerBox;
    const x = xCursor;
    xCursor += w + gap;
    return { term, x, w };
  });
  const captionMeta = `${values.length} states in file order`;

  return (
    <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
      <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
        <svg
          className={v.svg}
          width={width}
          height={height}
          role="img"
          aria-label={`Interaction states strip showing ${captionMeta}`}
        >
          <Defs id={drawingId} />
          <line
            className={v.axisLine}
            x1={padX}
            y1={boxY + boxH / 2}
            x2={width - padX}
            y2={boxY + boxH / 2}
          />
          {items.map(({ term, x, w }) => {
            const selected = term.id === selectedTerm;
            const isDisabled = term.id === "disabled";
            return (
              <g
                key={term.id}
                className={v.svgTrigger}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${term.label ?? term.id} (${term.id})`}
                onClick={() => onSelectTerm(term.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectTerm(term.id);
                  }
                }}
              >
                <rect
                  className={`${v.box} ${isDisabled ? v.boxDashed : ""} ${selected ? v.boxSelected : ""}`}
                  x={x}
                  y={boxY}
                  width={w}
                  height={boxH}
                  rx={4}
                />
                {selected ? (
                  <rect
                    className={s.hatch}
                    x={x}
                    y={boxY}
                    width={w}
                    height={boxH}
                    rx={4}
                    fill={hatch(drawingId)}
                    opacity={0.7}
                  />
                ) : null}
                <text
                  className={v.svgLabel}
                  x={x + w / 2}
                  y={boxY + boxH / 2 + 4}
                  textAnchor="middle"
                >
                  {term.label ?? term.id}
                </text>
                <text
                  className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                  x={x + w / 2}
                  y={idLabelY}
                  textAnchor="middle"
                >
                  {term.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <Caption title="Interaction states" meta={captionMeta} />
    </Cell>
  );
}

function UsedByPopover({
  active,
  onClose,
  onPickComponent,
  onPickToken,
}: {
  active: ActivePeek;
  onClose: (source?: PopoverCloseSource) => void;
  onPickComponent: (componentName: string) => void;
  onPickToken: (tokenName: string) => void;
}) {
  const allComponents = useLoaded(loadComponents);
  const allTokens = useLoaded(loadTokens);
  const [showAllComponents, setShowAllComponents] = useState(false);
  const [showAllTokens, setShowAllTokens] = useState(false);

  const components = useMemo(
    () =>
      allComponents
        ? matchingComponentsForTerm(active.term.id, allComponents)
        : null,
    [allComponents, active.term.id],
  );
  const tokens = useMemo(
    () => (allTokens ? matchingTokensForTerm(active.term.id, allTokens) : null),
    [allTokens, active.term.id],
  );
  const shownComponents = components
    ? showAllComponents
      ? components
      : components.slice(0, PEEK_CAP)
    : [];
  const shownTokens = tokens
    ? showAllTokens
      ? tokens
      : tokens.slice(0, PEEK_CAP)
    : [];
  const title = `Used by ${active.term.label ?? active.term.id}`;

  const sections =
    !components || !tokens ? (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading matches" />
      </div>
    ) : (
      <>
        <section className={v.peekSection} aria-label="Matching components">
          <h3 className={v.peekSectionTitle}>
            <span>Components</span>
            <span className={s.tag}>
              {components.length.toLocaleString("en-US")}
            </span>
          </h3>
          {components.length > 0 ? (
            <>
              <ul className={v.peekList}>
                {shownComponents.map((component) => (
                  <li key={component.name}>
                    <button
                      type="button"
                      className={v.peekChip}
                      onClick={() => onPickComponent(component.name)}
                    >
                      <span className={v.peekChipName}>
                        {component.displayName}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {components.length > PEEK_CAP ? (
                <button
                  type="button"
                  className={`${s.textButton} ${v.peekToggle}`}
                  onClick={() => setShowAllComponents((prev) => !prev)}
                  aria-expanded={showAllComponents}
                >
                  {showAllComponents
                    ? `Show first ${PEEK_CAP}`
                    : `Show all ${components.length.toLocaleString("en-US")}`}
                </button>
              ) : null}
            </>
          ) : (
            <p className={s.note}>
              No live component declaration references this term.
            </p>
          )}
        </section>

        <section className={v.peekSection} aria-label="Matching tokens">
          <h3 className={v.peekSectionTitle}>
            <span>Tokens</span>
            <span className={s.tag}>
              {tokens.length.toLocaleString("en-US")}
            </span>
          </h3>
          {tokens.length > 0 ? (
            <>
              <ul className={v.peekList}>
                {shownTokens.map((token) => {
                  const mode =
                    token.modes.light ?? token.modes.desktop ?? token.modes.any;
                  return (
                    <li key={token.name}>
                      <button
                        type="button"
                        className={v.peekChip}
                        onClick={() => onPickToken(token.name)}
                      >
                        {mode?.hex ? (
                          <span
                            className={`${s.swatch} ${v.peekSwatch}`}
                            style={{ background: mode.value }}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className={`${v.peekChipName} ${s.mono}`}>
                          {token.name}
                        </span>
                        {mode ? (
                          <span className={v.peekChipValue}>
                            {compactModeLabel(mode, "hex")}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {tokens.length > PEEK_CAP ? (
                <button
                  type="button"
                  className={`${s.textButton} ${v.peekToggle}`}
                  onClick={() => setShowAllTokens((prev) => !prev)}
                  aria-expanded={showAllTokens}
                >
                  {showAllTokens
                    ? `Show first ${PEEK_CAP}`
                    : `Show all ${tokens.length.toLocaleString("en-US")}`}
                </button>
              ) : null}
            </>
          ) : (
            <p className={s.note}>No live token name contains this term.</p>
          )}
        </section>
      </>
    );

  return (
    <ResponsivePopover
      anchor={active.anchor}
      anchorKey={active.term.id}
      accessibleLabel={title}
      placement="bottom-end"
      popoverClassName={v.peekPopoverHost}
      modalTitle={title}
      modalDataAttrs={{ "data-site-vocab-peek": active.term.id }}
      restoreFocusTo={active.triggerEl}
      onClose={onClose}
      renderModalContent={() => (
        <div className={v.peekModalBody}>{sections}</div>
      )}
      renderPopoverContent={() => (
        <div
          className={v.peekBody}
          data-site-vocab-peek={active.term.id}
          data-scroll-fade="y"
        >
          <div className={v.peekHeader}>
            <p className={v.peekTitle}>{active.term.label ?? active.term.id}</p>
            <span className={s.tag}>{active.term.id}</span>
          </div>
          {sections}
        </div>
      )}
    />
  );
}
