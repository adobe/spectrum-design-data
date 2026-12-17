// Copyright 2026 Adobe. All rights reserved.
// Pure helpers over .ai/inventory.json and the live /ai/ page source (docs/site/src/pages/ai.md).
// Every command and config shown in the AI sheet comes out of these parsers, never from new text.

export interface InventoryProject {
  path: string;
  kind: string;
  audience: "consumer" | "maintainer" | "demo";
  lifecycle: "active" | "incubating" | "deprecated" | "one-time";
  published: boolean;
  summary: string;
}

export function splitInventory(projects: readonly InventoryProject[]) {
  const shown = projects.filter(
    (p) =>
      p.audience === "consumer" &&
      (p.lifecycle === "active" || p.lifecycle === "incubating") &&
      p.published,
  );
  const deprecated = projects.filter((p) => p.lifecycle === "deprecated");
  const maintainer = projects.filter((p) => p.audience === "maintainer");
  const demo = projects.filter((p) => p.audience === "demo");
  const unpublished = projects.filter(
    (p) =>
      p.audience === "consumer" && p.lifecycle !== "deprecated" && !p.published,
  );
  return { shown, deprecated, maintainer, demo, unpublished };
}

export interface Fence {
  lang: string;
  code: string;
  // The nearest non-empty line above the fence, which names what the block is for.
  lead: string;
}

export function fences(markdown: string): Fence[] {
  const lines = markdown.split("\n");
  const result: Fence[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^```(\w*)\s*$/.exec(lines[i]);
    if (!open) continue;
    let end = i + 1;
    while (end < lines.length && !/^```\s*$/.test(lines[end])) end++;
    let leadIndex = i - 1;
    while (leadIndex >= 0 && lines[leadIndex].trim() === "") leadIndex--;
    result.push({
      lang: open[1],
      code: lines.slice(i + 1, end).join("\n"),
      lead: lines[leadIndex] ?? "",
    });
    i = end;
  }
  return result;
}

export interface ClientSetup {
  id: string;
  name: string;
  location: string;
  // A one-line command the page offers instead of editing the file, when it gives one.
  command?: string;
  config: string;
  pluginSteps: { label: string; code?: string; href?: string }[];
  // A client-specific skill-only install the page names (Cursor's Remote Rule), beside npx skills add.
  skillSteps: { label: string; code?: string; href?: string }[];
  // The page says this client's skill install has no bundled MCP server, so add the server too.
  needsMcpWithSkill: boolean;
  // Why the plugin path is unavailable, in the page's words when it gives a reason.
  noPluginReason?: string;
}

