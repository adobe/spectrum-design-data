// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const LEGACY_PREFIX = "https://spectrum.adobe.com/page/";
const RSP_SLUGS = new Set([
  "accordion",
  "action-bar",
  "action-button",
  "action-group",
  "alert-dialog",
  "avatar",
  "avatar-group",
  "badge",
  "breadcrumbs",
  "button",
  "button-group",
  "calendar",
  "cards",
  "checkbox",
  "checkbox-group",
  "close-button",
  "color-area",
  "color-handle-and-loupe",
  "color-slider",
  "color-wheel",
  "combo-box",
  "contextual-help",
  "date-picker",
  "divider",
  "drop-zone",
  "field-label",
  "help-text",
  "illustrated-message",
  "inline-alert",
  "link",
  "list-view",
  "menu",
  "meter",
  "number-field",
  "picker",
  "popover",
  "progress-bar",
  "progress-circle",
  "radio-button",
  "radio-group",
  "search-field",
  "segmented-control",
  "select-box",
  "side-navigation",
  "slider",
  "standard-dialog",
  "status-light",
  "swatch",
  "swatch-group",
  "switch",
  "table",
  "tabs",
  "tag",
  "tag-group",
  "takeover-dialog",
  "text-area",
  "text-field",
  "thumbnail",
  "toast",
  "tooltip",
  "tree-view",
]);
const RSP_ALIASES = new Map([
  ["card", "cards"],
  ["color-handle", "color-handle-and-loupe"],
  ["color-loupe", "color-handle-and-loupe"],
  ["in-field-progress-circle", "progress-circle"],
  ["in-line-alert", "inline-alert"],
  ["select-box-group", "select-box"],
]);
const DESIGN_ONLY_SLUGS = new Set([
  "alert-banner",
  "coach-indicator",
  "coach-mark",
  "rating",
  "standard-panel",
  "steplist",
  "tag-field",
]);
const TYPOGRAPHY_SLUGS = new Set([
  "body",
  "code",
  "detail",
  "heading",
  "title",
]);
const NO_PUBLIC_DOCS = new Set([
  "bar-panel",
  "clear-button",
  "color-control",
  "date-field",
  "field",
  "in-field-button",
  "opacity-checkerboard",
  "segmented-text-field",
  "stack-item",
  "time-field",
]);
const DEFAULT_COMPONENTS_DIR = fileURLToPath(
  new URL("../components/", import.meta.url),
);
const args = process.argv.slice(2);
const modes = args.filter((arg) => arg === "--apply" || arg === "--check");
const componentsArg = args.indexOf("--components-dir");

if (modes.length !== 1 || (componentsArg !== -1 && !args[componentsArg + 1])) {
  console.error(
    "Usage: node migrate-component-doc-urls.mjs --apply|--check [--components-dir <dir>]",
  );
  process.exit(2);
}

const mode = modes[0];
const componentsDir =
  componentsArg === -1
    ? DEFAULT_COMPONENTS_DIR
    : resolve(args[componentsArg + 1]);

function resolveTarget(name, currentUrl) {
  const rspSlug = RSP_ALIASES.get(name) ?? name;
  if (RSP_SLUGS.has(rspSlug))
    return `https://spectrum.adobe.com/web/rsp/components/${rspSlug}`;
  if (DESIGN_ONLY_SLUGS.has(name))
    return `https://spectrum.adobe.com/web/design-only/components/${name}`;
  if (TYPOGRAPHY_SLUGS.has(name))
    return "https://spectrum.adobe.com/foundations/typography/typography-system";
  if (currentUrl && !currentUrl.startsWith(LEGACY_PREFIX)) return currentUrl;
  if (currentUrl?.startsWith(LEGACY_PREFIX) && !NO_PUBLIC_DOCS.has(name)) {
    throw new Error(
      `No replacement mapping for legacy documentation URL on ${name}`,
    );
  }
  return undefined;
}

