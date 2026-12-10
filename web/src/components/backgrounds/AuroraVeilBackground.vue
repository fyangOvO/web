<script setup lang="ts">
/**
 * AuroraVeilBackground — 極光帷幕背景（Canvas 2D 進階版，不同於既有 CSS 版 AuroraBackground）。
 * 每條光帶是一列 y → 中心 x / 半寬 hw 的採樣（左右邊緣 Float32Array 快取），
 * 正弦疊加 drift + 指針磁吸 + 點擊脈衝擾動，拼成閉合 ribbon。
 * 三層：paintSky（深空漸層 + 星點閃爍 + 地平線暗角）、fillRibbon（雙色漸層 + source-atop 垂向衰減）、
 * 離屏 glow 合成（blur + screen 疊加）。光帶 4 條，星點 100~160。
 */
import { onMounted, onUnmounted, ref } from 'vue';

type RGB = [number, number, number];

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
}

interface Band {
  baseX: number;
  amp: number;
  freq: number;
  speed: number;
  phase: number;
  hueShift: number;
  halfW: number;
  left: Float32Array;
  right: Float32Array;
}

const canvasRef = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let glowCanvas: HTMLCanvasElement | null = null;
let glowCtx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let running = false;
let reducedMotion = false;
let width = 0;
let height = 0;
let accent1: RGB = [110, 170, 255];
let accent2: RGB = [170, 110, 255];
let baseHue = 210;
let starColor = '220,235,255';
let darkColor = '8,10,32';
let observer: MutationObserver | null = null;
let time = 0;
let magnet = 0;
let pulse = 0;
let pulseX = -1;
let pulseY = -1;
let pointerX = -9999;
let pointerY = -9999;

const ROWS = 48;
const BAND_COUNT = 4;
const stars: Star[] = [];
const bands: Band[] = [];

function parseRgb(raw: string, fallback: RGB): RGB {
  const parts = raw.split(',').map((v) => parseFloat(v.trim()));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

function rgbToHue(rgb: RGB): number {
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  const min = Math.min(rgb[0], rgb[1], rgb[2]);
  const delta = max - min;
  if (delta === 0) return 0;
  let h = 0;
  if (max === rgb[0]) h = ((rgb[1] - rgb[2]) / delta) % 6;
  else if (max === rgb[1]) h = (rgb[2] - rgb[0]) / delta + 2;
  else h = (rgb[0] - rgb[1]) / delta + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function readTheme(): void {
  const styles = getComputedStyle(document.documentElement);
  accent1 = parseRgb(styles.getPropertyValue('--accent-1-rgb').trim(), accent1);
  accent2 = parseRgb(styles.getPropertyValue('--accent-2-rgb').trim(), accent2);
  baseHue = rgbToHue(accent1);
  starColor = accent1.map((v) => Math.round(v + (255 - v) * 0.82)).join(',');
  darkColor = accent2.map((v) => Math.max(2, Math.round(v * 0.09))).join(',');
}

function initScene(): void {
  stars.length = 0;
  const count = Math.min(160, Math.max(100, Math.round((width * height) / 12000)));
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.random() * width,
      y: Math.random() * height * 0.8,
      r: 0.4 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 1.4,
    });
  }
  bands.length = 0;
  for (let i = 0; i < BAND_COUNT; i++) {
    bands.push({
      baseX: width * (0.18 + 0.2 * i),
      amp: width * (0.05 + Math.random() * 0.07),
      freq: 0.004 + Math.random() * 0.004,
      speed: 0.25 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2,
      hueShift: i * 16,
      halfW: width * (0.035 + Math.random() * 0.03),
      left: new Float32Array(ROWS),
      right: new Float32Array(ROWS),
    });
  }
  if (!glowCanvas) glowCanvas = document.createElement('canvas');
  glowCanvas.width = Math.max(1, Math.floor(width));
  glowCanvas.height = Math.max(1, Math.floor(height));
  glowCtx = glowCanvas.getContext('2d');
  time = 0;
  magnet = 0;
  pulse = 0;
  pointerX = -9999;
  pointerY = -9999;
}

function bandY(r: number): number {
  return height * 0.04 + (height * 0.74) * (r / (ROWS - 1));
}

