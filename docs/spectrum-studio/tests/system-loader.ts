// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  LOADER_GAP,
  loaderChainTimeline,
  loaderEdgeBox,
  loaderEdgePath,
  loaderGrid,
  loaderKeyframes,
  planLoaderChain,
  planLoaderCycle,
  startSystemLoader,
} from "../src/components/systemLoaderAnimation";
import { readFileSync } from "node:fs";
import {
  BOOT_ENTER_DURATION,
  BOOT_FADE_DURATION,
  BOOT_LOADER_ID,
  dismissBootLoader,
} from "../src/bootLoader";
import {
  BOOT_NETWORK,
  bootNetworkTimeline,
  planBootNetwork,
  startBootNetwork,
} from "../src/bootNetwork";
import {
  BOOT_NETWORK_PLACEHOLDER,
  bootNetworkScript,
} from "../scripts/boot-network-vite";

function sequence(values: number[]) {
  let index = 0;
  return () => values[index++ % values.length];
}

const dialog = loaderGrid(440, 240);
assert.equal(dialog.columns, 28);
assert.equal(dialog.rows, 16);
assert.equal(dialog.left, (440 - 27 * LOADER_GAP) / 2);

for (const random of [() => 0, () => 0.999, Math.random]) {
  for (const grid of [dialog, loaderGrid(1200, 800)]) {
    const nodes = planLoaderChain(grid, 3, random);
    assert.equal(nodes.length, 4, "Three nodes plus the forked output.");
    assert.deepEqual(
      nodes.map((node) => node.kind),
      ["base", "alias", "output", "output"],
    );
    assert.equal(nodes[3].parent, 1, "The fork leaves from the alias.");
    for (const node of nodes) {
      assert(
        node.x >= 0 &&
          node.x <= grid.left * 2 + (grid.columns - 1) * LOADER_GAP,
      );
      assert(node.y >= grid.top + 2 * LOADER_GAP - 0.001);
      assert(node.y <= grid.top + (grid.rows - 3) * LOADER_GAP + 0.001);
      assert.equal(
        (node.x - grid.left) % LOADER_GAP,
        0,
        "Nodes sit on grid dots.",
      );
      assert.equal(
        (node.y - grid.top) % LOADER_GAP,
        0,
        "Nodes sit on grid dots.",
      );
      if (node.parent >= 0)
        assert(node.x > nodes[node.parent].x, "Values flow left to right.");
    }
    assert.notEqual(nodes[2].y, nodes[3].y, "Fork outputs take separate rows.");
  }
}

const middle = planLoaderChain(dialog, 3, () => 0.5);
const left = Math.min(...middle.map((node) => node.x));
const right = Math.max(...middle.map((node) => node.x));
assert(
  Math.abs(
    left -
      dialog.left -
      (dialog.left + (dialog.columns - 1) * LOADER_GAP - right),
  ) <=
    2 * LOADER_GAP,
  "The chain is centered.",
);
assert.deepEqual(
  planLoaderChain(dialog, 3, sequence([0.2, 0.7, 0.4])),
  planLoaderChain(dialog, 3, sequence([0.2, 0.7, 0.4])),
  "The same random sequence gives the same chain.",
);

const [base, alias] = middle;
assert.match(
  loaderEdgePath(base, alias),
  new RegExp(`^M${base.x + 6},${base.y} C`),
  "Lines stop short of the node they leave.",
);
assert(loaderEdgePath(base, alias).endsWith(`${alias.x - 5.5},${alias.y}`));

const { starts, fadeStart, end } = loaderChainTimeline(middle);
assert.equal(starts[0], 0);
assert(starts[1] > starts[0] && starts[2] > starts[1]);
assert.equal(starts[2], starts[3], "Both outputs resolve together.");
assert(fadeStart > starts[2] && end > fadeStart);

const edge = loaderEdgeBox(base, alias);
assert.equal(edge.left, base.x + 4);
assert.equal(edge.width, alias.x - 3.5 - 2 - (base.x + 6) + 4);
assert.equal(edge.top, Math.min(base.y, alias.y) - 2);

const cycle = planLoaderCycle(dialog, sequence([0.2, 0.7, 0.4, 0.9]));
assert.equal(cycle.chains.length, 4);
cycle.chains.forEach((chain, index) => {
  const next = cycle.chains[index + 1]?.at ?? cycle.duration;
  assert(next >= chain.at + chain.timeline.end, "Chains never overlap.");
});

const keyframes = loaderKeyframes(
  [
    { at: 300, opacity: 0, easing: "ease-in" },
    { at: 100, opacity: 1 },
  ],
  1000,
);
assert.deepEqual(
  keyframes.map((frame) => [frame.offset, frame.opacity]),
  [
    [0, 1],
    [0.1, 1],
    [0.3, 0],
    [1, 0],
  ],
  "Frames are sorted and held to both ends of the loop.",
);

