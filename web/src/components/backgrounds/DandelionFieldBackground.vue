<script setup lang="ts">
/**
 * DandelionFieldBackground — 蒲公英田野背景。
 * 底部草坡 + 10 株蒲公英，生命週期 sprout → flower → puffing → mature → wither → 重新發芽形成閉環。
 * mature 絨球按時間軸由外圈到內圈釋放種子；種子飄飛、落地、延遲發芽。
 * 指針移動形成風場（陣風）加速散種；點擊最近成熟絨球整朵炸開。
 * 種子上限 40，植株數固定 10，全部物件重用。
 */
import { onMounted, onUnmounted, ref } from 'vue';

type RGB = [number, number, number];
type Phase = 'sprout' | 'flower' | 'puffing' | 'mature' | 'wither';

interface Filament {
  angle: number;
  len: number;
  released: boolean;
}

interface Plant {
  x: number;
  y: number;
  h: number;
  phase: Phase;
  t: number;
  sway: number;
  puffR: number;
  filaments: Filament[];
  releaseIdx: number;
  releaseClock: number;
}

interface Seed {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  life: number;
  landed: boolean;
  germinate: number;
}

const canvasRef = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let running = false;
let reducedMotion = false;
let width = 0;
let height = 0;
let accent1: RGB = [130, 180, 255];
let accent2: RGB = [90, 200, 170];
let lightTuft = '200,220,255';
let gust = 0;
let observer: MutationObserver | null = null;

const PLANT_COUNT = 10;
const FILAMENTS = 34;
const MAX_SEEDS = 40;
const plants: Plant[] = [];
const seeds: Seed[] = [];