function updateBands(): void {
  for (const b of bands) {
    for (let r = 0; r < ROWS; r++) {
      const y = bandY(r);
      const t = r / (ROWS - 1);
      let cx =
        b.baseX +
        Math.sin(y * b.freq + b.phase + time * b.speed) * b.amp +
        Math.sin(y * b.freq * 2.3 - time * b.speed * 0.6 + b.phase) * b.amp * 0.35;
      let hw = b.halfW * (0.55 + 0.45 * Math.sin(t * Math.PI));
      const dy = y - pointerY;
      if (magnet > 0.01 && Math.abs(dy) < height * 0.3) {
        const influence = (1 - Math.abs(dy) / (height * 0.3)) * magnet;
        cx += (pointerX - cx) * 0.35 * influence;
        hw *= 1 - 0.55 * influence;
      }
      if (pulse > 0.01) {
        const dist = Math.hypot(cx - pulseX, y - pulseY);
        cx += Math.sin(dist * 0.03 - time * 6) * pulse * width * 0.06;
      }
      b.left[r] = cx - hw;
      b.right[r] = cx + hw;
    }
  }
}

function paintSky(): void {
  if (!ctx) return;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, `rgba(${accent1}, 0.1)`);
  sky.addColorStop(0.45, `rgba(${accent2}, 0.09)`);
  sky.addColorStop(1, `rgba(${darkColor}, 0.4)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  for (const s of stars) {
    const alpha = 0.22 + 0.55 * (0.5 + 0.5 * Math.sin(time * s.speed * 2 + s.phase));
    ctx.fillStyle = `rgba(${starColor}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const vignette = ctx.createLinearGradient(0, height * 0.6, 0, height);
  vignette.addColorStop(0, `rgba(${darkColor}, 0)`);
  vignette.addColorStop(1, `rgba(${darkColor}, 0.62)`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, height * 0.6, width, height * 0.4);
}

function paintRibbons(): void {
  if (!glowCtx) return;
  glowCtx.clearRect(0, 0, width, height);
  const yTop = bandY(0);
  const yBottom = bandY(ROWS - 1);
  glowCtx.globalCompositeOperation = 'lighter';
  for (const b of bands) {
    const grad = glowCtx.createLinearGradient(0, yTop, 0, yBottom);
    const h1 = (baseHue + b.hueShift) % 360;
    const h2 = (baseHue + 90 + b.hueShift) % 360;
    grad.addColorStop(0, `hsla(${h1}, 92%, 68%, 0)`);
    grad.addColorStop(0.24, `hsla(${h1}, 94%, 70%, 0.52)`);
    grad.addColorStop(0.62, `hsla(${h2}, 92%, 64%, 0.4)`);
    grad.addColorStop(1, `hsla(${h2}, 92%, 60%, 0)`);
    glowCtx.fillStyle = grad;
    glowCtx.beginPath();
    glowCtx.moveTo(b.left[0], yTop);
    for (let r = 1; r < ROWS; r++) glowCtx.lineTo(b.left[r], bandY(r));
    for (let r = ROWS - 1; r >= 0; r--) glowCtx.lineTo(b.right[r], bandY(r));
    glowCtx.closePath();
    glowCtx.fill();
  }
  // source-atop 垂向衰減：只在已有光帶上疊一層向下加深的淡出
  glowCtx.globalCompositeOperation = 'source-atop';
  const fade = glowCtx.createLinearGradient(0, yTop, 0, yBottom);
  fade.addColorStop(0, `rgba(${darkColor}, 0)`);
  fade.addColorStop(1, `rgba(${darkColor}, 0.72)`);
  glowCtx.fillStyle = fade;
  glowCtx.fillRect(0, yTop, width, yBottom - yTop);
  glowCtx.globalCompositeOperation = 'source-over';
}

function render(): void {
  if (!ctx) return;
  paintSky();
  updateBands();
  paintRibbons();
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (glowCanvas) {
    ctx.filter = 'blur(14px)';
    ctx.globalAlpha = 0.7;
    ctx.drawImage(glowCanvas, 0, 0, width, height);
    ctx.filter = 'none';
    ctx.globalAlpha = 0.95;
    ctx.drawImage(glowCanvas, 0, 0, width, height);
  }
  ctx.restore();
}

function update(): void {
  time += 0.016;
  magnet *= 0.94;
  pulse *= 0.95;
}

function frame(): void {
  if (!running) return;
  update();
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
  magnet = Math.min(1, magnet + Math.abs(e.movementX || 0) * 0.02 + 0.08);
}

function onPointerDown(e: PointerEvent): void {
  pulse = 1;
  pulseX = e.clientX;
  pulseY = e.clientY;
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
  initScene();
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
  if (reducedMotion) render();
  else start();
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
    <canvas ref="canvasRef" class="veil-canvas" />
  </div>
</template>

<style scoped>
.veil-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
