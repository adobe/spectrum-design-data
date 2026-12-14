// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  cosineFalloff,
  createHeroDotField,
  startHeroDots,
} from "../src/views/home/heroDotAnimation";

assert.equal(cosineFalloff(0, 220), 1);
assert.equal(cosineFalloff(220, 220), 0);
assert.equal(cosineFalloff(300, 220), 0);
assert(Math.abs(cosineFalloff(55, 220) - (1 + Math.SQRT1_2) / 2) < 1e-12);
assert(Math.abs(cosineFalloff(110, 220) - 0.5) < 1e-12);

function advance(
  field: ReturnType<typeof createHeroDotField>,
  seconds: number,
  reduced = false,
) {
  let moving = false;
  for (let index = 0; index < seconds * 120; index++) {
    moving = field.step(1 / 120, reduced);
    for (const dot of field.dots) {
      assert(Number.isFinite(dot.x) && Number.isFinite(dot.y));
      assert(
        Math.hypot(dot.x - dot.homeX, dot.y - dot.homeY) <= 12.001,
        "Hover and overlapping rings must not open a large clearing.",
      );
    }
  }
  return moving;
}

const hover = createHeroDotField(320, 320);
hover.place(164, 160);
assert.equal(
  advance(hover, 8),
  false,
  "A stationary hover must let the loop sleep.",
);
const near = hover.dots.find((dot) => dot.homeX === 176 && dot.homeY === 160)!;
assert(near.x > near.homeX + 11 && near.x < near.homeX + 12.001);
assert(near.heat > 0.99);
hover.pointer.active = false;
assert.equal(advance(hover, 8), false);
for (const dot of hover.dots) {
  assert.equal(dot.x, dot.homeX);
  assert.equal(dot.y, dot.homeY);
  assert.equal(dot.heat, 0);
}

const wave = createHeroDotField(320, 320);
wave.click(160, 160);
advance(wave, 0.15);
assert(
  wave.dots.some(
    (dot) => dot.homeX > 280 && dot.x > dot.homeX && dot.heat > 0.1,
  ),
  "A click must travel beyond the center as an outward ring.",
);
wave.place(164, 160);
for (let index = 0; index < 10; index++) wave.click(100 + index, 120);
assert.equal(wave.rings.length, 4);
advance(wave, 8);
assert.equal(wave.rings.length, 0);
wave.click(160, 160);
advance(wave, 1, true);
assert.equal(wave.rings.length, 0);
assert(wave.dots.some((dot) => dot.heat > 0.5));
for (const dot of wave.dots) {
  assert.equal(dot.x, dot.homeX);
  assert.equal(dot.y, dot.homeY);
}
assert.equal(createHeroDotField(0, 0).dots.length, 1);

const callbacks = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let now = performance.now();
let draws = 0;
let resizeDisconnected = false;
let intersectionDisconnected = false;
let setVisible: (visible: boolean) => void = () => {};
let rebuild: () => void = () => {};
const media = Object.assign(new EventTarget(), { matches: false });
const doc = Object.assign(new EventTarget(), { hidden: false });
const host = Object.assign(new EventTarget(), {
  clientWidth: 320,
  clientHeight: 320,
  getBoundingClientRect: () => ({ left: 10, top: 20 }),
}) as HTMLElement;
const context: Partial<CanvasRenderingContext2D> = {
  clearRect() {
    draws++;
  },
  setTransform() {},
  beginPath() {},
  moveTo() {},
  arc() {},
  fill() {},
  fillStyle: "",
  globalAlpha: 1,
};
const canvas: Partial<HTMLCanvasElement> = {
  width: 0,
  height: 0,
};
Object.defineProperty(canvas, "getContext", { value: () => context });
const replacements = {
  window: { devicePixelRatio: 3, matchMedia: () => media },
  document: doc,
  getComputedStyle: () => ({
    color: "rgb(60, 60, 60)",
    borderTopColor: "rgb(0, 100, 220)",
  }),
  requestAnimationFrame: (callback: FrameRequestCallback) => {
    callbacks.set(++nextFrame, callback);
    return nextFrame;
  },
  cancelAnimationFrame: (id: number) => {
    callbacks.delete(id);
  },
  ResizeObserver: class {
    constructor(callback: () => void) {
      rebuild = callback;
    }
    observe() {}
    disconnect() {
      resizeDisconnected = true;
    }
  },
  IntersectionObserver: class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      setVisible = (visible) => callback([{ isIntersecting: visible }]);
    }
    observe() {}
    disconnect() {
      intersectionDisconnected = true;
    }
  },
};
const originals = new Map(
  Object.keys(replacements).map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ]),
);
function flush() {
  const pending = [...callbacks.values()];
  callbacks.clear();
  now += 1000 / 60;
  for (const callback of pending) callback(now);
}
function event(type: string, detail = 1, pointerType = "mouse") {
  return Object.assign(new Event(type), {
    clientX: 174,
    clientY: 180,
    detail,
    pointerType,
  });
}
try {
  for (const [key, value] of Object.entries(replacements)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const stop = startHeroDots(canvas as HTMLCanvasElement, host);
  assert.equal(
    canvas.width,
    640,
    "Cap the backing canvas at 2x pixel density.",
  );
  for (let index = 0; index < 1000 && callbacks.size; index++) flush();
  assert.equal(callbacks.size, 0, "Idle initialization must sleep.");
  host.dispatchEvent(event("pointermove"));
  for (let index = 0; index < 1000 && callbacks.size; index++) flush();
  assert.equal(callbacks.size, 0, "A parked pointer must sleep.");
  host.dispatchEvent(event("pointerleave"));
  assert.equal(callbacks.size, 1, "Leaving a sleeping hover must wake it.");
  setVisible(false);
  assert.equal(callbacks.size, 0);
  host.dispatchEvent(event("click"));
  assert.equal(
    callbacks.size,
    0,
    "Offscreen interactions must not schedule frames.",
  );
  setVisible(true);
  assert.equal(callbacks.size, 1);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(callbacks.size, 0);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  for (let index = 0; index < 1000 && callbacks.size; index++) flush();
  host.dispatchEvent(event("click", 0));
  assert.equal(callbacks.size, 0, "Keyboard clicks must not emit rings.");
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  for (let index = 0; index < 1000 && callbacks.size; index++) flush();
  host.dispatchEvent(event("click"));
  assert.equal(
    callbacks.size,
    0,
    "Reduced motion must suppress click animation.",
  );
  Object.defineProperty(host, "clientWidth", { value: 160 });
  rebuild();
  assert.equal(canvas.width, 320);
  host.dispatchEvent(event("pointerdown", 1, "touch"));
  host.dispatchEvent(event("pointerup", 1, "touch"));
  stop();
  const finalDraws = draws;
  host.dispatchEvent(event("pointermove"));
  media.dispatchEvent(new Event("change"));
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(callbacks.size, 0);
  assert.equal(draws, finalDraws);
  assert(resizeDisconnected && intersectionDisconnected);
} finally {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
}
console.log(
  "Home hero dots: cosine curve, bounded motion, waves, reduced motion and lifecycle passed.",
);
