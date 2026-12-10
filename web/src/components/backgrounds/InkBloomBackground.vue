<script setup lang="ts">
/**
 * InkBloomBackground — 墨染背景。
 * 低解析度場（畫布 /4，長邊 ≤160）維護 dens / vx / vy / stain 四個 Float32Array，全部複用。
 * 主迴圈：渦度約束 → 粘滯衰減 → 平流 dens → 擴散 → dens 溶入 stain → stain 緩慢鋪勻 → 按 avgStain 把底色從淺染到深。
 * 點擊 injectDrop（不規則濃墨心 + 隨機渦旋 + 外圈淡墨暈），拖拽 injectStir 寫速度場。
 * 顏色全部取自主題色變體，不硬編碼死灰。
 */
import { onMounted, onUnmounted, ref } from 'vue';

type RGB = [number, number, number];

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
let accent1: RGB = [90, 150, 240];
let accent2: RGB = [40, 60, 160];
let observer: MutationObserver | null = null;
let dragging = false;
let lastX = -1;
let lastY = -1;
let avgStain = 0;

let GW = 40;
let GH = 40;
let dens = new Float32Array(0);
let tmp = new Float32Array(0);
let vx = new Float32Array(0);
let vy = new Float32Array(0);
let curl = new Float32Array(0);
let stain = new Float32Array(0);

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

function clampVel(v: number): number {
  return v < -2 ? -2 : v > 2 ? 2 : v;
}

function sample(src: Float32Array, x: number, y: number): number {
  const px = Math.max(0, Math.min(GW - 1, x));
  const py = Math.max(0, Math.min(GH - 1, y));
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(GW - 1, x0 + 1);
  const y1 = Math.min(GH - 1, y0 + 1);
  const fx = px - x0;
  const fy = py - y0;
  const a = src[y0 * GW + x0] * (1 - fx) + src[y0 * GW + x1] * fx;
  const b = src[y1 * GW + x0] * (1 - fx) + src[y1 * GW + x1] * fx;
  return a * (1 - fy) + b * fy;
}

function injectDrop(px: number, py: number): void {
  const gx = (px / Math.max(1, width)) * GW;
  const gy = (py / Math.max(1, height)) * GH;
  const radius = Math.max(4, Math.min(GW, GH) * 0.13);
  const sign = Math.random() < 0.5 ? -1 : 1;
  const lobes = 3 + Math.floor(Math.random() * 4);
  const phase = Math.random() * Math.PI * 2;
  const x0 = Math.max(0, Math.floor(gx - radius));
  const x1 = Math.min(GW - 1, Math.ceil(gx + radius));
  const y0 = Math.max(0, Math.floor(gy - radius));
  const y1 = Math.min(GH - 1, Math.ceil(gy + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - gx;
      const dy = y - gy;
      const d = Math.hypot(dx, dy) / radius;
      if (d >= 1) continue;
      const irregular = 0.78 + 0.22 * Math.sin(Math.atan2(dy, dx) * lobes + phase);
      if (d > irregular) continue;
      const core = 1 - d / irregular;
      const i = y * GW + x;
      dens[i] = Math.min(2, dens[i] + core * core * 1.4);
      const tangential = sign * (0.4 + core * 0.9);
      vx[i] = clampVel(vx[i] + (-dy / radius) * tangential);
      vy[i] = clampVel(vy[i] + (dx / radius) * tangential);
    }
  }
  // 外圈淡墨暈
  const halo = radius * 1.9;
  for (let y = Math.max(0, Math.floor(gy - halo)); y <= Math.min(GH - 1, Math.ceil(gy + halo)); y++) {
    for (let x = Math.max(0, Math.floor(gx - halo)); x <= Math.min(GW - 1, Math.ceil(gx + halo)); x++) {
      const d = Math.hypot(x - gx, y - gy) / halo;
      if (d >= 1 || d <= 0.5) continue;
      const i = y * GW + x;
      dens[i] = Math.min(2, dens[i] + (1 - d) * 0.28);
    }
  }
}

function injectStir(px: number, py: number, dx: number, dy: number): void {
  const gx = (px / Math.max(1, width)) * GW;
  const gy = (py / Math.max(1, height)) * GH;
  const radius = Math.max(3, Math.min(GW, GH) * 0.09);
  for (let y = Math.max(0, Math.floor(gy - radius)); y <= Math.min(GH - 1, Math.ceil(gy + radius)); y++) {
    for (let x = Math.max(0, Math.floor(gx - radius)); x <= Math.min(GW - 1, Math.ceil(gx + radius)); x++) {
      const d = Math.hypot(x - gx, y - gy) / radius;
      if (d >= 1) continue;
      const i = y * GW + x;
      const weight = 1 - d;
      vx[i] = clampVel(vx[i] + dx * weight * 0.35);
      vy[i] = clampVel(vy[i] + dy * weight * 0.35);
      dens[i] = Math.min(2, dens[i] + weight * 0.05);
    }
  }
}