// The runtime with a tiny fake DOM: loads block the page while the loader shows, so it may only
// animate opacity and transform, and must not depend on timers.
class FakeElement {
  style: Record<string, unknown> = { setProperty() {} };
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  className = "";
  append(...children: FakeElement[]) {
    this.children.push(...children);
  }
  setAttribute() {}
  replaceChildren() {
    this.children = [];
  }
  get firstElementChild() {
    return this.children[0];
  }
  animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ frames, options });
    return { cancel: () => cancelled++ };
  }
}
const played: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
let cancelled = 0;
let reducedMotion = false;
Object.assign(globalThis, {
  document: {
    createElement: () => new FakeElement(),
    createElementNS: () => new FakeElement(),
  },
  window: {
    matchMedia: () => ({
      matches: reducedMotion,
      addEventListener() {},
      removeEventListener() {},
    }),
  },
  setTimeout: () => assert.fail("The loader must not use timers."),
});
function fakeRoot() {
  const layer = new FakeElement();
  const spot = new FakeElement();
  spot.append(new FakeElement());
  const root = Object.assign(new FakeElement(), {
    clientWidth: 440,
    clientHeight: 240,
    querySelector: (selector: string) =>
      selector === ".systemLoaderChains" ? layer : spot,
  });
  return { root: root as unknown as HTMLElement, layer };
}

const running = fakeRoot();
const stop = startSystemLoader(running.root, sequence([0.3, 0.6, 0.1]));
assert(played.length > 40, "Chains and spotlight are animated.");
for (const { frames, options } of played) {
  assert.equal(options.iterations, Infinity);
  for (const frame of frames)
    for (const key of Object.keys(frame))
      assert(
        ["offset", "easing", "opacity", "transform"].includes(key),
        `Only opacity and transform animate, not ${key}.`,
      );
}
assert(running.layer.children.length > 0);
stop();
assert.equal(cancelled, played.length, "Stopping cancels every animation.");
assert.equal(running.layer.children.length, 0);

played.length = 0;
reducedMotion = true;
const still = fakeRoot();
startSystemLoader(still.root, sequence([0.3, 0.6, 0.1]))();
assert.equal(played.length, 0, "Reduced motion draws a still chain.");

// The app's boot loader: a radial network that index.html draws and starts before any app code.
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const g = BOOT_NETWORK.grid;
for (let seed = 1; seed <= 30; seed++) {
  const { nodes, links, cx, cy } = planBootNetwork(1440, 900, seeded(seed));
  assert.equal(
    nodes.length,
    BOOT_NETWORK.nodes,
    `Seed ${seed} places every node.`,
  );
  assert.deepEqual(
    [nodes[0].x, nodes[0].y],
    [cx, cy],
    "The shared source sits in the middle.",
  );
  for (let arm = 0; arm < BOOT_NETWORK.spokes; arm++)
    assert(
      nodes.filter((node) => node.arm === arm).length >= 2,
      `Seed ${seed}: every arm grows, so no single branch runs off alone.`,
    );
  nodes.forEach((node, index) => {
    assert.equal((node.x - g / 2) % g, 0, "Nodes sit on grid dots.");
    assert.equal((node.y - g / 2) % g, 0, "Nodes sit on grid dots.");
    assert(
      node.r <= (900 * BOOT_NETWORK.spread) / 2,
      "Nodes stay within the spread.",
    );
    if (index)
      assert(
        node.r > nodes[node.parent].r,
        "Each node sits farther out than its parent.",
      );
    for (const other of nodes.slice(index + 1))
      assert(
        Math.hypot(other.x - node.x, other.y - node.y) >= BOOT_NETWORK.spacing,
      );
  });
  assert.equal(links.filter((link) => !link.cross).length, nodes.length - 1);
  for (const link of links.filter((link) => link.cross)) {
    const a = nodes[link.from];
    const b = nodes[link.to];
    assert(Math.hypot(a.x - b.x, a.y - b.y) <= BOOT_NETWORK.crossRange);
  }
  const timeline = bootNetworkTimeline(nodes, links);
  assert.equal(timeline.shownAt[0], 0);
  nodes.forEach((node, index) => {
    if (index) assert(timeline.shownAt[index] > timeline.shownAt[node.parent]);
  });
  assert(timeline.fadeAt < timeline.end);
}
assert.deepEqual(
  planBootNetwork(1440, 900, seeded(7)),
  planBootNetwork(1440, 900, seeded(7)),
  "The same random sequence gives the same network.",
);

