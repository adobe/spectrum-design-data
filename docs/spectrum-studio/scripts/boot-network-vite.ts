// Copyright 2026 Adobe. All rights reserved.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { transformWithOxc, type Plugin } from "vite";

/** Where index.html asks for the boot network script. */
export const BOOT_NETWORK_PLACEHOLDER = "<!-- studio-boot-network -->";

const SOURCE = fileURLToPath(new URL("../src/bootNetwork.ts", import.meta.url));

/**
 * The boot network written as a plain inline script. A file or module script would wait for a
 * download (Vite also fetches inline module scripts separately), so this is the only way it can
 * start on the very first frame. `dismissBootLoader` stops it through `window.__studioBootStop`.
 */
export async function bootNetworkScript() {
  const source = await readFile(SOURCE, "utf8");
  const { code } = await transformWithOxc(source, SOURCE);
  const body = code.replace(/^export\s+/gm, "");
  return `<script>(function(){try{${body}\nwindow.__studioBootStop=startBootNetwork(document.getElementById("studio-boot"));}catch(error){console.error(error);}})();</script>`;
}

export function bootNetworkPlugin(): Plugin {
  return {
    name: "studio-boot-network",
    async transformIndexHtml(html) {
      if (!html.includes(BOOT_NETWORK_PLACEHOLDER)) return html;
      const script = await bootNetworkScript();
      // A function replacement keeps `$` sequences in the script literal.
      return html.replace(BOOT_NETWORK_PLACEHOLDER, () => script);
    },
  };
}
