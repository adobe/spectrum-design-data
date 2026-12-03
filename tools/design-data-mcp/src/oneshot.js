// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { createDesignDataTools } from "./tools/design-data.js";

function writeUnique(dir, name, data) {
  const base = `${name}-${Date.now()}-${process.pid}`;
  for (let i = 0; ; i++) {
    const path = join(dir, `${base}${i ? `-${i}` : ""}.png`);
    try {
      writeFileSync(path, data, { flag: "wx" });
      return path;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }
}

/**
 * One-shot CLI: `list` prints tool names, `call <tool> [json-args]` prints the
 * tool result as JSON. Returns the process exit code; writes to the given streams.
 */
export async function runOneShot(
  argv,
  { stdout = process.stdout, stderr = process.stderr, outDir = tmpdir() } = {},
) {
  const [command, name, rawArgs] = argv;
  const tools = createDesignDataTools();

  if (command === "list") {
    stdout.write(tools.map((t) => t.name).join("\n") + "\n");
    return 0;
  }

  if (command !== "call" || !name) {
    stderr.write("Usage: design-data-mcp call <tool> [json-args] | list\n");
    return 2;
  }

  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    stderr.write(`Unknown tool: ${name}. Run "list" to see tool names.\n`);
    return 1;
  }

  let args = {};
  if (rawArgs !== undefined && rawArgs !== "") {
    try {
      args = JSON.parse(rawArgs);
    } catch (err) {
      stderr.write(`Invalid JSON arguments: ${err.message}\n`);
      return 2;
    }
    if (args === null || typeof args !== "object" || Array.isArray(args)) {
      stderr.write("Arguments must be a JSON object.\n");
      return 2;
    }
  }

  try {
    const result = await tool.handler(args);
    if (result && Array.isArray(result.content)) {
      const out = result.content.map((part) => {
        if (part.type !== "image") return part;
        const path = writeUnique(
          outDir,
          name,
          Buffer.from(part.data, "base64"),
        );
        return { type: "image", mimeType: part.mimeType, path };
      });
      stdout.write(JSON.stringify({ content: out }, null, 2) + "\n");
    } else {
      stdout.write(JSON.stringify(result, null, 2) + "\n");
    }
    return 0;
  } catch (err) {
    stderr.write(`${err.message}\n`);
    return 1;
  }
}
