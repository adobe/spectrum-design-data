// Copyright 2026 Adobe. All rights reserved.
import {
  Suspense,
  lazy,
  useCallback,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ExternalLink } from "../components/ExternalLink";
import { InfoTip } from "../components/InfoTip";
import { Caption, Cell, SectionHead, SheetGrid } from "../components/Sheet";
import { useWidth } from "../components/useWidth";
import { inventory, stats } from "../data";
import {
  EcosystemElevation,
  LayerSection,
  type Body,
  type Slab,
} from "../drawings/SystemDrawings";
import type { Navigate, SiteLocation } from "../location";
import type { PopoverCloseSource } from "../overlays/ResponsivePopover";
import s from "../site.module.css";
import { splitInventory } from "../utils/packages";
import o from "./OverviewScene.module.css";

const ResponsivePopover = lazy(() =>
  import("../overlays/ResponsivePopover").then((module) => ({
    default: module.ResponsivePopover,
  })),
);

const packages = splitInventory(inventory);
const n = (value: number) => value.toLocaleString("en-US");

type EcoId = "guidelines" | "data" | "libraries";

// One entry path per audience from the redesign plan's four audience tracks.
const START_PATHS: {
  role: string;
  body: string;
  action: string;
  to: SiteLocation;
}[] = [
  {
    role: "I design product UI",
    body: "Find the token for a surface, state, or space, and see how each component is built.",
    action: "Explore tokens",
    to: { scene: "tokens" },
  },
  {
    role: "I build product UI",
    body: "Read component options, copy token names, and pick the package to install.",
    action: "Browse components",
    to: { scene: "component" },
  },
  {
    role: "I author a design system",
    body: "Start a blank system on the specification, the rule catalog, and the design-data CLI.",
    action: "Read Scenario B",
    to: { scene: "guides", guide: "scenario-b" },
  },
  {
    role: "I use agents",
    body: "Give your agent Spectrum data through an MCP server, a plugin, or a skill.",
    action: "View AI setup",
    to: { scene: "ai" },
  },
];

const BODIES: (Body & { id: EcoId })[] = [
  {
    id: "guidelines",
    title: "spectrum.adobe.com",
    sub: "Guidelines: why and when",
  },
  {
    id: "data",
    title: "Spectrum Design Data",
    sub: "Data: exactly what",
    here: true,
  },
  {
    id: "libraries",
    title: ["react-spectrum.adobe.com", "spectrum-web-components.adobe.com"],
    sub: "Libraries: how it ships",
  },
];

interface ActiveEco {
  id: EcoId;
  anchor: { getBoundingClientRect: () => DOMRect };
  triggerEl: SVGGElement;
}

function EcosystemPopover({
  active,
  title,
  body,
  actions,
  onClose,
}: {
  active: ActiveEco;
  title: string;
  body: string;
  actions: ReactNode;
  onClose: (source?: PopoverCloseSource) => void;
}) {
  return (
    <ResponsivePopover
      anchor={active.anchor}
      anchorKey={active.id}
      accessibleLabel={title}
      placement="bottom"
      popoverClassName={s.ecoPopoverHost}
      modalTitle={title}
      modalDataAttrs={{ "data-site-eco-popover": active.id }}
      restoreFocusTo={active.triggerEl}
      onClose={onClose}
      renderModalContent={() => (
        <div className={s.ecoModalBody}>
          <p className={s.ecoBody}>{body}</p>
          <div className={s.ecoActions}>{actions}</div>
        </div>
      )}
      renderPopoverContent={() => (
        <div className={s.ecoPopover} data-site-eco-popover={active.id}>
          <p className={s.termTitle}>{title}</p>
          <p className={s.ecoBody}>{body}</p>
          <div className={s.ecoActions}>{actions}</div>
        </div>
      )}
    />
  );
}

interface Layer extends Slab {
  meaning: string;
  action?: { label: string; run: () => void };
}

