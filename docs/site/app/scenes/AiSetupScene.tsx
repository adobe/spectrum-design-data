// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Choice } from "../components/Choice";
import { CopyButton } from "../components/CopyButton";
import { ExternalLink } from "../components/ExternalLink";
import { InfoTip } from "../components/InfoTip";
import { InlineMarkdown } from "../components/InlineMarkdown";
import { Note } from "../components/Note";
import { Caption, Cell, SectionHead, SheetGrid } from "../components/Sheet";
import { oneOf, usePersisted } from "../components/usePersisted";
import { useWidth } from "../components/useWidth";
import type { StaticExplainerId } from "../content/explainers";
import { aiMarkdown } from "../data";
import { McpAssembly, type AssemblyPart } from "../drawings/McpAssembly";
import type { AiInstall, Navigate, SiteLocation } from "../location";
import s from "../site.module.css";
import {
  parseAiGuide,
  parseAiPage,
  verificationPrompt,
  type ClientSetup,
} from "../utils/packages";
import a from "./AiSetupScene.module.css";

const aiCopy = aiMarkdown
  .replace(/\bassistants\b/gi, (m) => (m[0] === "A" ? "Agents" : "agents"))
  .replace(/\bassistant\b/gi, (m) => (m[0] === "A" ? "Agent" : "agent"));

export const page = parseAiPage(aiCopy);
export const guide = parseAiGuide(aiCopy);
export const prompt = verificationPrompt(aiCopy);
const serverPackage = /@adobe\/[a-z-]+/.exec(page.mcpConfig)?.[0] ?? "";
const npxLine = (() => {
  const command = /"command":\s*"([^"]+)"/.exec(page.mcpConfig)?.[1];
  const args = /"args":\s*\[([^\]]+)\]/.exec(page.mcpConfig)?.[1];
  return [
    command,
    ...(args ? [...args.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : []),
  ].join(" ");
})();
const snapshotPackage =
  /`(@adobe\/spectrum-design-data)`\s+snapshot/.exec(aiMarkdown)?.[1] ?? "";
const nodeVersion = /Node\.js ([\d.]+) or later/.exec(aiMarkdown)?.[0] ?? "";
export const restartNote =
  /^Restart the tool[^\n]*$/m.exec(aiMarkdown)?.[0] ?? "";

const INSTALLS: readonly {
  id: AiInstall;
  label: string;
  column: "plugin" | "mcp" | "skill";
  info: StaticExplainerId;
}[] = [
  { id: "plugin", label: "Plugin", column: "plugin", info: "ai.plugin" },
  { id: "mcp", label: "MCP server only", column: "mcp", info: "ai.mcp" },
  { id: "skill", label: "Skill only", column: "skill", info: "ai.skill" },
];

// The page's own client names in "Update the plugin" are shorter than the config table's.
const updateFor = (client: ClientSetup) =>
  guide.updates.find(
    (u) => client.name === u.client || client.name === `GitHub ${u.client}`,
  );

let lastCopyBlockStatus = "";

function CopyBlock({
  code,
  label,
  primary,
}: {
  code: string;
  label: string;
  primary?: boolean;
}) {
  const [status, setStatus] = useState("");
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  const copy = async () => {
    window.clearTimeout(timerRef.current);
    let message = "Copied";
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      message = "Copy isn’t available here. Select the text instead.";
    }
    if (message === lastCopyBlockStatus) message += "\u00A0";
    lastCopyBlockStatus = message;
    setStatus(message);
    timerRef.current = window.setTimeout(() => setStatus(""), 2000);
  };
  return (
    <div className={s.codeBlock}>
      <pre className={s.pre}>
        <code>{code}</code>
      </pre>
      <div className={s.codeActions}>
        <swc-button
          variant={primary ? "primary" : "secondary"}
          fill-style={primary ? "fill" : "outline"}
          size="s"
          onClick={copy}
        >
          {label}
        </swc-button>
        <span className={s.status} role="status">
          {status}
        </span>
      </div>
    </div>
  );
}

function Disclosure({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <swc-accordion quiet size="s" className={a.disclosure}>
      <swc-accordion-item>
        <span slot="label">{label}</span>
        <div className={a.disclosureBody}>{children}</div>
      </swc-accordion-item>
    </swc-accordion>
  );
}