function simulate(): void {
  // 1) 渦度約束：拉出絮狀細絲
  for (let y = 1; y < GH - 1; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x;
      curl[i] = (vy[i + 1] - vy[i - 1] - (vx[i + GW] - vx[i - GW])) * 0.5;
    }
  }
  for (let y = 2; y < GH - 2; y++) {
    for (let x = 2; x < GW - 2; x++) {
      const i = y * GW + x;
      const nx = Math.abs(curl[i + 1]) - Math.abs(curl[i - 1]);
      const ny = Math.abs(curl[i + GW]) - Math.abs(curl[i - GW]);
      const len = Math.hypot(nx, ny) + 1e-4;
      vx[i] = clampVel(vx[i] + (ny / len) * curl[i] * 0.08);
      vy[i] = clampVel(vy[i] - (nx / len) * curl[i] * 0.08);
    }
  }

  // 2) 粘滯衰減
  for (let i = 0; i < vx.length; i++) {
    vx[i] *= 0.97;
    vy[i] *= 0.97;
  }

  // 3) 平流（半拉格朗日）
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      tmp[i] = sample(dens, x - vx[i], y - vy[i]);
    }
  }
  dens.set(tmp);

  // 4) 擴散
  for (let y = 1; y < GH - 1; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x;
      tmp[i] = dens[i] * 0.86 + (dens[i - 1] + dens[i + 1] + dens[i - GW] + dens[i + GW]) * 0.035;
    }
  }
  for (let x = 0; x < GW; x++) {
    tmp[x] = dens[x];
    tmp[(GH - 1) * GW + x] = dens[(GH - 1) * GW + x];
  }
  for (let y = 0; y < GH; y++) {
    tmp[y * GW] = dens[y * GW];
    tmp[y * GW + GW - 1] = dens[y * GW + GW - 1];
  }
  dens.set(tmp);

  // 5) dens 溶入 stain，stain 緩慢鋪勻
  let sum = 0;
  for (let i = 0; i < dens.length; i++) {
    stain[i] = Math.min(1, stain[i] + dens[i] * 0.018);
    dens[i] *= 0.982;
    sum += stain[i];
  }
  avgStain = sum / dens.length;
}

function render(): void {
  if (!ctx || !offscreen || !offCtx || !imageData) return;
  const data = imageData.data;
  // 底色：由主題色的淺色變體過渡到深色變體
  const lr = accent1[0] * 0.35 + 255 * 0.65;
  const lg = accent1[1] * 0.35 + 255 * 0.65;
  const lb = accent1[2] * 0.35 + 255 * 0.65;
  const dr = accent2[0] * 0.42;
  const dg = accent2[1] * 0.42;
  const db = accent2[2] * 0.42;
  const kr = accent2[0] * 0.18;
  const kg = accent2[1] * 0.18;
  const kb = accent2[2] * 0.18;
  const globalStain = Math.min(1, avgStain * 2.2);
  for (let i = 0, p = 0; i < dens.length; i++, p += 4) {
    const st = Math.min(1, stain[i] * 1.6);
    const baseR = lr + (dr - lr) * Math.max(st, globalStain * 0.35);
    const baseG = lg + (dg - lg) * Math.max(st, globalStain * 0.35);
    const baseB = lb + (db - lb) * Math.max(st, globalStain * 0.35);
    const ink = Math.min(1, dens[i] * 1.35);
    data[p] = baseR + (kr - baseR) * ink;
    data[p + 1] = baseG + (kg - baseG) * ink;
    data[p + 2] = baseB + (kb - baseB) * ink;
    data[p + 3] = 255;
  }
  offCtx.putImageData(imageData, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 0.94;
  ctx.drawImage(offscreen, 0, 0, width, height);
  ctx.globalAlpha = 1;
}

function seedInitialDrops(): void {
  injectDrop(width * 0.3, height * 0.45);
  injectDrop(width * 0.68, height * 0.32);
  injectDrop(width * 0.52, height * 0.72);
}

function frame(): void {
  if (!running) return;
  simulate();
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

function onPointerDown(e: PointerEvent): void {
  injectDrop(e.clientX, e.clientY);
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
}

function onPointerMove(e: PointerEvent): void {
  if (!dragging) return;
  injectStir(e.clientX, e.clientY, e.clientX - lastX, e.clientY - lastY);
  lastX = e.clientX;
  lastY = e.clientY;
}

function onPointerUp(): void {
  dragging = false;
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

  const scale = Math.min(1 / 4, 160 / Math.max(1, width, height));
  const nextW = Math.max(24, Math.floor(width * scale));
  const nextH = Math.max(24, Math.floor(height * scale));
  if (nextW !== GW || nextH !== GH || dens.length === 0) {
    GW = nextW;
    GH = nextH;
    const n = GW * GH;
    dens = new Float32Array(n);
    tmp = new Float32Array(n);
    vx = new Float32Array(n);
    vy = new Float32Array(n);
    curl = new Float32Array(n);
    stain = new Float32Array(n);
    if (!offscreen) offscreen = document.createElement('canvas');
    offscreen.width = GW;
    offscreen.height = GH;
    offCtx = offscreen.getContext('2d');
    imageData = offCtx ? offCtx.createImageData(GW, GH) : null;
    avgStain = 0;
    seedInitialDrops();
  }
}

function onResize(): void {
  resize();
  if (reducedMotion) render();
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
    for (let i = 0; i < 4; i++) simulate();
    render();
  } else {
    start();
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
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
  window.removeEventListener('pointerdown', onPointerDown);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  observer?.disconnect();
});
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
    <canvas ref="canvasRef" class="ink-canvas" />
  </div>
</template>

<style scoped>
.ink-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
