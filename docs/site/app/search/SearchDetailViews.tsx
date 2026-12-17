// Copyright 2026 Adobe. All rights reserved.
import { useMemo } from "react";
import {
  inventory,
  loadComponents,
  loadTokens,
  loadTokenTerms,
  useLoaded,
} from "../data";
import type { SiteLocation } from "../location";
import s from "../site.module.css";
import { compactModeLabel } from "../utils/tokens";
import {
  lookupTokenTerm,
  matchingComponentsForTerm,
  matchingTokensForTerm,
  optionKeyFromTitle,
  termCategoryLabel,
  termSlugForDoc,
  tokenLocationForMatch,
} from "./preview";
import type { IndexedDoc } from "./rank";
import d from "./SearchDialog.module.css";

const MAX_TERM_COMPONENTS = 12;
const MAX_TERM_TOKENS = 10;

export interface DetailProps {
  doc: IndexedDoc;
  titleId: string;
  onPick: (to: SiteLocation) => void;
}

export function TermDetail({ doc, titleId, onPick }: DetailProps) {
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

export function GuidelineDetail({ doc, titleId, onPick }: DetailProps) {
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

export function OptionDetail({ doc, titleId, onPick }: DetailProps) {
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

export function PackageDetail({ doc, titleId, onPick }: DetailProps) {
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