function fakeBootRoot() {
  const layer = new FakeElement();
  const spot = new FakeElement();
  spot.append(new FakeElement());
  const root = Object.assign(new FakeElement(), {
    clientWidth: 1440,
    clientHeight: 900,
    querySelector: (selector: string) =>
      selector === ".bootNet" ? layer : spot,
  });
  return { root: root as unknown as HTMLElement, layer };
}
played.length = 0;
cancelled = 0;
reducedMotion = false;
const network = fakeBootRoot();
const stopNetwork = startBootNetwork(network.root, seeded(3));
assert(played.length > 100, "The network and spotlight are animated.");
for (const { frames, options } of played) {
  assert.equal(
    options.iterations,
    Infinity,
    "Planned as one loop, with no timers.",
  );
  for (const frame of frames)
    for (const key of Object.keys(frame))
      assert(
        ["offset", "easing", "opacity", "transform"].includes(key),
        `Only opacity and transform animate, not ${key}.`,
      );
}
assert.equal(
  network.layer.children.length,
  BOOT_NETWORK.perCycle,
  "Several networks play back to back in one loop.",
);
stopNetwork();
assert.equal(cancelled, played.length, "Stopping cancels every animation.");
assert.equal(network.layer.children.length, 0);
played.length = 0;
reducedMotion = true;
startBootNetwork(fakeBootRoot().root, seeded(3))();
assert.equal(played.length, 0, "Reduced motion draws a still network.");

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const bootAt = html.indexOf(`id="${BOOT_LOADER_ID}"`);
const scriptAt = html.indexOf(BOOT_NETWORK_PLACEHOLDER);
assert(bootAt > 0, "index.html contains the boot loader.");
assert(
  bootAt < scriptAt && scriptAt < html.indexOf('src="/src/main.tsx"'),
  "The network script follows its markup and comes before the app script.",
);
for (const part of ["bootSpot", "bootDots", "bootNet"])
  assert(
    html.slice(bootAt).includes(`class="${part}"`),
    `Boot markup has ${part}.`,
  );
const inline = await bootNetworkScript();
assert(
  inline.startsWith("<script>") && inline.endsWith("</script>"),
  "A plain inline script.",
);
assert.doesNotMatch(
  inline,
  /^\s*(?:export|import)\s|<\/script>(?!$)/m,
  "It stands alone.",
);
new Function(inline.slice("<script>".length, -"</script>".length));
const entry = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
assert.doesNotMatch(
  entry,
  /bootNetwork|SystemLoader/,
  "The app does not start the loader again.",
);

reducedMotion = false;
played.length = 0;
const boot = fakeBootRoot();
let connected = true;
let stopped = 0;
Object.assign(boot.root, {
  get isConnected() {
    return connected;
  },
  remove: () => (connected = false),
  addEventListener() {},
});
const shell = ["header", "nav", "main"].map((part) =>
  Object.assign(new FakeElement(), { dataset: { bootEnter: part } }),
);
const frames: (() => void)[] = [];
const timers: (() => void)[] = [];
const page = { dataset: { bootScheme: "dark" } as Record<string, string> };
Object.assign(globalThis.window, { __studioBootStop: () => stopped++ });
Object.assign(globalThis.document, {
  getElementById: (id: string) =>
    id === BOOT_LOADER_ID && connected ? boot.root : null,
  querySelectorAll: (selector: string) =>
    selector === "[data-boot-enter]" ? shell : [],
  documentElement: page,
});
Object.assign(globalThis, {
  requestAnimationFrame: (callback: () => void) => frames.push(callback),
  setTimeout: (callback: () => void) => timers.push(callback),
});
dismissBootLoader();
dismissBootLoader();
assert.equal(frames.length, 1, "Dismissing twice schedules one fade.");
frames.shift()!();
assert.equal(played.length, 0, "Nothing moves until the page has painted.");
frames.shift()!();
assert(
  "done" in boot.root.dataset,
  "The loader fades out after the page paints.",
);
assert.deepEqual(
  played.map(({ frames: steps }) => [
    steps[0].transform,
    steps[0].opacity,
    steps[1].transform,
  ]),
  [
    ["translateY(-16px)", 0, "none"],
    ["translateX(-16px)", 0, "none"],
    ["translateY(16px)", 0, "none"],
  ],
  "Header drops down, navigation slides right and the main area rises, as it fades in.",
);
for (const { options } of played) {
  assert.equal(options.duration, BOOT_ENTER_DURATION, "All move together.");
  assert.equal(
    options.delay,
    BOOT_FADE_DURATION,
    "They wait for the loader to fade out.",
  );
  assert.equal(
    options.fill,
    "backwards",
    "Hidden until then, with no transform left behind.",
  );
}
assert(connected, "It stays until the fade ends.");
timers.forEach((timer) => timer());
assert(!connected, "It removes itself after the fade.");
assert.equal(stopped, 1, "Its animations stop.");
assert(
  !("bootScheme" in page.dataset),
  "The app takes over the page background.",
);

console.log(
  "System loader: chain, boot network, inline boot script, shell entrance and compositor-only runtime passed.",
);