const stripMarkdown = (text: string) =>
  text.replace(/\*\*/g, "").replace(/`/g, "").trim();

function tableRows(markdown: string, header: RegExp) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => header.test(line));
  if (start < 0) return [];
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    rows.push(
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  }
  return rows;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z]+/g, "-")
    .replace(/^-|-$/g, "");

export function parseAiPage(markdown: string): {
  clients: ClientSetup[];
  mcpConfig: string;
} {
  const blocks = fences(markdown);
  const mcpConfig = blocks.find((block) => block.lang === "json")?.code ?? "";
  const pluginFor = (leadPattern: RegExp) =>
    blocks
      .filter((block) => leadPattern.test(block.lead))
      .map((block) => ({ label: "Run", code: block.code }));

  const appLinks = [
    ...markdown.matchAll(
      /\d\.\s+\[\*\*(.+?)\*\*\]\((https:\/\/github\.com\/copilot\/app\/launch[^)]+)\)/g,
    ),
  ].map((match) => ({ label: match[1], href: match[2] }));

  const clients = tableRows(
    markdown,
    /^\|\s*Tool\s*\|\s*Config location\s*\|/,
  ).map<ClientSetup>(([tool, where]) => {
    const name = stripMarkdown(tool).replace(/\s*\(desktop\)$/, "");
    const command = /run `([^`]+)`/.exec(where)?.[1];
    const usesServersKey = /root key is `servers`/.test(where);
    const location = stripMarkdown(
      where
        .replace(/,? or run `[^`]+`/, "")
        .replace(/\s*\(note the root key[^)]*\)/, ""),
    );
    const config = usesServersKey
      ? mcpConfig.replace('"mcpServers"', '"servers"')
      : mcpConfig;
    let pluginSteps: ClientSetup["pluginSteps"] = [];
    let skillSteps: ClientSetup["skillSteps"] = [];
    let needsMcpWithSkill = false;
    let noPluginReason: string | undefined;
    if (/^Claude Code/.test(name))
      pluginSteps = pluginFor(/^\*\*Claude Code:\*\*/);
    else if (/Copilot app/.test(name)) pluginSteps = appLinks;
    else if (/^Cursor/.test(name)) {
      // The page lists Cursor's Remote Rule under the plugin heading, but calls it "skill only, no
      // bundled MCP server", so it belongs to the skill path.
      const note = /\*\*Cursor\*\* \(([^)]+)\)/.exec(markdown)?.[1] ?? "";
      skillSteps = pluginFor(/Remote Rule/).map((step) => ({
        ...step,
        label:
          "Or add it in Cursor: Settings → Rules → Add rule → Remote rule (GitHub)",
      }));
      needsMcpWithSkill = /no bundled MCP server/.test(note);
      noPluginReason = note
        ? `${name} installs the skill only, with no bundled MCP server. Use Skill only, and add the MCP server as well.`
        : undefined;
    }
    return {
      id: slug(name),
      name,
      location,
      command,
      config,
      pluginSteps,
      skillSteps,
      needsMcpWithSkill,
      noPluginReason,
    };
  });

  // The Copilot CLI plugin block sits under a paragraph, so find it by its first command.
  const cli = clients.find((client) => /Copilot CLI/.test(client.name));
  if (cli) {
    const block = blocks.find((b) =>
      b.code.startsWith("copilot plugin marketplace add"),
    );
    cli.pluginSteps = block ? [{ label: "Run", code: block.code }] : [];
  }
  return { clients, mcpConfig };
}

// Quoted phrases from the page that check a new session can reach the tools.
export function verificationPrompt(markdown: string) {
  return /for example, "([^"]+)"\)/.exec(markdown)?.[1].replace(/\s+/g, " ");
}

// The rest of the live /ai/ page, parsed so AI setup reaches parity without new wording.

// The text of one `## ` section, without its heading.
export function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex(
    (line) => line.startsWith("## ") && line.slice(3).trim() === heading,
  );
  if (start < 0) return "";
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join("\n")
    .trim();
}

// Top-level `- ` bullets after the first line matching `after`, joined across wrapped lines.
function bulletsAfter(text: string, after: RegExp): string[] {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => after.test(line));
  if (start < 0) return [];
  const items: string[] = [];
  let i = start + 1;
  while (i < lines.length && lines[i].trim() === "") i++;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("- ")) items.push(line.slice(2).trim());
    else if (/^\s+\S/.test(line) && items.length)
      items[items.length - 1] += ` ${line.trim()}`;
    else break;
  }
  return items;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export interface InstallComparisonRow {
  label: string;
  plugin: string;
  mcp: string;
  skill: string;
}

export interface AiGuide {
  comparison: InstallComparisonRow[];
  pluginNotLighter: string;
  skill: {
    add: string;
    addForAgent: string;
    lookups: string;
    folder: string;
    limits: string[];
    snapshotNote: string;
  };
  duplicateWarning: string;
  troubleshooting: string[];
  manualInstall: string;
  updates: { client: string; text: string }[];
  updateLead: string;
  prompts: { label: string; prompt?: string; text: string }[];
  scope: string;
  dataLimits: string[];
  resources: { label: string; href: string; text: string }[];
}

export function parseAiGuide(markdown: string): AiGuide {
  const blocks = fences(markdown);
  const comparison = tableRows(
    markdown,
    /^\|\s*\|\s*`spectrum-design-data` plugin/,
  ).map(([label, plugin, mcp, skill]) => ({
    label: stripMarkdown(label),
    plugin: stripMarkdown(plugin),
    mcp: stripMarkdown(mcp),
    skill: stripMarkdown(skill),
  }));
  const versus = section(markdown, "Plugin vs. MCP server");
  const pluginNotLighter = oneLine(
    versus.split("\n\n").find((p) => p.startsWith("The plugin is not")) ?? "",
  );

  const skillText = section(markdown, "Install the skill with npx");
  const skillBlocks = blocks.filter((b) => skillText.includes(b.code));
  const add =
    skillBlocks
      .find(
        (b) => b.code.trim() === "npx skills add adobe/spectrum-design-data",
      )
      ?.code.trim() ?? "";
  const addForAgent =
    skillBlocks.find((b) => b.code.includes("--skill"))?.code.trim() ?? "";
  const lookups =
    skillBlocks.find((b) => b.code.includes("lookup.mjs"))?.code.trim() ?? "";
  const folder = oneLine(
    skillText.split("\n\n").find((p) => p.startsWith("The installer picks")) ??
      "",
  );
  const snapshotNote = oneLine(
    skillText.split("\n\n").find((p) => p.startsWith("The snapshot is")) ?? "",
  );
  const limits = bulletsAfter(skillText, /^The skill alone can't do these/).map(
    oneLine,
  );

  const pluginText = section(markdown, "Install the plugin");
  const duplicateWarning = oneLine(
    pluginText.split("\n\n").find((p) => p.startsWith("Install it once")) ?? "",
  );
  const troubleshooting = bulletsAfter(pluginText, /^Didn't work\?/).map(
    oneLine,
  );
  const manualInstall = oneLine(
    pluginText
      .split("\n\n")
      .find((p) => p.startsWith("To do the same by hand")) ?? "",
  );

  const updateText = section(markdown, "Update the plugin");
  const updates = bulletsAfter(updateText, /needs a restart\):$/).flatMap(
    (item) => {
      const m = /^\*\*(.+?):\*\*\s*(.+)$/.exec(item);
      return m ? [{ client: m[1], text: m[2] }] : [];
    },
  );
  const updateLead = oneLine(updateText.split("\n\n")[0] ?? "");

  const doText = section(markdown, "What you can do with it");
  const prompts = bulletsAfter(doText, /^\*\*Look things up\*\*/).flatMap(
    (item) => {
      const m = /^\*\*(.+?):\*\*\s*(.+)$/.exec(item);
      if (!m) return [];
      const quote = /"([^"]+)"/.exec(m[2])?.[1];
      return [
        { label: m[1], prompt: quote ? oneLine(quote) : undefined, text: m[2] },
      ];
    },
  );
  const scope = oneLine(
    doText
      .split("\n\n")
      .find((p) => p.startsWith("It answers from the data")) ?? "",
  );

  const dataLimits = oneLine(section(markdown, "Data and limits"))
    .split(/(?<=\.)\s+(?=[A-Z])/)
    .filter(Boolean);

  const resources = section(markdown, "Other AI resources")
    .split("\n")
    .flatMap((line) => {
      const link = /\[([^\]]+)\]\((https:[^)]+)\)/.exec(line);
      if (!link) return [];
      return [
        {
          label: /^- \*\*(.+?)\*\*/.exec(line)?.[1] ?? link[1],
          href: link[2],
          text: oneLine(line.replace(/^- /, "")),
        },
      ];
    });

  return {
    comparison,
    pluginNotLighter,
    skill: { add, addForAgent, lookups, folder, limits, snapshotNote },
    duplicateWarning,
    troubleshooting,
    manualInstall,
    updates,
    updateLead,
    prompts,
    scope,
    dataLimits,
    resources,
  };
}