function McpSteps({ client }: { client: ClientSetup }) {
  return (
    <>
      <li>
        <span className={s.stepTitle}>Add the server to the config</span>
        <span className={s.stepDetail}>{client.location}</span>
        <CopyBlock code={client.config} label="Copy config" primary />
      </li>
      {client.command ? (
        <li>
          <span className={s.stepTitle}>Or run</span>
          <CopyBlock code={client.command} label="Copy command" />
        </li>
      ) : null}
      <li>
        <span className={s.stepTitle}>{restartNote}</span>
      </li>
    </>
  );
}

const capitalize = (text: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

const splitScope = (scope: string): { lead: string; rest: string } => {
  const idx = scope.indexOf(". ");
  if (idx === -1) return { lead: scope, rest: "" };
  return { lead: scope.slice(0, idx + 1), rest: scope.slice(idx + 2) };
};

export function AiSetupScene({
  location,
  navigate,
}: {
  location: Extract<SiteLocation, { scene: "ai" }>;
  navigate: Navigate;
}) {
  const ids = page.clients.map((client) => client.id);
  const [savedClient, setSavedClient] = usePersisted(
    "client",
    ids[0],
    oneOf(ids),
  );
  const [savedInstall, setSavedInstall] = usePersisted<AiInstall>(
    "install",
    "mcp",
    oneOf<AiInstall>(["mcp", "plugin", "skill"]),
  );
  const [figRef, figWidth] = useWidth<HTMLDivElement>();
  const client =
    page.clients.find((c) => c.id === (location.client ?? savedClient)) ??
    page.clients[0];
  const hasPlugin = client.pluginSteps.length > 0;
  const wanted: AiInstall =
    location.install ?? (location.client ? "mcp" : savedInstall);
  const install: AiInstall = wanted === "plugin" && !hasPlugin ? "mcp" : wanted;
  const go = (next: { client: string; install: AiInstall }) => {
    const targetClient =
      page.clients.find((c) => c.id === next.client) ?? client;
    const resolvedInstall: AiInstall =
      next.install === "plugin" && targetClient.pluginSteps.length === 0
        ? "mcp"
        : next.install;
    setSavedClient(targetClient.id);
    setSavedInstall(resolvedInstall);
    navigate(
      { scene: "ai", client: targetClient.id, install: resolvedInstall },
      { replace: true },
    );
  };
  const column = INSTALLS.find((i) => i.id === install)?.column ?? "mcp";
  const update = updateFor(client);

  const parts = useMemo<AssemblyPart[]>(() => {
    if (install === "mcp")
      return [
        { title: client.name, sub: "Your AI client" },
        {
          title: client.location.split(/ \(|\. /)[0],
          sub: "MCP config",
          code: /^[.~]/.test(client.location),
        },
        { title: npxLine, sub: nodeVersion, code: true },
        { title: serverPackage, sub: "Read-only MCP server", code: true },
        { title: snapshotPackage, sub: "Embedded snapshot", code: true },
      ];
    if (install === "skill")
      return [
        { title: client.name, sub: "Your AI client" },
        {
          title: "design-data skill",
          sub: "SKILL.md, scripts, references",
          code: true,
        },
        {
          title: "scripts/lookup.mjs",
          sub: "Offline lookups, no server",
          code: true,
        },
        { title: snapshotPackage, sub: "Embedded snapshot", code: true },
      ];
    return [
      { title: client.name, sub: "Your AI client" },
      {
        title: "spectrum-design-data plugin",
        sub: "MCP server and skill, one install",
        code: true,
      },
      { title: serverPackage, sub: "Pinned version", code: true },
      { title: snapshotPackage, sub: "Embedded snapshot", code: true },
    ];
  }, [install, client]);

  const pluginNote = hasPlugin
    ? undefined
    : (client.noPluginReason ??
      `The setup page lists no plugin install for ${client.name}.`);

  return (
    <SheetGrid className={s.gridAi}>
      <SectionHead title="AI setup" as="h1" order={0} />

      <Cell
        className={a.compare}
        order={1}
        as="section"
        label="Choose how to install"
      >
        <h2 className={a.cellTitle}>Choose how to install</h2>
        <div className={a.compareWide} data-site-install-compare="">
          <table className={a.compareTable}>
            <caption className={a.srOnly}>
              Plugin, MCP server only, and Skill only compared
            </caption>
            <colgroup>
              <col className={a.labelCol} />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                <td />
                {INSTALLS.map((item) => (
                  <th
                    key={item.id}
                    scope="col"
                    className={
                      item.column === column ? a.selectedCol : undefined
                    }
                    aria-current={item.column === column ? "true" : undefined}
                  >
                    <span className={a.colHead}>
                      {item.label}
                      <InfoTip id={item.info} label={item.label} />
                    </span>
                    {item.id === "plugin" && !hasPlugin ? (
                      <span className={a.unavailable}>
                        Not for {client.name}
                      </span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {guide.comparison.map((row) => (
                <tr key={row.label}>
                  <th scope="row">
                    {row.label}
                    {row.label === "Context cost" ? (
                      <InfoTip id="ai.contextCost" label="Context cost" />
                    ) : null}
                  </th>
                  {INSTALLS.map((item) => (
                    <td
                      key={item.id}
                      className={
                        item.column === column ? a.selectedCol : undefined
                      }
                    >
                      {row[item.column]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={a.compareNarrow}>
          <p className={a.narrowPath}>
            {INSTALLS.find((item) => item.column === column)?.label}
            <InfoTip
              id={
                INSTALLS.find((item) => item.column === column)?.info ??
                "ai.mcp"
              }
              label="This install path"
            />
          </p>
          <dl>
            {guide.comparison.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row[column]}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* The page's last sentence points at its own heading; the disclosure below replaces it. */}
        <p className={a.subdued}>
          {guide.pluginNotLighter.replace(
            /\s*See "[^"]+" for the full list\.$/,
            "",
          )}
        </p>
      </Cell>

      <Cell as="figure" className={s.figure} order={2}>
        <div className={s.drawingFrame} ref={figRef}>
          {figWidth > 0 ? (
            <McpAssembly parts={parts} active={1} width={figWidth} />
          ) : null}
        </div>
        <Caption
          title={`${client.name}, ${INSTALLS.find((i) => i.id === install)?.label.toLowerCase()}`}
          meta={`${parts.length} parts`}
        />
      </Cell>

      <Cell className={s.steps} order={3} as="section" label="Setup steps">
        <Choice
          legend="Client"
          value={client.id}
          options={page.clients.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(id) => go({ client: id, install })}
        />
        <Choice<AiInstall>
          legend="Install"
          value={install}
          options={INSTALLS.map((item) => ({
            value: item.id,
            label: item.label,
            disabled: item.id === "plugin" && !hasPlugin,
          }))}
          onChange={(next) => go({ client: client.id, install: next })}
          note={pluginNote}
        />
        {install === "plugin" ? (
          <Note
            tone="notice"
            lead="Install the plugin from one marketplace only."
          >
            <p>
              <InlineMarkdown
                text={guide.duplicateWarning.replace(
                  /^Install it once, from one place\.\s*/,
                  "",
                )}
              />
            </p>
          </Note>
        ) : null}
        <ol className={s.stepList} key={`${client.id}-${install}`}>
          {install === "mcp" ? <McpSteps client={client} /> : null}
          {install === "plugin"
            ? client.pluginSteps.map((step, i) => (
                <li key={i}>
                  {step.href ? (
                    <ExternalLink className={s.stepTitle} href={step.href}>
                      {step.label}
                    </ExternalLink>
                  ) : (
                    <>
                      <span className={s.stepTitle}>{step.label}</span>
                      {step.code ? (
                        <CopyBlock
                          code={step.code}
                          label="Copy"
                          primary={i === 0}
                        />
                      ) : null}
                    </>
                  )}
                </li>
              ))
            : null}
          {install === "skill" ? (
            <>
              <li>
                <span className={s.stepTitle}>
                  Add the skill to your project
                </span>
                <CopyBlock
                  code={guide.skill.add}
                  label="Copy command"
                  primary
                />
                <span className={a.subdued}>
                  To skip the prompts, name the skill and your agent:
                </span>
                <CopyBlock
                  code={guide.skill.addForAgent}
                  label="Copy command"
                />
                <span className={a.subdued}>
                  <InlineMarkdown text={guide.skill.folder} />
                </span>
              </li>
              {client.skillSteps.map((step, i) => (
                <li key={`skill-${i}`}>
                  <span className={s.stepTitle}>{step.label}</span>
                  {step.code ? (
                    <CopyBlock code={step.code} label="Copy" />
                  ) : null}
                </li>
              ))}
              {client.needsMcpWithSkill ? (
                <li>
                  <span className={s.stepTitle}>
                    Add the MCP server as well
                  </span>
                  <span className={s.stepDetail}>{client.location}</span>
                  <CopyBlock code={client.config} label="Copy config" />
                  <span className={a.subdued}>{restartNote}</span>
                </li>
              ) : null}
            </>
          ) : null}
          {prompt ? (
            <li>
              <span className={s.stepTitle}>Start a new session and ask</span>
              <q className={s.prompt}>{prompt}</q>
            </li>
          ) : null}
        </ol>
        {install === "skill" ? (
          <div className={a.disclosures}>
            <Disclosure
              label={`What the skill can't do (${guide.skill.limits.length})`}
            >
              <p className={a.subdued}>
                Use the MCP server or the plugin for these:
              </p>
              <ul className={a.list}>
                {guide.skill.limits.map((limit) => (
                  <li key={limit}>{limit}</li>
                ))}
              </ul>
            </Disclosure>
            <Disclosure label="Run lookups yourself">
              <CopyBlock code={guide.skill.lookups} label="Copy commands" />
              <p className={a.subdued}>{guide.skill.snapshotNote}</p>
            </Disclosure>
          </div>
        ) : null}
        {install === "plugin" ? (
          <div className={a.disclosures}>
            {/Copilot app/.test(client.name) ? (
              <Disclosure label="Didn't work?">
                <ul className={a.list}>
                  {guide.troubleshooting.map((item) => (
                    <li key={item}>
                      <InlineMarkdown text={item} />
                    </li>
                  ))}
                </ul>
                <p>
                  <InlineMarkdown text={guide.manualInstall} />
                </p>
              </Disclosure>
            ) : null}
            {update ? (
              <Disclosure label="Update the plugin">
                <p className={a.subdued}>{guide.updateLead}</p>
                <p>
                  <InlineMarkdown text={update.text} />
                </p>
              </Disclosure>
            ) : null}
          </div>
        ) : null}
      </Cell>

      <SectionHead
        title="Try it"
        order={4}
        aside={
          <p className={s.sectionMeta}>
            {guide.prompts.length} examples from the setup page
          </p>
        }
      />
      <Cell order={5} className={a.tryCell}>
        <ul className={a.prompts}>
          {guide.prompts.map((item) => (
            <li key={item.label} className={a.promptCard}>
              <div className={a.promptCardHead}>
                <span className={a.promptLabel}>{item.label}</span>
                {item.prompt ? (
                  <CopyButton
                    text={item.prompt}
                    label={`Copy prompt: ${item.prompt}`}
                  />
                ) : (
                  <swc-badge size="s" variant="neutral" subtle>
                    Overview
                  </swc-badge>
                )}
              </div>
              {item.prompt ? (
                <p className={a.promptText}>
                  <q>{capitalize(item.prompt)}</q>
                </p>
              ) : (
                <p className={a.promptDesc}>{capitalize(item.text)}</p>
              )}
            </li>
          ))}
        </ul>
        {guide.scope ? (
          <Note tone="info" lead={splitScope(guide.scope).lead}>
            {splitScope(guide.scope).rest ? (
              <p>{splitScope(guide.scope).rest}</p>
            ) : null}
          </Note>
        ) : null}
      </Cell>

      <Cell order={6} className={a.half} as="section" label="Data and limits">
        <h2 className={a.cellTitle}>Data and limits</h2>
        <ul className={a.list}>
          {guide.dataLimits.map((line, i) => (
            <li key={line}>
              <InlineMarkdown text={line} />
              {i === 0 ? (
                <InfoTip id="ai.readOnly" label="Read-only tools" />
              ) : null}
              {i === 1 ? (
                <InfoTip id="ai.dataVersion" label="Data version" />
              ) : null}
            </li>
          ))}
        </ul>
      </Cell>
      <Cell
        order={7}
        className={a.half}
        as="section"
        label="Other AI resources"
      >
        <h2 className={a.cellTitle}>Other AI resources</h2>
        <ul className={a.list}>
          {guide.resources.map((item) => (
            <li key={item.href}>
              <ExternalLink href={item.href}>{item.label}</ExternalLink>
              {item.label === "llms.txt" ? (
                <InfoTip id="ai.llms" label="llms.txt" />
              ) : null}
            </li>
          ))}
        </ul>
        <p className={a.subdued}>
          Packages, the design-data CLI, and web tools are on{" "}
          <button
            type="button"
            className={s.textButton}
            onClick={() => navigate({ scene: "guides" })}
          >
            Guides and tools
          </button>
          .
        </p>
      </Cell>
    </SheetGrid>
  );
}
