<script setup lang="ts">
/**
 * SoapBubblesBackground — 虹彩肥皂泡背景。
 * Canvas 2D 繪製 22 個肥皂泡：干涉色虹彩膜 + 亮邊 + 高光，緩慢上升並隨陣風左右搖晃（指數 ease 追蹤目標速度）。
 * 臨近的泡用「頸部」做 metaball 式融合；點擊戳破並濺出水珠微粒。
 * 顏色以主題色為基底混入彩虹色相，跟隨 --accent-1-rgb / --accent-2-rgb。
 */
import { onMounted, onUnmounted, ref } from 'vue';

type RGB = [number, number, number];

interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  targetVx: number;
  phase: number;
  film: number;
  hue: number;
}

interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  r: number;
  hue: number;
}

const canvasRef = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let running = false;
let reducedMotion = false;
let width = 0;
let height = 0;
let accent1: RGB = [120, 160, 255];
let accent2: RGB = [180, 130, 255];
let baseHue = 210;
let time = 0;
let gust = 0;
let observer: MutationObserver | null = null;

const BUBBLE_COUNT = 22;
const MAX_DROPLETS = 80;
const bubbles: Bubble[] = [];
const droplets: Droplet[] = [];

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
}

function makeBubble(): Bubble {
  const r = 9 + Math.random() * 26;
  return {
    x: Math.random() * width,
    y: height + r + Math.random() * height * 0.4,
    r,
    vy: 0.25 + Math.random() * 0.55 + (35 - r) * 0.01,
    vx: 0,
    targetVx: 0,
    phase: Math.random() * Math.PI * 2,
    film: Math.random(),
    hue: Math.random() * 360,
  };
}

function initBubbles(): void {
  bubbles.length = 0;
  droplets.length = 0;
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    const b = makeBubble();
    b.y = Math.random() * height;
    bubbles.push(b);
  }
  gust = 0;
  time = 0;
}

function drawBubble(b: Bubble): void {
  if (!ctx) return;
  const { x, y, r } = b;
  const filmHue = (baseHue + b.hue) % 360;
  ctx.save();
  // 虹彩膜：8 個干涉色 stop 按膜厚插值出彩虹色斑
  const body = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.08, x, y, r);
  body.addColorStop(0, `hsla(${filmHue}, 82%, 74%, 0.03)`);
  body.addColorStop(0.35, `hsla(${(filmHue + 45) % 360}, 85%, 72%, 0.05)`);
  body.addColorStop(0.58, `hsla(${(filmHue + 90) % 360}, 88%, 70%, 0.07)`);
  body.addColorStop(0.72, `hsla(${(filmHue + 135) % 360}, 90%, 68%, ${0.09 + b.film * 0.08})`);
  body.addColorStop(0.84, `hsla(${(filmHue + 180) % 360}, 90%, 70%, ${0.13 + b.film * 0.14})`);
  body.addColorStop(0.93, `hsla(${(filmHue + 225) % 360}, 92%, 72%, ${0.2 + b.film * 0.16})`);
  body.addColorStop(1, `hsla(${(filmHue + 270) % 360}, 92%, 74%, 0.3)`);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // rim 亮邊
  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    rim.addColorStop(
      t,
      `hsla(${(baseHue + b.hue + t * 300) % 360}, 95%, 74%, ${0.3 + 0.3 * Math.sin(t * Math.PI)})`,
    );
  }
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.strokeStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, r - ctx.lineWidth * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // 主題色外圈，確保跟隨主題
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(${accent2}, 0.2)`;
  ctx.beginPath();
  ctx.arc(x, y, r - 1.5, 0, Math.PI * 2);
  ctx.stroke();

  // 高光點
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.16, r * 0.09, -Math.PI / 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNecks(): void {
  if (!ctx) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < bubbles.length; i++) {
    for (let j = i + 1; j < bubbles.length; j++) {
      const a = bubbles[i];
      const b = bubbles[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.hypot(dx, dy);
      const reach = (a.r + b.r) * 1.25;
      if (d > reach || d < 1) continue;
      const k = 1 - d / reach;
      ctx.strokeStyle = `hsla(${(baseHue + (a.hue + b.hue) / 2) % 360}, 90%, 74%, ${0.2 * k})`;
      ctx.lineWidth = Math.min(a.r, b.r) * 0.55 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function popAt(px: number, py: number): void {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < bubbles.length; i++) {
    const b = bubbles[i];
    const d = Math.hypot(b.x - px, b.y - py);
    if (d < b.r * 1.6 && d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  if (best < 0) return;
  const target = bubbles[best];
  const count = Math.min(14, MAX_DROPLETS - droplets.length);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 3;
    droplets.push({
      x: target.x + Math.cos(angle) * target.r * 0.5,
      y: target.y + Math.sin(angle) * target.r * 0.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.5,
      life: 1,
      r: 1 + Math.random() * 2.2,
      hue: (baseHue + target.hue) % 360,
    });
  }
  // 重用既有物件，避免 GC 增長
  Object.assign(target, makeBubble());
  target.y = height + target.r;
}

function update(): void {
  time += 0.016;
  gust *= 0.94;
  for (const b of bubbles) {
    b.targetVx = gust + Math.sin(b.phase + time * 0.7) * 0.35;
    b.vx += (b.targetVx - b.vx) * 0.06;
    b.x += b.vx;
    b.y -= b.vy;
    b.phase += 0.01;
    b.film = (b.film + 0.0015) % 1;
    if (b.y < -b.r * 2) {
      Object.assign(b, makeBubble());
      b.y = height + b.r;
    }
    if (b.x < -b.r) b.x = width + b.r;
    else if (b.x > width + b.r) b.x = -b.r;
  }
  for (let i = droplets.length - 1; i >= 0; i--) {
    const d = droplets[i];
    d.vy += 0.06;
    d.x += d.vx;
    d.y += d.vy;
    d.life -= 0.02;
    if (d.life <= 0 || d.y > height + 10) droplets.splice(i, 1);
  }
}

function render(): void {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  drawNecks();
  for (const b of bubbles) drawBubble(b);
  for (const d of droplets) {
    ctx.fillStyle = `hsla(${d.hue}, 95%, 78%, ${Math.max(0, d.life) * 0.9})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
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
  gust += (e.movementX || 0) * 0.02;
  if (gust > 3) gust = 3;
  if (gust < -3) gust = -3;
}

function onPointerDown(e: PointerEvent): void {
  popAt(e.clientX, e.clientY);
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
  initBubbles();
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
    <canvas ref="canvasRef" class="soap-canvas" />
  </div>
</template>

<style scoped>
.soap-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