function rewriteDocumentationUrl(source, component, targetUrl) {
  const currentUrl = component.meta?.documentationUrl;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const propertyIndex = lines.findIndex((line) =>
    line.trimStart().startsWith('"documentationUrl":'),
  );

  if (currentUrl === targetUrl) return source;
  if (propertyIndex === -1) {
    throw new Error(
      `Cannot find documentationUrl property for ${component.name}`,
    );
  }

  if (targetUrl === undefined) {
    const metaKeys = Object.keys(component.meta ?? {});
    if (metaKeys.at(-1) === "documentationUrl" && metaKeys.length > 1) {
      const previousLine = lines[propertyIndex - 1];
      const trimmedPreviousLine = previousLine?.trimEnd();
      if (!trimmedPreviousLine?.endsWith(",")) {
        throw new Error(
          `Cannot remove trailing documentationUrl for ${component.name}`,
        );
      }
      lines[propertyIndex - 1] =
        `${trimmedPreviousLine.slice(0, -1)}${previousLine.slice(trimmedPreviousLine.length)}`;
    }
    lines.splice(propertyIndex, 1);
  } else {
    const line = lines[propertyIndex];
    const currentValue = JSON.stringify(currentUrl);
    const valueIndex = line.indexOf(currentValue, line.indexOf(":") + 1);
    if (valueIndex === -1) {
      throw new Error(
        `Cannot find current documentationUrl value for ${component.name}`,
      );
    }
    lines[propertyIndex] =
      `${line.slice(0, valueIndex)}${JSON.stringify(targetUrl)}${line.slice(valueIndex + currentValue.length)}`;
  }

  const rewritten = lines.join(newline);
  const parsed = JSON.parse(rewritten);
  if (parsed.meta?.documentationUrl !== targetUrl) {
    throw new Error(
      `Rewritten documentationUrl did not validate for ${component.name}`,
    );
  }
  return rewritten;
}

const files = (await readdir(componentsDir))
  .filter((file) => file.endsWith(".json"))
  .sort();
const changes = [];
let liveCount = 0;
let deprecatedCount = 0;
let mappedCount = 0;
let omittedCount = 0;
let unchangedCount = 0;
const targetUrls = new Set();

for (const file of files) {
  const filePath = join(componentsDir, file);
  const source = await readFile(filePath, "utf8");
  const component = JSON.parse(source);
  if (component.lifecycle?.deprecatedIn) {
    deprecatedCount += 1;
    continue;
  }

  liveCount += 1;
  const targetUrl = resolveTarget(
    component.name,
    component.meta?.documentationUrl,
  );
  if (targetUrl) mappedCount += 1;
  else omittedCount += 1;
  if (targetUrl) targetUrls.add(targetUrl);

  if (component.meta?.documentationUrl === targetUrl) {
    unchangedCount += 1;
    continue;
  }

  changes.push({
    filePath,
    file,
    actual: component.meta?.documentationUrl,
    targetUrl,
    rewritten: rewriteDocumentationUrl(source, component, targetUrl),
  });
}

if (
  files.length !== 97 ||
  liveCount !== 86 ||
  deprecatedCount !== 11 ||
  mappedCount !== 76 ||
  omittedCount !== 10 ||
  targetUrls.size !== 69
) {
  throw new Error(
    `Unexpected corpus shape: files=${files.length}, live=${liveCount}, deprecated=${deprecatedCount}, mapped=${mappedCount}, omitted=${omittedCount}, targets=${targetUrls.size}`,
  );
}

if (mode === "--check" && changes.length) {
  console.error(
    JSON.stringify(
      {
        mode,
        files: files.length,
        live: liveCount,
        deprecated: deprecatedCount,
        mapped: mappedCount,
        omitted: omittedCount,
        uniqueTargets: targetUrls.size,
        mismatches: changes.length,
        unchanged: unchangedCount,
        examples: changes.slice(0, 20).map(({ file, actual, targetUrl }) => ({
          file,
          actual: actual ?? "(omitted)",
          expected: targetUrl ?? "(omitted)",
        })),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} else {
  if (mode === "--apply") {
    for (const change of changes)
      await writeFile(change.filePath, change.rewritten);
  }

  console.log(
    JSON.stringify(
      {
        mode,
        files: files.length,
        live: liveCount,
        deprecated: deprecatedCount,
        mapped: mappedCount,
        omitted: omittedCount,
        uniqueTargets: targetUrls.size,
        changed: mode === "--apply" ? changes.length : 0,
        updated:
          mode === "--apply"
            ? changes.filter(({ targetUrl }) => targetUrl).length
            : 0,
        removed:
          mode === "--apply"
            ? changes.filter(({ targetUrl }) => !targetUrl).length
            : 0,
        unchanged: unchangedCount,
        mismatches: mode === "--check" ? 0 : undefined,
      },
      null,
      2,
    ),
  );
}
