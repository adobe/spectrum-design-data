// Copyright 2026 Adobe. All rights reserved.
const GAP = 16;
const REACH = 220;
const MAX_SHIFT = 12;
const RING_SPEED = 1100;
const RING_WIDTH = 80;
const STEPS = 10;

export function cosineFalloff(distance: number, reach: number) {
  return distance >= reach
    ? 0
    : (1 + Math.cos((Math.PI * distance) / reach)) / 2;
}

export function createHeroDotField(width: number, height: number) {
  const columns = Math.floor(width / GAP) + 1;
  const rows = Math.floor(height / GAP) + 1;
  const left = (width - (columns - 1) * GAP) / 2;
  const top = (height - (rows - 1) * GAP) / 2;
  const dots = Array.from({ length: columns * rows }, (_, index) => {
    const homeX = left + (index % columns) * GAP;
    const homeY = top + Math.floor(index / columns) * GAP;
    return { homeX, homeY, x: homeX, y: homeY, vx: 0, vy: 0, heat: 0 };
  });
  const pointer = { x: 0, y: 0, active: false };
  const follow = { x: 0, y: 0, strength: 0 };
  const rings: { x: number; y: number; age: number }[] = [];
  const diagonal = Math.hypot(width, height);

  function place(x: number, y: number) {
    pointer.x = x;
    pointer.y = y;
    if (!pointer.active && follow.strength < 0.01) {
      follow.x = x;
      follow.y = y;
    }
    pointer.active = true;
  }

  function click(x: number, y: number) {
    if (rings.length === 4) rings.shift();
    rings.push({ x, y, age: 0 });
  }

  function step(dt: number, reducedMotion: boolean) {
    const catchUp = 1 - Math.exp(-dt * 16);
    follow.x += (pointer.x - follow.x) * catchUp;
    follow.y += (pointer.y - follow.y) * catchUp;
    follow.strength +=
      ((pointer.active ? 1 : 0) - follow.strength) * (1 - Math.exp(-dt * 7));
    if (reducedMotion) rings.length = 0;
    for (let index = rings.length - 1; index >= 0; index--) {
      rings[index].age += dt;
      if (rings[index].age * RING_SPEED > diagonal + RING_WIDTH)
        rings.splice(index, 1);
    }
    let moving =
      rings.length > 0 ||
      Math.hypot(pointer.x - follow.x, pointer.y - follow.y) > 0.1 ||
      Math.abs((pointer.active ? 1 : 0) - follow.strength) > 0.001;
    for (const dot of dots) {
      const dx = dot.homeX - follow.x;
      const dy = dot.homeY - follow.y;
      const distance = Math.hypot(dx, dy);
      let heat = cosineFalloff(distance, REACH) * follow.strength;
      let offsetX = distance ? (dx / distance) * heat * MAX_SHIFT : 0;
      let offsetY = distance ? (dy / distance) * heat * MAX_SHIFT : 0;
      for (const ring of rings) {
        const rx = dot.homeX - ring.x;
        const ry = dot.homeY - ring.y;
        const length = Math.hypot(rx, ry);
        const front = ring.age * RING_SPEED;
        const wave =
          cosineFalloff(Math.abs(length - front), RING_WIDTH) *
          Math.max(0, 1 - front / Math.max(1, diagonal));
        if (length) {
          offsetX += (rx / length) * wave * 8;
          offsetY += (ry / length) * wave * 8;
        }
        heat = Math.max(heat, wave);
      }
      const offset = Math.hypot(offsetX, offsetY);
      const scale = offset > MAX_SHIFT ? MAX_SHIFT / offset : 1;
      const targetX = dot.homeX + offsetX * scale;
      const targetY = dot.homeY + offsetY * scale;
      if (reducedMotion) {
        dot.x = dot.homeX;
        dot.y = dot.homeY;
        dot.vx = dot.vy = 0;
      } else {
        dot.vx += (75 * (targetX - dot.x) - 40 * dot.vx) * dt;
        dot.vy += (75 * (targetY - dot.y) - 40 * dot.vy) * dt;
        dot.x += dot.vx * dt;
        dot.y += dot.vy * dt;
      }
      dot.heat += (heat - dot.heat) * (1 - Math.exp(-dt * 10));
      moving ||=
        Math.abs(heat - dot.heat) > 0.001 ||
        (!reducedMotion &&
          (Math.hypot(targetX - dot.x, targetY - dot.y) > 0.01 ||
            Math.hypot(dot.vx, dot.vy) > 0.05));
    }
    if (!moving && !pointer.active) {
      for (const dot of dots) {
        dot.x = dot.homeX;
        dot.y = dot.homeY;
        dot.vx = dot.vy = dot.heat = 0;
      }
    }
    return moving;
  }
  return { dots, pointer, rings, place, click, step };
}

