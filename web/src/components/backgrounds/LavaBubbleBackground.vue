<script setup lang="ts">
/**
 * LavaBubbleBackground — 熔岩氣泡背景（純 Canvas 2D，無 WebGL / three.js）。
 * 96×96 離屏 canvas 維護熱場（Float32Array 複用），每幀寫 ImageData 後 drawImage 平滑放大。
 * 事件鏈：inflate（鼓起）→ thin（變薄裂紋發熱）→ burst（空腔+濺射）→ cavity（回填余溫）。
 * 最低色是暗紅而非純黑；點擊 spawnBlister，指針位置輕微擾動熱場。
 */
import { onMounted, onUnmounted, ref } from 'vue';

type RGB = [number, number, number];

interface Blister {
  cx: number;
  cy: number;
  r: number;
  t: number;
  seed: number;
  bursted: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  r: number;
}

const canvasRef = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let offscreen: HTMLCanvasElement | null = null;
let offCtx: CanvasRenderingContext2D | null = null;
let imageData: ImageData | null = null;
let rafId = 0;
let running = false;
let reducedMotion = false;
let width = 0;
let height = 0;
let accent1: RGB = [240, 90, 50];
let accent2: RGB = [255, 170, 60];
let observer: MutationObserver | null = null;
let pointerX = -1;
let pointerY = -1;
let spawnClock = 0;

const GW = 96;
const GH = 96;
const MAX_BLISTERS = 5;
const MAX_SPARKS = 70;
const field = new Float32Array(GW * GH);
const scratch = new Float32Array(GW * GH);
const blisters: Blister[] = [];
const sparks: Spark[] = [];

function parseRgb(raw: string, fallback: RGB): RGB {
  const parts = raw.split(',').map((v) => parseFloat(v.trim()));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

function readTheme(): void {
  const styles = getComputedStyle(document.documentElement);
  accent1 = parseRgb(styles.getPropertyValue('--accent-1-rgb').trim(), accent1);
  accent2 = parseRgb(styles.getPropertyValue('--accent-2-rgb').trim(), accent2);
}

/** 在熱場上蓋一個帶輕微波紋的圓形印記，amp 為負時形成空腔。 */
function stamp(cx: number, cy: number, radius: number, amp: number, seed: number): void {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(GW - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(GH - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy) / radius;
      if (d >= 1) continue;
      const edge = 1 - d * d;
      const wobble = 0.88 + 0.12 * Math.sin(dx * 0.5 + dy * 0.42 + seed);
      const idx = y * GW + x;
      field[idx] += amp * edge * edge * wobble;
      if (field[idx] < -1) field[idx] = -1;
      if (field[idx] > 1.6) field[idx] = 1.6;
    }
  }
}

function spawnBlister(cx: number, cy: number): void {
  if (blisters.length >= MAX_BLISTERS) return;
  blisters.push({
    cx,
    cy,
    r: 9 + Math.random() * 9,
    t: 0,
    seed: Math.random() * Math.PI * 2,
    bursted: false,
  });
}

function spawnSparks(b: Blister): void {
  const sx = (b.cx / GW) * width;
  const sy = (b.cy / GH) * height;
  const count = Math.min(14, MAX_SPARKS - sparks.length);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 4;
    sparks.push({
      x: sx,
      y: sy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1,
      life: 1,
      r: 1 + Math.random() * 2.4,
    });
  }
}

function simulate(dt: number): void {
  for (let i = 0; i < field.length; i++) field[i] *= 0.965;

  if (pointerX >= 0 && pointerY >= 0) {
    const gx = (pointerX / Math.max(1, width)) * GW;
    const gy = (pointerY / Math.max(1, height)) * GH;
    stamp(gx, gy, 2.6, 0.012, 0);
  }

  for (let k = blisters.length - 1; k >= 0; k--) {
    const b = blisters[k];
    b.t += dt;
    if (b.t > 4.2) {
      blisters.splice(k, 1);
      continue;
    }
    if (b.t < 1.1) {
      const p = b.t / 1.1;
      stamp(b.cx, b.cy, b.r * (0.35 + p * 0.65), 0.35 + p * 0.55, b.seed);
    } else if (b.t < 2) {
      const p = (b.t - 1.1) / 0.9;
      stamp(b.cx, b.cy, b.r, 0.92 + p * 0.22, b.seed);
      stamp(b.cx, b.cy, b.r * 0.35, 0.22 * p, b.seed + 1.7);
    } else if (b.t < 2.35) {
      if (!b.bursted) {
        b.bursted = true;
        stamp(b.cx, b.cy, b.r, -1.2, b.seed);
        spawnSparks(b);
      }
      stamp(b.cx, b.cy, b.r * 1.12, 0.2, b.seed);
    } else {
      const p = (b.t - 2.35) / 1.85;
      stamp(b.cx, b.cy, b.r * 0.5, 0.12 * (1 - p), b.seed + 2.3);
    }
  }

  // 輕微擴散，用複用 scratch 避免逐幀分配
  scratch.set(field);
  for (let y = 1; y < GH - 1; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x;
      scratch[i] = field[i] * 0.9 + (field[i - 1] + field[i + 1] + field[i - GW] + field[i + GW]) * 0.025;
    }
  }
  field.set(scratch);

  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.x += s.vx;
    s.y += s.vy;
    s.vy += 0.07;
    s.life -= 0.018;
    if (s.life <= 0) sparks.splice(i, 1);
  }

  spawnClock += dt;
  if (spawnClock > 2.6 && blisters.length < 3) {
    spawnClock = 0;
    spawnBlister(10 + Math.random() * (GW - 20), 10 + Math.random() * (GH - 20));
  }
}

