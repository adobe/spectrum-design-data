// Copyright 2026 Adobe. All rights reserved.
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { scrollWithin } from "../components/scrollWithin";
import { Shortcut } from "../components/Shortcut";
import {
  inventory,
  loadComponents,
  loadTokens,
  loadTokenTerms,
  useLoaded,
} from "../data";
import type { SiteLocation } from "../location";
import { useNativeModalDialog } from "../overlays/useNativeModalDialog";
import s from "../site.module.css";
import { nearestColors, parseColorQuery } from "../utils/colorMath";
import { compactModeLabel } from "../utils/tokens";
import { loadFullSearchDocs, peekSearchDocs } from "./docs";
import {
  isInModalSearchDoc,
  lookupTokenTerm,
  matchingComponentsForTerm,
  matchingTokensForTerm,
  optionKeyFromTitle,
  searchDetailKind,
  termCategoryLabel,
  termSlugForDoc,
  tokenLocationForMatch,
} from "./preview";
import {
  GROUP_LABEL,
  groupHits,
  rank,
  rankFuzzy,
  type DocKind,
  type IndexedDoc,
} from "./rank";
import d from "./SearchDialog.module.css";

const PER_GROUP = 5;
// A filtered group that opens its own page stops here and offers that page for the rest.
const FILTER_LIMIT = 50;
const MAX_TERM_COMPONENTS = 12;
const MAX_TERM_TOKENS = 10;
const EXAMPLES = [
  "slider",
  "#274DEA",
  "32px",
  "spacing icon label",
  "mcp.json",
];
const OPENS_PAGE: ReadonlySet<DocKind> = new Set([
  "token",
  "component",
  "part",
  "option",
]);
const KIND_ORDER = Object.keys(GROUP_LABEL) as DocKind[];

type Filter = "all" | DocKind;
type NearestMatch = ReturnType<typeof nearestColors>[number];

// Every row the list can show. The keyboard walks them in order, whatever their type.
type Row =
  | { type: "doc"; doc: IndexedDoc }
  | { type: "more"; kind: DocKind; count: number; label: string }
  | { type: "example"; query: string }
  | { type: "nearest"; match: NearestMatch };

interface Section {
  id: string;
  label: string;
  rows: Row[];
}

// Spectrum 2 workflow icons (Search, Close) from @react-spectrum/s2, drawn in currentColor.
function SearchGlyph() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="m18.53 17.47-5.083-5.084C14.417 11.186 15 9.66 15 8c0-3.86-3.14-7-7-7S1 4.14 1 8s3.14 7 7 7c1.66 0 3.185-.584 4.386-1.553l5.084 5.083c.146.147.338.22.53.22s.384-.073.53-.22c.293-.293.293-.767 0-1.06M8 13.5c-3.032 0-5.5-2.468-5.5-5.5S4.968 2.5 8 2.5s5.5 2.468 5.5 5.5-2.468 5.5-5.5 5.5"
      />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="m11.06 10 5.207-5.206c.293-.293.293-.768 0-1.06s-.767-.294-1.06 0L10 8.938 4.793 3.733c-.293-.293-.767-.293-1.06 0s-.293.768 0 1.06L8.939 10l-5.206 5.206c-.293.293-.293.768 0 1.06.146.147.338.22.53.22s.384-.073.53-.22L10 11.062l5.207 5.206c.146.146.338.22.53.22s.384-.074.53-.22c.293-.293.293-.768 0-1.06z"
      />
    </svg>
  );
}

// Bolds each typed word where it first appears in the label.
function highlight(text: string, query: string): ReactNode {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const term of query.toLowerCase().split(/\s+/)) {
    const at = term ? lower.indexOf(term) : -1;
    if (at >= 0) ranges.push([at, at + term.length]);
  }
  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  const out: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) out.push(text.slice(cursor, start));
    out.push(
      <span key={start} className={d.match}>
        {text.slice(start, end)}
      </span>,
    );
    cursor = end;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