export function startHeroDots(canvas: HTMLCanvasElement, host: HTMLElement) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let field = createHeroDotField(0, 0);
  let width = 0;
  let height = 0;
  let frame = 0;
  let lastTime = 0;
  let visible = true;
  let base = "";
  let accent = "";
  const buckets: (typeof field.dots)[] = Array.from(
    { length: STEPS + 1 },
    () => [],
  );

  function draw() {
    context!.clearRect(0, 0, width, height);
    for (const bucket of buckets) bucket.length = 0;
    for (const dot of field.dots)
      buckets[Math.round(dot.heat * STEPS)].push(dot);
    for (let index = 0; index <= STEPS; index++) {
      if (!buckets[index].length) continue;
      const heat = index / STEPS;
      const radius = 1.5 * (motion.matches ? 1 : 1 + heat * 0.4);
      context!.beginPath();
      for (const dot of buckets[index]) {
        context!.moveTo(dot.x + radius, dot.y);
        context!.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
      }
      context!.fillStyle = base;
      context!.globalAlpha = 0.22 * (1 - heat);
      context!.fill();
      if (heat) {
        context!.fillStyle = accent;
        context!.globalAlpha = heat * 0.8;
        context!.fill();
      }
    }
    context!.globalAlpha = 1;
  }

  function tick(now: number) {
    frame = 0;
    let elapsed = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    let moving = true;
    while (elapsed > 0) {
      const dt = Math.min(elapsed, 1 / 120);
      moving = field.step(dt, motion.matches);
      elapsed -= dt;
    }
    draw();
    if (moving) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (frame || !visible || document.hidden) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function build() {
    width = host.clientWidth;
    height = host.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context!.setTransform(ratio, 0, 0, ratio, 0, 0);
    const colors = getComputedStyle(canvas);
    base = colors.color;
    accent = colors.borderTopColor;
    field = createHeroDotField(width, height);
    draw();
    wake();
  }

  function move(event: PointerEvent) {
    const rect = host.getBoundingClientRect();
    field.place(event.clientX - rect.left, event.clientY - rect.top);
    wake();
  }
  function leave() {
    field.pointer.active = false;
    wake();
  }
  function release(event: PointerEvent) {
    if (event.pointerType === "touch") leave();
  }
  function click(event: MouseEvent) {
    if (motion.matches || event.detail === 0) return;
    const rect = host.getBoundingClientRect();
    field.click(event.clientX - rect.left, event.clientY - rect.top);
    wake();
  }
  function motionChanged() {
    field.step(1 / 120, motion.matches);
    draw();
    wake();
  }
  function visibilityChanged() {
    if (document.hidden) {
      field.pointer.active = false;
      pause();
    } else wake();
  }
  host.addEventListener("pointermove", move, { passive: true });
  host.addEventListener("pointerdown", move, { passive: true });
  host.addEventListener("pointerleave", leave);
  host.addEventListener("pointercancel", leave);
  host.addEventListener("pointerup", release);
  host.addEventListener("click", click);
  document.addEventListener("visibilitychange", visibilityChanged);
  motion.addEventListener("change", motionChanged);
  const resize = new ResizeObserver(build);
  resize.observe(host);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
    else {
      field.pointer.active = false;
      pause();
    }
  });
  intersection.observe(host);
  build();
  return () => {
    pause();
    resize.disconnect();
    intersection.disconnect();
    motion.removeEventListener("change", motionChanged);
    document.removeEventListener("visibilitychange", visibilityChanged);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerdown", move);
    host.removeEventListener("pointerleave", leave);
    host.removeEventListener("pointercancel", leave);
    host.removeEventListener("pointerup", release);
    host.removeEventListener("click", click);
  };
}