export function OverviewScene({
  navigate,
  onSearch,
}: {
  navigate: Navigate;
  onSearch: () => void;
}) {
  const [ecoRef, ecoWidth] = useWidth<HTMLDivElement>();
  const [layerRef, layerWidth] = useWidth<HTMLDivElement>();
  const [selectedLayer, setSelectedLayer] = useState("vocabulary");
  const [activeEco, setActiveEco] = useState<ActiveEco | null>(null);
  const lastDismissedRef = useRef<{ id: EcoId; at: number } | null>(null);

  const closeEco = useCallback(
    (source?: "escape" | "outside" | "programmatic") => {
      setActiveEco((current) => {
        if (source === "outside" && current) {
          lastDismissedRef.current = { id: current.id, at: performance.now() };
        } else {
          lastDismissedRef.current = null;
        }
        return null;
      });
    },
    [],
  );

  const selectEco = useCallback(
    (
      id: string,
      anchor: { getBoundingClientRect: () => DOMRect },
      triggerEl: SVGGElement,
    ) => {
      const ecoId = id as EcoId;
      const last = lastDismissedRef.current;
      if (last && performance.now() - last.at < 250 && last.id === ecoId) {
        lastDismissedRef.current = null;
        return;
      }
      lastDismissedRef.current = null;
      setActiveEco((current) =>
        current?.id === ecoId ? null : { id: ecoId, anchor, triggerEl },
      );
    },
    [],
  );

  const jumpFromEco = (scene: "component" | "tokens" | "ai") => {
    setActiveEco(null);
    navigate({ scene });
  };

  const ecoDetails: Record<
    EcoId,
    { title: string; body: string; actions: ReactNode }
  > = {
    guidelines: {
      title: "spectrum.adobe.com",
      body: "Design guidance for Spectrum 2: why and when to choose a component, pattern rules, and accessibility standards.",
      actions: (
        <ExternalLink href="https://spectrum.adobe.com/">
          Open spectrum.adobe.com
        </ExternalLink>
      ),
    },
    data: {
      title: "Spectrum Design Data",
      body: "You are here. This microsite renders the machine-readable tokens, component blueprints, validation rules, and AI setup.",
      actions: (
        <>
          <swc-button
            variant="secondary"
            fill-style="outline"
            size="s"
            onClick={() => jumpFromEco("component")}
          >
            Browse components
          </swc-button>
          <swc-button
            variant="secondary"
            fill-style="outline"
            size="s"
            onClick={() => jumpFromEco("tokens")}
          >
            Explore tokens
          </swc-button>
          <swc-button
            variant="secondary"
            fill-style="outline"
            size="s"
            onClick={() => jumpFromEco("ai")}
          >
            AI setup
          </swc-button>
        </>
      ),
    },
    libraries: {
      title: "Component libraries",
      body: "Production UI packages built from this data: React Spectrum S2 for React apps, and Spectrum Web Components Gen 2 for standard web components.",
      actions: (
        <>
          <ExternalLink href="https://react-spectrum.adobe.com/">
            Open React Spectrum
          </ExternalLink>
          <ExternalLink href="https://spectrum-web-components.adobe.com/">
            Open Spectrum Web Components
          </ExternalLink>
        </>
      ),
    },
  };

  // Every count comes from the generated indexes for the pinned snapshot.
  const layers: Layer[] = [
    {
      id: "vocabulary",
      title: "Vocabulary",
      note: `${n(stats.registryTerms)} terms across ${stats.registryFiles} registry files`,
      meaning:
        "The shared dictionary for the whole design system. It gives every size, state, color role, and component part one agreed-upon name, so designers, engineers, and AI tools all mean the same thing when they say hover, accent, or container.",
      action: {
        label: "Browse vocabulary",
        run: () => navigate({ scene: "vocab" }),
      },
    },
    {
      id: "tokens",
      title: "Tokens and modes",
      note: `${n(stats.live)} active tokens, plus ${n(stats.deprecated)} older names linked to their replacements`,
      meaning:
        "Named design values like colors, spacing, corner roundness, and text sizes. Each value adapts automatically between light and dark themes or desktop and mobile layouts.",
      action: {
        label: "Explore tokens",
        run: () => navigate({ scene: "tokens" }),
      },
    },
    {
      id: "declarations",
      title: "Component declarations",
      note: `${stats.liveComponents} live components (${stats.drawn} drawn as interactive blueprints), plus ${stats.archived} archived`,
      meaning:
        "The blueprint for every UI component. Each one lists its parts, options, interaction states, accessibility rules, and the exact tokens that control its size and look.",
      action: {
        label: "Browse components",
        run: () => navigate({ scene: "component" }),
      },
    },
    {
      id: "rules",
      title: "Validation rules",
      note: `${stats.specRules} rules across ${stats.specChapters} specification chapters, checked upstream before every release`,
      meaning:
        "Automated checks that run before any update goes out. They catch broken token links, inconsistent names, and missing accessibility details before they reach product teams.",
      action: {
        label: "Read the specification",
        run: () => navigate({ scene: "spec" }),
      },
    },
    {
      id: "delivery",
      title: "Delivery tools",
      note: `${packages.shown.length} published consumer packages`,
      meaning:
        "The packages, plugins, and AI integrations that bring this design data straight into codebases, design tools, and coding agents.",
      action: {
        label: "Open guides and tools",
        run: () => navigate({ scene: "guides" }),
      },
    },
  ];

  const current = layers.find((l) => l.id === selectedLayer) ?? layers[0];

  return (
    <SheetGrid className={s.gridOverview}>
      <Cell className={s.hero} order={0}>
        <h1 className={s.heroTitle}>Spectrum, drawn from its data</h1>
        <p className={s.heroBody}>
          Spectrum Design Data is the machine-readable source behind{" "}
          <ExternalLink href="https://spectrum.adobe.com/">
            Spectrum&nbsp;2
          </ExternalLink>
          : the vocabulary, tokens, component declarations, and rules that
          libraries and AI agents read. Every measurement on these sheets is
          resolved from it.
        </p>
        <div className={s.actions}>
          <swc-button variant="primary" onClick={onSearch}>
            Search everything
          </swc-button>
        </div>
      </Cell>
      <Cell as="figure" className={s.figure} order={1}>
        <div className={s.drawingFrame} ref={ecoRef}>
          {ecoWidth > 0 ? (
            <EcosystemElevation
              bodies={BODIES}
              flows={["visual intent", "verified data"]}
              width={ecoWidth}
              selected={activeEco?.id}
              onSelect={selectEco}
            />
          ) : null}
        </div>
        <Caption
          title={
            <>
              Where this data sits. Click any site to see what lives there.
              <InfoTip
                id="overview.ecosystem"
                label="Official Spectrum sites"
              />
            </>
          }
        />
        {activeEco ? (
          <Suspense
            fallback={
              <span className={s.srOnly} role="status">
                Loading details
              </span>
            }
          >
            <EcosystemPopover
              active={activeEco}
              title={ecoDetails[activeEco.id].title}
              body={ecoDetails[activeEco.id].body}
              actions={ecoDetails[activeEco.id].actions}
              onClose={closeEco}
            />
          </Suspense>
        ) : null}
      </Cell>

      <SectionHead
        title="Start here"
        order={2}
        aside={
          <p className={s.sectionMeta}>Pick the path that fits your work</p>
        }
      />
      {START_PATHS.map((path, i) => (
        <Cell
          key={path.role}
          as="section"
          className={o.start}
          order={3 + i}
          label={path.role}
        >
          <h3 className={o.startRole}>{path.role}</h3>
          <p className={o.startBody}>{path.body}</p>
          <button
            type="button"
            className={s.textButton}
            onClick={() => navigate(path.to)}
          >
            {path.action}
          </button>
        </Cell>
      ))}

      <SectionHead title="Five layers" order={7} info="overview.layers" />
      <Cell as="figure" className={`${s.figure} ${s.layersFigure}`} order={8}>
        <div className={s.drawingFrame} ref={layerRef}>
          {layerWidth > 0 ? (
            <LayerSection
              slabs={layers}
              selected={current.id}
              onSelect={setSelectedLayer}
              width={layerWidth}
            />
          ) : null}
        </div>
        <Caption title="Each layer shapes the one below. Click any layer to read what it does." />
      </Cell>
      <Cell
        as="section"
        className={s.layerDetail}
        label="Layer explanation"
        order={9}
      >
        <div className={s.layerCopy} key={current.id}>
          <h3 className={s.layerTitle}>{current.title}</h3>
          <p className={s.layerMeaning}>{current.meaning}</p>
          <p className={s.layerNote}>{current.note}</p>
          {current.action ? (
            <div className={s.actions}>
              <swc-button
                variant="secondary"
                fill-style="outline"
                onClick={current.action.run}
              >
                {current.action.label}
              </swc-button>
            </div>
          ) : null}
        </div>
      </Cell>
    </SheetGrid>
  );
}