function parseRgb(raw: string, fallback: RGB): RGB {
  const parts = raw.split(',').map((v) => parseFloat(v.trim()));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

function lighten(rgb: RGB, amount: number): string {
  return rgb
    .map((v) => Math.round(v + (255 - v) * amount))
    .join(',');
}

function readTheme(): void {
  const styles = getComputedStyle(document.documentElement);
  accent1 = parseRgb(styles.getPropertyValue('--accent-1-rgb').trim(), accent1);
  accent2 = parseRgb(styles.getPropertyValue('--accent-2-rgb').trim(), accent2);
  lightTuft = lighten(accent1, 0.78);
}

function groundY(x: number): number {
  return height * 0.8 + Math.sin(x * 0.008) * height * 0.028;
}

function makeFilaments(): Filament[] {
  const arr: Filament[] = [];
  for (let i = 0; i < FILAMENTS; i++) {
    arr.push({
      angle: (i / FILAMENTS) * Math.PI * 2 + (Math.random() - 0.5) * 0.14,
      len: 0.7 + Math.random() * 0.3,
      released: false,
    });
  }
  arr.sort((a, b) => b.len - a.len);
  return arr;
}

function resetPlant(p: Plant): void {
  p.phase = 'sprout';
  p.t = 0;
  p.releaseIdx = 0;
  p.releaseClock = 0;
  p.filaments = makeFilaments();
}

function setPhase(p: Plant, phase: Phase): void {
  p.phase = phase;
  p.t = 0;
  p.releaseClock = 0;
}

function initPlants(): void {
  plants.length = 0;
  seeds.length = 0;
  const initial: Phase[] = ['mature', 'puffing', 'flower', 'sprout'];
  for (let i = 0; i < PLANT_COUNT; i++) {
    const x = (width * (i + 0.5)) / PLANT_COUNT + (Math.random() - 0.5) * 28;
    plants.push({
      x,
      y: groundY(x),
      h: 42 + Math.random() * 52,
      phase: initial[i % initial.length],
      t: Math.random() * 2,
      sway: 0,
      puffR: 12 + Math.random() * 8,
      filaments: makeFilaments(),
      releaseIdx: 0,
      releaseClock: 0,
    });
  }
  gust = 0;
}

function releaseOne(p: Plant, burst: number): void {
  const f = p.filaments[p.releaseIdx];
  if (!f) return;
  f.released = true;
  p.releaseIdx++;
  if (seeds.length >= MAX_SEEDS) return;
  const hx = p.x + p.sway;
  const hy = p.y - p.h;
  const tx = hx + Math.cos(f.angle) * p.puffR * f.len;
  const ty = hy + Math.sin(f.angle) * p.puffR * f.len;
  seeds.push({
    x: tx,
    y: ty,
    vx: Math.cos(f.angle) * (0.4 + Math.random() * 0.6) * burst + gust * 0.3,
    vy: Math.sin(f.angle) * (0.3 + Math.random() * 0.5) * burst - 0.5,
    rot: Math.random() * Math.PI * 2,
    life: 1,
    landed: false,
    germinate: 0,
  });
}

function updatePlant(p: Plant, dt: number): void {
  p.t += dt;
  p.sway = Math.sin(p.t * 1.3 + p.x * 0.05) * 4;
  switch (p.phase) {
    case 'sprout':
      if (p.t > 3) setPhase(p, 'flower');
      break;
    case 'flower':
      if (p.t > 4) setPhase(p, 'puffing');
      break;
    case 'puffing':
      if (p.t > 2.5) setPhase(p, 'mature');
      break;
    case 'mature': {
      p.releaseClock += dt * (1 + Math.abs(gust) * 0.6);
      if (p.t > 0.6 && p.releaseClock > 0.22) {
        p.releaseClock = 0;
        releaseOne(p, 1);
      }
      if (p.releaseIdx >= p.filaments.length || p.t > 10) setPhase(p, 'wither');
      break;
    }
    case 'wither':
      if (p.t > 3) resetPlant(p);
      break;
  }
}

function update(): void {
  const dt = 0.016;
  gust *= 0.96;
  for (const p of plants) updatePlant(p, dt);
  for (let i = seeds.length - 1; i >= 0; i--) {
    const s = seeds[i];
    if (!s.landed) {
      s.vx += gust * 0.015;
      s.vx *= 0.985;
      s.vy += 0.006;
      s.vy *= 0.99;
      s.x += s.vx;
      s.y += s.vy;
      s.rot += s.vx * 0.02;
      s.life -= 0.001;
      if (s.y >= groundY(s.x) || s.y > height + 10 || s.x < -20 || s.x > width + 20 || s.life <= 0) {
        s.landed = true;
        s.germinate = 4 + Math.random() * 5;
        s.y = Math.min(s.y, groundY(s.x));
      }
    } else {
      s.germinate -= dt;
      if (s.germinate <= 0) {
        const target = plants.find((p) => p.phase === 'wither') ?? plants[i % plants.length];
        resetPlant(target);
        seeds.splice(i, 1);
      }
    }
  }
}

function drawGround(): void {
  if (!ctx) return;
  const g = ctx.createLinearGradient(0, height * 0.7, 0, height);
  g.addColorStop(0, `rgba(${accent2}, 0.04)`);
  g.addColorStop(1, `rgba(${accent1}, 0.2)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, groundY(0));
  for (let x = 0; x <= width; x += 16) ctx.lineTo(x, groundY(x));
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
}

function drawPlant(p: Plant): void {
  if (!ctx) return;
  const hx = p.x + p.sway;
  const hy = p.y - p.h;
  ctx.save();
  ctx.strokeStyle = `rgba(${accent2}, 0.55)`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(p.x + p.sway * 0.4, p.y - p.h * 0.5, hx, hy);
  ctx.stroke();

  if (p.phase === 'flower') {
    ctx.fillStyle = `rgba(${accent1}, 0.8)`;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(hx + Math.cos(a) * 5, hy + Math.sin(a) * 5, 5, 2.4, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(${accent2}, 0.95)`;
    ctx.beginPath();
    ctx.arc(hx, hy, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.phase === 'puffing' || p.phase === 'mature' || p.phase === 'wither') {
    const alpha = p.phase === 'wither' ? 0.32 : 1;
    const r = p.puffR * (p.phase === 'puffing' ? 0.75 : 1);
    ctx.strokeStyle = `rgba(${lightTuft}, ${0.5 * alpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const f of p.filaments) {
      if (f.released) continue;
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(f.angle) * r * f.len, hy + Math.sin(f.angle) * r * f.len);
    }
    ctx.stroke();
    ctx.fillStyle = `rgba(${lighten(accent1, 0.9)}, ${0.75 * alpha})`;
    for (const f of p.filaments) {
      if (f.released) continue;
      ctx.beginPath();
      ctx.arc(hx + Math.cos(f.angle) * r * f.len, hy + Math.sin(f.angle) * r * f.len, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSeed(s: Seed): void {
  if (!ctx) return;
  const a = s.landed ? 0.35 : Math.max(0.2, s.life);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.rot);
  ctx.strokeStyle = `rgba(${lightTuft}, ${a * 0.85})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -5);
  ctx.stroke();
  ctx.fillStyle = `rgba(${lighten(accent1, 0.9)}, ${a})`;
  ctx.beginPath();
  ctx.arc(0, -6, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function render(): void {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  drawGround();
  for (const p of plants) drawPlant(p);
  for (const s of seeds) drawSeed(s);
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
  gust += (e.movementX || 0) * 0.025;
  if (gust > 4) gust = 4;
  if (gust < -4) gust = -4;
}

function onPointerDown(e: PointerEvent): void {
  let best: Plant | null = null;
  let bestDist = 90;
  for (const p of plants) {
    if (p.phase !== 'mature' && p.phase !== 'puffing') continue;
    const d = Math.hypot(p.x + p.sway - e.clientX, p.y - p.h - e.clientY);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  if (!best) return;
  const chosen: Plant = best;
  while (chosen.releaseIdx < chosen.filaments.length) releaseOne(chosen, 2.2);
  setPhase(chosen, 'wither');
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
  initPlants();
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
    <canvas ref="canvasRef" class="dandelion-canvas" />
  </div>
</template>

<style scoped>
.dandelion-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