interface Props {
  onClose: () => void;
  onPick: (to: SiteLocation) => void;
}

interface DetailProps {
  doc: IndexedDoc;
  titleId: string;
  onPick: (to: SiteLocation) => void;
}

function TermDetail({ doc, titleId, onPick }: DetailProps) {
  const components = useLoaded(loadComponents);
  const tokens = useLoaded(loadTokens);
  const tokenTerms = useLoaded(loadTokenTerms);

  const termSlug = termSlugForDoc(doc);
  const tokenTerm = useMemo(
    () => lookupTokenTerm(doc, tokenTerms),
    [doc, tokenTerms],
  );
  const category = termCategoryLabel(doc, tokenTerm);
  const definition = tokenTerm?.description ?? doc.detail;
  const source = tokenTerm?.source;
  const vocabFile = useMemo(() => {
    if (source?.startsWith("registry/") && source.endsWith(".json")) {
      return source.slice("registry/".length, -".json".length);
    }
    const parts = (doc.keys ?? "").trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : undefined;
  }, [source, doc.keys]);

  const matchedComponents = useMemo(
    () => (components ? matchingComponentsForTerm(termSlug, components) : null),
    [components, termSlug],
  );
  const matchedTokens = useMemo(
    () => (tokens ? matchingTokensForTerm(termSlug, tokens) : null),
    [tokens, termSlug],
  );

  const shownComponents = matchedComponents
    ? matchedComponents.slice(0, MAX_TERM_COMPONENTS)
    : [];
  const shownTokens = matchedTokens
    ? matchedTokens.slice(0, MAX_TERM_TOKENS)
    : [];
  const allTokensPrivate = Boolean(
    matchedTokens &&
    matchedTokens.length > 0 &&
    matchedTokens.every((t) => Boolean(t.private)),
  );

  return (
    <div
      className={d.detailBody}
      data-scroll-fade="y"
      data-site-search-detail="term"
    >
      {category || source ? (
        <div className={d.detailMeta}>
          {category ? (
            <swc-badge size="s" variant="neutral" subtle>
              {category}
            </swc-badge>
          ) : null}
          {source ? <code className={d.sourceCode}>{source}</code> : null}
        </div>
      ) : null}

      <h2 id={titleId} className={d.detailTitle}>
        {doc.title}
      </h2>

      {definition ? <p className={d.paragraph}>{definition}</p> : null}

      {vocabFile ? (
        <div>
          <swc-action-button
            size="s"
            onClick={() =>
              onPick({ scene: "vocab", file: vocabFile, term: termSlug })
            }
          >
            Open in Vocabulary
          </swc-action-button>
        </div>
      ) : null}

      <section className={d.section} aria-label="Matching components">
        <h3 className={d.sectionHeading}>
          Matching components{" "}
          {matchedComponents ? (
            <span className={s.tag}>{matchedComponents.length}</span>
          ) : null}
        </h3>
        {!matchedComponents ? (
          <div className={s.loading}>
            <swc-progress-circle size="s" label="Loading matching components" />
          </div>
        ) : matchedComponents.length > 0 ? (
          <>
            <div className={d.chipList}>
              {shownComponents.map((component) => (
                <button
                  key={component.name}
                  type="button"
                  className={d.chip}
                  onClick={() =>
                    onPick({ scene: "component", component: component.name })
                  }
                >
                  <span className={d.chipName}>{component.displayName}</span>
                </button>
              ))}
            </div>
            <swc-action-button
              className={d.sectionAction}
              size="s"
              onClick={() => onPick({ scene: "component", query: termSlug })}
            >
              Filter Components by {termSlug}
            </swc-action-button>
          </>
        ) : (
          <p className={s.note}>
            No live component declaration references this term directly.
          </p>
        )}
      </section>

      <section className={d.section} aria-label="Matching tokens">
        <h3 className={d.sectionHeading}>
          Matching tokens{" "}
          {matchedTokens ? (
            <span className={s.tag}>{matchedTokens.length}</span>
          ) : null}
        </h3>
        {!matchedTokens ? (
          <div className={s.loading}>
            <swc-progress-circle size="s" label="Loading matching tokens" />
          </div>
        ) : matchedTokens.length > 0 ? (
          <>
            <div className={d.chipList}>
              {shownTokens.map((token) => {
                const mode =
                  token.modes.light ?? token.modes.desktop ?? token.modes.any;
                return (
                  <button
                    key={token.name}
                    type="button"
                    className={d.chip}
                    onClick={() => onPick(tokenLocationForMatch(token))}
                  >
                    {mode?.hex ? (
                      <span
                        className={s.swatch}
                        style={{ background: mode.value }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className={`${d.chipName} ${s.mono}`}>
                      {token.name}
                    </span>
                    {mode ? (
                      <span className={d.chipValue}>
                        {compactModeLabel(mode, "hex")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {matchedTokens.length > MAX_TERM_TOKENS ? (
              <swc-action-button
                className={d.sectionAction}
                size="s"
                onClick={() =>
                  onPick({
                    scene: "tokens",
                    filter: {
                      query: termSlug,
                      ...(allTokensPrivate ? { includePrivate: true } : {}),
                    },
                  })
                }
              >
                Filter all {matchedTokens.length} matching tokens
              </swc-action-button>
            ) : null}
          </>
        ) : (
          <p className={s.note}>No live token name contains this term.</p>
        )}
      </section>
    </div>
  );
}

function GuidelineDetail({ doc, titleId, onPick }: DetailProps) {
  const components = useLoaded(loadComponents);
  const componentName =
    doc.to.scene === "component" ? doc.to.component : undefined;
  const guidelineIndex =
    doc.to.scene === "component" ? doc.to.guideline : undefined;
  const component = useMemo(
    () =>
      components && componentName
        ? (components.find((c) => c.name === componentName) ?? null)
        : null,
    [components, componentName],
  );
  const guideline =
    guidelineIndex !== undefined
      ? (component?.guidelines?.[guidelineIndex] ?? null)
      : null;
  const paragraphs = useMemo(() => {
    if (guideline) {
      return String(guideline.content)
        .split("\n\n")
        .map((part) => part.trim())
        .filter(Boolean);
    }
    return [doc.title, ...(doc.keys?.trim() ? [doc.keys.trim()] : [])];
  }, [guideline, doc.title, doc.keys]);

  const displayName = component?.displayName ?? componentName ?? "component";

  return (
    <>
      <div
        className={d.detailBody}
        data-scroll-fade="y"
        data-site-search-detail="guideline"
      >
        <div className={d.detailMeta}>
          <span className={d.eyebrow}>{displayName}</span>
          <swc-badge size="s" variant="neutral" subtle>
            Guideline
          </swc-badge>
          {guideline?.type === "do-dont" ? (
            <swc-badge size="s" variant="notice" subtle>
              Do and don’t
            </swc-badge>
          ) : null}
        </div>

        <h2 id={titleId} className={d.detailTitle}>
          {paragraphs[0] ?? doc.title}
        </h2>

        {!components ? (
          <div className={s.loading}>
            <swc-progress-circle size="s" label="Loading guideline" />
          </div>
        ) : paragraphs.length > 1 ? (
          <div className={d.prose}>
            {paragraphs.slice(1).map((para, index) => (
              <p key={index} className={d.paragraph}>
                {para}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <div className={d.detailFoot}>
        <swc-button variant="primary" size="s" onClick={() => onPick(doc.to)}>
          Open {displayName} page
        </swc-button>
      </div>
    </>
  );
}

function OptionDetail({ doc, titleId, onPick }: DetailProps) {
  const components = useLoaded(loadComponents);
  const componentName =
    doc.to.scene === "component" ? doc.to.component : undefined;
  const optionKey = optionKeyFromTitle(doc.title);
  const component = useMemo(
    () =>
      components && componentName
        ? (components.find((c) => c.name === componentName) ?? null)
        : null,
    [components, componentName],
  );
  const spec = component?.options[optionKey] ?? null;
  const displayName = component?.displayName ?? componentName ?? "component";

  return (
    <>
      <div
        className={d.detailBody}
        data-scroll-fade="y"
        data-site-search-detail="option"
      >
        <div className={d.detailMeta}>
          <span className={d.eyebrow}>{displayName}</span>
          <swc-badge size="s" variant="neutral" subtle>
            Option
          </swc-badge>
        </div>

        <h2 id={titleId} className={`${d.detailTitle} ${s.mono}`}>
          {optionKey}
        </h2>

        {!components ? (
          <div className={s.loading}>
            <swc-progress-circle size="s" label="Loading option details" />
          </div>
        ) : spec ? (
          <>
            {spec.type || spec.default !== undefined ? (
              <dl className={d.specList}>
                {spec.type ? (
                  <div className={d.specItem}>
                    <dt className={d.specTerm}>Type</dt>
                    <dd className={d.specDef}>
                      <code className={s.mono}>{spec.type}</code>
                    </dd>
                  </div>
                ) : null}
                {spec.default !== undefined ? (
                  <div className={d.specItem}>
                    <dt className={d.specTerm}>Default</dt>
                    <dd className={d.specDef}>
                      <code className={s.mono}>{String(spec.default)}</code>
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

            {spec.description ? (
              <p className={d.paragraph}>{spec.description}</p>
            ) : null}

            {spec.values && spec.values.length > 0 ? (
              <section className={d.section} aria-label="Allowed values">
                <h3 className={d.sectionHeading}>
                  Allowed values{" "}
                  <span className={s.tag}>{spec.values.length}</span>
                </h3>
                <ul className={d.valueList}>
                  {spec.values.map((entry) => (
                    <li key={String(entry.value)} className={d.valueItem}>
                      <div className={d.valueHead}>
                        <code className={s.mono}>{String(entry.value)}</code>
                        {spec.default !== undefined &&
                        entry.value === spec.default ? (
                          <swc-badge size="s" variant="neutral" subtle>
                            Default
                          </swc-badge>
                        ) : null}
                      </div>
                      {entry.description ? (
                        <p className={s.note}>{entry.description}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : (
          <p className={s.note}>
            Option details are not available for {optionKey}.
          </p>
        )}
      </div>
      <div className={d.detailFoot}>
        <swc-button variant="primary" size="s" onClick={() => onPick(doc.to)}>
          Open {displayName} page
        </swc-button>
      </div>
    </>
  );
}

function PackageDetail({ doc, titleId, onPick }: DetailProps) {
  const pkg = useMemo(
    () =>
      doc.packagePath
        ? (inventory.find((item) => item.path === doc.packagePath) ?? null)
        : null,
    [doc.packagePath],
  );
  const isIncubating = pkg?.lifecycle === "incubating";
  const summary = pkg?.summary ?? doc.detail;

  return (
    <>
      <div
        className={d.detailBody}
        data-scroll-fade="y"
        data-site-search-detail="package"
      >
        <div className={d.detailMeta}>
          <swc-badge
            size="s"
            variant={isIncubating ? "notice" : "neutral"}
            subtle
          >
            {isIncubating ? "Incubating" : "Active"}
          </swc-badge>
          <swc-badge size="s" variant="neutral" subtle>
            Package
          </swc-badge>
        </div>

        <h2 id={titleId} className={`${d.detailTitle} ${s.mono}`}>
          {pkg?.path ?? doc.packagePath ?? doc.title}
        </h2>

        {summary ? <p className={d.paragraph}>{summary}</p> : null}
      </div>
      <div className={d.detailFoot}>
        <swc-button variant="primary" size="s" onClick={() => onPick(doc.to)}>
          View guides and tools
        </swc-button>
      </div>
    </>
  );
}

// Search everything the variation shows. A native modal dialog keeps focus inside, closes on Escape,
// and sits in the top layer, so no sheet animation can cover it.
export default function SearchDialog({ onClose, onPick }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const backButtonRef =
    useRef<HTMLElementTagNameMap["swc-action-button"]>(null);

  const id = useId();
  const [docs, setDocs] = useState<IndexedDoc[] | null>(() => peekSearchDocs());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [active, setActive] = useState(0);
  const [detailDoc, setDetailDoc] = useState<IndexedDoc | null>(null);
  const deferred = useDeferredValue(query);

  const savedScrollTopRef = useRef(0);
  const wasDetailRef = useRef(false);

  useNativeModalDialog(dialogRef, onClose, {
    onOpen: () => inputRef.current?.focus(),
    onCancel: (event) => {
      if (detailDoc) {
        event.preventDefault();
        setDetailDoc(null);
      }
    },
  });

  useEffect(() => {
    let live = true;
    loadFullSearchDocs().then(
      (loaded) => {
        if (!live) return;
        setLoadError(null);
        setDocs(loaded);
      },
      (error: unknown) => {
        if (!live) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Couldn’t load the search index.",
        );
      },
    );
    return () => {
      live = false;
    };
  }, [retryCount]);

  const { groups, rankMs, isFuzzy } = useMemo(() => {
    if (!docs) return { groups: [], rankMs: 0, isFuzzy: false };
    const started = performance.now();
    const exact = rank(deferred, docs);
    if (exact.length > 0) {
      return {
        groups: groupHits(exact),
        rankMs: performance.now() - started,
        isFuzzy: false,
      };
    }
    const fuzzy = rankFuzzy(deferred, docs);
    return {
      groups: groupHits(fuzzy),
      rankMs: performance.now() - started,
      isFuzzy: fuzzy.length > 0,
    };
  }, [docs, deferred]);

  const allTokens = useLoaded(loadTokens);
  const colorFallback = useMemo(() => {
    if (!docs || !allTokens || !deferred.trim() || groups.length > 0)
      return null;
    const parsed = parseColorQuery(deferred);
    if (!parsed) return null;
    const scheme = document.documentElement.classList.contains(
      "swc-theme--dark",
    )
      ? "dark"
      : "light";
    return {
      query: deferred.trim(),
      scheme,
      matches: nearestColors(parsed, allTokens, scheme, 5),
    };
  }, [docs, allTokens, deferred, groups.length]);

  // The rows on screen, in order, with the "show all" rows the keyboard can also reach.
  const trimmed = deferred.trim();
  const activeFilter: Filter =
    filter !== "all" && groups.some((group) => group.kind === filter)
      ? filter
      : "all";
  const filterTabs = useMemo(() => {
    const counts = new Map(
      groups.map((group) => [group.kind, group.docs.length]),
    );
    const total = groups.reduce((sum, group) => sum + group.docs.length, 0);
    return [
      { id: "all" as Filter, label: "All", count: total },
      ...KIND_ORDER.filter((kind) => counts.has(kind)).map((kind) => ({
        id: kind as Filter,
        label: GROUP_LABEL[kind],
        count: counts.get(kind) ?? 0,
      })),
    ];
  }, [groups]);
  const showFilters = Boolean(
    docs && !loadError && trimmed && groups.length > 0,
  );

  const sections: Section[] = useMemo(() => {
    if (!docs || loadError) return [];
    if (!trimmed)
      return [
        {
          id: "examples",
          label: "Try a search",
          rows: EXAMPLES.map((example) => ({
            type: "example",
            query: example,
          })),
        },
      ];
    if (groups.length === 0) {
      if (!colorFallback) return [];
      return [
        {
          id: "nearest",
          label: `Closest tokens (${colorFallback.scheme})`,
          rows: colorFallback.matches.map((match) => ({
            type: "nearest",
            match,
          })),
        },
      ];
    }
    const shown =
      activeFilter === "all"
        ? groups
        : groups.filter((group) => group.kind === activeFilter);
    return shown.map((group) => {
      const limit =
        activeFilter === "all"
          ? PER_GROUP
          : OPENS_PAGE.has(group.kind)
            ? FILTER_LIMIT
            : Infinity;
      const rows: Row[] = group.docs
        .slice(0, limit)
        .map((doc) => ({ type: "doc", doc }));
      if (group.docs.length > limit)
        rows.push({
          type: "more",
          kind: group.kind,
          count: group.docs.length,
          label: group.label.toLowerCase(),
        });
      return { id: group.kind, label: group.label, rows };
    });
  }, [docs, loadError, trimmed, groups, colorFallback, activeFilter]);
  const rows = useMemo(
    () => sections.flatMap((section) => section.rows),
    [sections],
  );

  useEffect(() => setActive(0), [deferred, activeFilter]);
  const activeIndex = Math.min(active, Math.max(rows.length - 1, 0));
  const optionId = (i: number) => `${id}-option-${i}`;

  useEffect(() => {
    if (detailDoc) {
      wasDetailRef.current = true;
      const backButton = backButtonRef.current;
      if (backButton) {
        backButton.focus();
        if (
          document.activeElement !== backButton &&
          "updateComplete" in backButton
        ) {
          void backButton.updateComplete.then(() => backButton.focus());
        }
      }
      return;
    }
    if (wasDetailRef.current) {
      wasDetailRef.current = false;
      if (resultsRef.current)
        resultsRef.current.scrollTop = savedScrollTopRef.current;
      inputRef.current?.focus();
    }
  }, [detailDoc]);

  useEffect(() => {
    if (detailDoc) return;
    scrollWithin(
      resultsRef.current,
      document.getElementById(optionId(activeIndex)),
    );
  }, [activeIndex, deferred, activeFilter]);

  useEffect(() => {
    filtersRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeFilter]);

  const openDetail = (doc: IndexedDoc) => {
    savedScrollTopRef.current = resultsRef.current?.scrollTop ?? 0;
    setDetailDoc(doc);
  };

  const exitDetail = () => {
    setDetailDoc(null);
  };

  const openDoc = (doc: IndexedDoc) => {
    if (isInModalSearchDoc(doc)) {
      openDetail(doc);
      return;
    }
    onPick(doc.to);
  };

  const runExample = (example: string) => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
    setQuery(example);
    setFilter("all");
    inputRef.current?.focus();
  };

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.type === "doc") {
      openDoc(row.doc);
      return;
    }
    if (row.type === "example") {
      runExample(row.query);
      return;
    }
    if (row.type === "nearest") {
      onPick(tokenLocationForMatch(row.match.token));
      return;
    }
    if (row.kind === "token") {
      const tokenHits =
        groups.find((group) => group.kind === "token")?.docs ?? [];
      const hasPrivate = tokenHits.some((doc) => Boolean(doc.token?.private));
      const hasDeprecated = tokenHits.some((doc) =>
        Boolean(doc.token?.deprecated),
      );
      onPick({
        scene: "tokens",
        filter: {
          query,
          ...(hasPrivate ? { includePrivate: true } : {}),
          ...(hasDeprecated ? { deprecated: true } : {}),
        },
      });
    } else if (OPENS_PAGE.has(row.kind)) onPick({ scene: "component", query });
    else setFilter(row.kind);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(rows.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (
      event.key === "Tab" &&
      showFilters &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      const at = filterTabs.findIndex((tab) => tab.id === activeFilter);
      const step = event.shiftKey ? -1 : 1;
      setFilter(
        filterTabs[(at + step + filterTabs.length) % filterTabs.length].id,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (docs && deferred !== query) {
        const fresh = groupHits(rank(query, docs))[0]?.docs[0];
        if (fresh) openDoc(fresh);
        return;
      }
      choose(rows[activeIndex]);
    }
  };

  const detailKind = detailDoc ? searchDetailKind(detailDoc) : null;
  const titleId = `${id}-title`;
  const isLoading = !docs && !loadError;
  let rowIndex = -1;

  const rowContent = (row: Row): ReactNode => {
    if (row.type === "doc") {
      const { doc } = row;
      return (
        <>
          <span className={d.rowMain}>
            <span
              className={`${d.rowLabel} ${doc.kind === "token" ? s.mono : ""}`}
            >
              {highlight(doc.title, trimmed)}
            </span>
            {doc.detail ? (
              <span className={d.rowDesc}>{doc.detail}</span>
            ) : null}
          </span>
          {doc.value ? (
            <span className={d.rowValue}>
              {doc.value.swatch ? (
                <span
                  className={s.swatch}
                  style={{ background: doc.value.swatch }}
                  aria-hidden="true"
                />
              ) : null}
              {doc.value.label}
            </span>
          ) : null}
        </>
      );
    }
    if (row.type === "example") {
      return (
        <>
          <span className={d.rowIcon} aria-hidden="true">
            <SearchGlyph />
          </span>
          <span className={d.rowMain}>
            <span className={d.rowLabel}>{row.query}</span>
          </span>
        </>
      );
    }
    if (row.type === "nearest") {
      const { match } = row;
      return (
        <>
          <span className={d.rowMain}>
            <span className={`${d.rowLabel} ${s.mono}`}>
              {match.token.name}
            </span>
          </span>
          <span className={d.rowValue}>
            <span
              className={s.swatch}
              style={{ background: match.value }}
              aria-hidden="true"
            />
            {match.hex}
          </span>
        </>
      );
    }
    return (
      <span className={d.rowMain}>
        <span className={`${d.rowLabel} ${d.rowMore}`}>
          Show all {row.count.toLocaleString("en-US")} {row.label}
        </span>
      </span>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className={d.dialog}
      {...(detailDoc
        ? { "aria-labelledby": titleId }
        : { "aria-label": "Search everything" })}
      {...({ closedby: "any" } as Record<string, string>)}
      data-site-search=""
      data-site-rank-ms={rankMs.toFixed(2)}
    >
      {detailDoc && detailKind ? (
        <div
          className={`${d.panelDetail} ${detailKind === "term" ? d.panelDetailNoFoot : ""}`}
        >
          <div className={d.detailHead}>
            <swc-action-button
              ref={backButtonRef}
              size="s"
              quiet
              onClick={exitDetail}
            >
              Back to results
            </swc-action-button>
            <swc-close-button
              size="m"
              accessibleLabel="Close"
              onClick={() => dialogRef.current?.close()}
            />
          </div>
          {detailKind === "term" ? (
            <TermDetail doc={detailDoc} titleId={titleId} onPick={onPick} />
          ) : detailKind === "guideline" ? (
            <GuidelineDetail
              doc={detailDoc}
              titleId={titleId}
              onPick={onPick}
            />
          ) : detailKind === "option" ? (
            <OptionDetail doc={detailDoc} titleId={titleId} onPick={onPick} />
          ) : (
            <PackageDetail doc={detailDoc} titleId={titleId} onPick={onPick} />
          )}
        </div>
      ) : (
        <div className={d.panel}>
          <div className={d.header}>
            <div className={d.field}>
              <span className={d.searchIcon} aria-hidden="true">
                <SearchGlyph />
              </span>
              <input
                ref={inputRef}
                className={d.input}
                type="search"
                role="combobox"
                aria-expanded={rows.length > 0}
                aria-controls={`${id}-results`}
                aria-activedescendant={
                  rows.length ? optionId(activeIndex) : undefined
                }
                aria-autocomplete="list"
                aria-label="Search components, parts, tokens, values, and setup"
                placeholder="Components, parts, tokens, hex, px, or setup steps"
                value={query}
                onChange={(event) => {
                  if (resultsRef.current) resultsRef.current.scrollTop = 0;
                  setQuery(event.target.value);
                }}
                onKeyDown={onKeyDown}
                spellCheck={false}
                autoComplete="off"
              />
              {isLoading ? (
                <span className={d.spinner}>
                  <swc-progress-circle
                    size="s"
                    label="Loading the search index"
                  />
                </span>
              ) : null}
            </div>
            <swc-action-button
              size="l"
              accessibleLabel="Close"
              data-site-search-close=""
              onClick={() => dialogRef.current?.close()}
            >
              <swc-icon slot="icon">
                <CloseGlyph />
              </swc-icon>
            </swc-action-button>
          </div>

          {showFilters ? (
            <div
              ref={filtersRef}
              role="tablist"
              aria-label="Filter results"
              className={d.filters}
              data-scroll-fade="x"
            >
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className={d.filter}
                  aria-selected={tab.id === activeFilter}
                  aria-controls={`${id}-results`}
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setFilter(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className={d.filterCount}>
                    {tab.count.toLocaleString("en-US")}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          <div className={d.surface}>
            <div className={d.list} ref={resultsRef} data-scroll-fade="y">
              {loadError ? (
                <div className={d.empty}>
                  <p className={d.emptyTitle}>Search couldn’t load</p>
                  <p className={d.emptyHint}>{loadError}</p>
                  <swc-button
                    size="s"
                    variant="secondary"
                    fill-style="outline"
                    onClick={() => {
                      setLoadError(null);
                      setRetryCount((n) => n + 1);
                    }}
                  >
                    Try again
                  </swc-button>
                </div>
              ) : isLoading ? (
                <div className={d.empty}>
                  <p className={d.emptyHint} role="status">
                    Loading the search index…
                  </p>
                </div>
              ) : trimmed && rows.length === 0 ? (
                <div className={d.empty}>
                  <p className={d.emptyTitle}>No results for “{trimmed}”</p>
                  <p className={d.emptyHint}>
                    Search by name, part, hex, px, or a setup file such as
                    .mcp.json.
                  </p>
                </div>
              ) : colorFallback && groups.length === 0 ? (
                <p className={d.notice}>
                  No exact token has {colorFallback.query}.
                </p>
              ) : isFuzzy ? (
                <p className={d.notice}>
                  No exact match for “{trimmed}”. Showing closest matches.
                </p>
              ) : null}
              <div
                id={`${id}-results`}
                role="listbox"
                aria-label="Results"
                hidden={rows.length === 0}
                data-site-search-nearest={
                  colorFallback && groups.length === 0 ? "" : undefined
                }
              >
                {sections.map((section) => (
                  <div
                    key={section.id}
                    role="group"
                    className={d.group}
                    aria-labelledby={`${id}-${section.id}`}
                  >
                    <div id={`${id}-${section.id}`} className={d.groupLabel}>
                      {section.label}
                    </div>
                    {section.rows.map((row) => {
                      rowIndex++;
                      const i = rowIndex;
                      const isActive = i === activeIndex;
                      return (
                        <div
                          key={i}
                          id={optionId(i)}
                          role="option"
                          aria-selected={isActive}
                          className={d.row}
                          onPointerMove={() => {
                            if (!isActive) setActive(i);
                          }}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setActive(i);
                            choose(row);
                          }}
                        >
                          {rowContent(row)}
                          {isActive ? (
                            <Shortcut keys="enter" variant="subtle" size="M" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={d.footer}>
            <div className={d.hints}>
              <span className={d.hint}>
                <Shortcut keys="up" variant="subtle" size="S" />
                <Shortcut keys="down" variant="subtle" size="S" />
                <span>Navigate</span>
              </span>
              <span className={d.hint}>
                <Shortcut keys="enter" variant="subtle" size="S" />
                <span>Open</span>
              </span>
              {showFilters ? (
                <span className={d.hint}>
                  <Shortcut keys="tab" variant="subtle" size="S" />
                  <span>Filter</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