function renderField(): void {
  if (!offCtx || !imageData) return;
  const data = imageData.data;
  for (let i = 0, p = 0; i < field.length; i++, p += 4) {
    const v = field[i];
    let nr: number;
    let ng: number;
    let nb: number;
    if (v >= 0) {
      const t = Math.min(1, v);
      const hot = t > 0.75 ? (t - 0.75) / 0.25 : 0;
      nr = 52 + (accent1[0] - 52) * t + (255 - accent1[0]) * hot * 0.55 + (accent2[0] - accent1[0]) * t * 0.18;
      ng = 10 + (accent1[1] - 10) * t + (255 - accent1[1]) * hot * 0.35 + (accent2[1] - accent1[1]) * t * 0.18;
      nb = 12 + (accent1[2] - 12) * t + (255 - accent1[2]) * hot * 0.2 + (accent2[2] - accent1[2]) * t * 0.18;
    } else {
      // 空腔：暗紅而不是純黑
      const t = Math.min(1, -v);
      nr = 52 - 24 * t;
      ng = 10 - 6 * t;
      nb = 12 - 6 * t;
    }
    data[p] = nr;
    data[p + 1] = ng;
    data[p + 2] = nb;
    data[p + 3] = 255;
  }
  offCtx.putImageData(imageData, 0, 0);
}

function render(): void {
  if (!ctx || !offscreen) return;
  renderField();
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 0.86;
  ctx.drawImage(offscreen, 0, 0, width, height);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const s of sparks) {
    ctx.fillStyle = `rgba(${accent2}, ${Math.max(0, s.life)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function frame(): void {
  if (!running) return;
  simulate(0.016);
  render();
  rafId = requestAnimationFrame(frame);
}

function start(): void {
  if (running || reducedMotion) return;
  running = true;
  rafId = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  cancelAnimationFrame(rafId);
}

function onVisibility(): void {
  if (document.hidden) stop();
  else if (reducedMotion) render();
  else start();
}

function onPointerMove(e: PointerEvent): void {
  pointerX = e.clientX;
  pointerY = e.clientY;
}

function onPointerDown(e: PointerEvent): void {
  const gx = (e.clientX / Math.max(1, width)) * GW;
  const gy = (e.clientY / Math.max(1, height)) * GH;
  spawnBlister(gx, gy);
}

function resize(): void {
  const c = canvasRef.value;
  if (!c) return;
  const parent = c.parentElement;
  if (!parent) return;
  width = parent.clientWidth;
  height = parent.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = Math.max(1, Math.floor(width * dpr));
  c.height = Math.max(1, Math.floor(height * dpr));
  c.style.width = `${width}px`;
  c.style.height = `${height}px`;
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!offscreen) offscreen = document.createElement('canvas');
  offscreen.width = GW;
  offscreen.height = GH;
  offCtx = offscreen.getContext('2d');
  imageData = offCtx ? offCtx.createImageData(GW, GH) : null;
  field.fill(0);
  scratch.fill(0);
  blisters.length = 0;
  sparks.length = 0;
  spawnClock = 0;
  pointerX = -1;
  pointerY = -1;
  spawnBlister(GW * 0.32, GH * 0.42);
  spawnBlister(GW * 0.7, GH * 0.66);
}

function onResize(): void {
  resize();
  if (reducedMotion) {
    for (let i = 0; i < 3; i++) simulate(0.35);
    render();
  }
}

onMounted(() => {
  const c = canvasRef.value;
  if (!c) return;
  ctx = c.getContext('2d');
  if (!ctx) return;
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  readTheme();
  resize();
  if (reducedMotion) {
    for (let i = 0; i < 3; i++) simulate(0.35);
    render();
  } else {
    start();
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerdown', onPointerDown);
  observer = new MutationObserver(readTheme);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class', 'data-theme'],
  });
});

onUnmounted(() => {
  stop();
  window.removeEventListener('resize', onResize);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerdown', onPointerDown);
  observer?.disconnect();
});
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
    <canvas ref="canvasRef" class="lava-canvas" />
  </div>
</template>

<style scoped>
.lava-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
