<script setup lang="ts">
/**
 * SnowfallBackground — 六角雪花背景。
 * 三層景深 + 自轉 + 主題色微光，讓「雪花」真的像雪花而不是純白圓點。
 */
import { onMounted, onUnmounted, ref } from 'vue';

const canvasRef = ref<HTMLCanvasElement | null>(null);

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  driftPhase: number;
  driftSpeed: number;
  rotation: number;
  spin: number;
  opacity: number;
  lineWidth: number;
  glow: boolean;
}

let ctx: CanvasRenderingContext2D | null = null;
let flakes: Flake[] = [];
let rafId = 0;
let width = 0;
let height = 0;
let isDark = false;
let accent = '59,130,246';
let reducedMotion = false;
let observer: MutationObserver | null = null;

const FLAKE_COUNT = 48;

/** 六角對稱分支 + 兩側小分叉。畫的是結晶輪廓，不是實心圓。 */
function drawCrystal(x: number, y: number, r: number, rot: number) {
  if (!ctx) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const bx = Math.cos(a);
    const by = Math.sin(a);
    ctx.moveTo(0, 0);
    ctx.lineTo(bx * r, by * r);
    for (const t of [0.45, 0.72]) {
      const px = bx * r * t;
      const py = by * r * t;
      for (const side of [-1, 1]) {
        const ba = a + side * 0.85;
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ba) * r * 0.2, py + Math.sin(ba) * r * 0.2);
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

function createFlakes(count: number): Flake[] {
  const arr: Flake[] = [];
  for (let i = 0; i < count; i++) {
    // i % 3 決定景深：0 遠（小、淡、慢）→ 2 近（大、亮、快）
    const depth = i % 3;
    const r =
      depth === 0
        ? 1.4 + Math.random() * 1.6
        : depth === 1
          ? 2.6 + Math.random() * 2
          : 4.2 + Math.random() * 2.8;
    arr.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r,
      speed: 0.28 + Math.random() * 0.5 + depth * 0.28,
      drift: 8 + Math.random() * 22 + depth * 6,
      driftPhase: Math.random() * Math.PI * 2,
      driftSpeed: 0.004 + Math.random() * 0.012,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.012,
      opacity:
        depth === 0
          ? 0.25 + Math.random() * 0.15
          : depth === 1
            ? 0.45 + Math.random() * 0.2
            : 0.65 + Math.random() * 0.25,
      lineWidth: depth === 2 ? 1.1 : 0.7,
      glow: depth === 2,
    });
  }
  return arr;
}

function readTheme() {
  isDark = document.documentElement.classList.contains('dark');
  const styles = getComputedStyle(document.documentElement);
  accent = styles.getPropertyValue('--accent-1-rgb').trim() || '59,130,246';
}

function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  // 深色底用白雪花配主題色微光；淺色底直接用主題色，灰點在淺底上看不清
  const stroke = isDark ? '255,255,255' : accent;
  for (const f of flakes) {
    f.driftPhase += f.driftSpeed;
    f.rotation += f.spin;
    f.y += f.speed;
    const x = f.x + Math.sin(f.driftPhase) * f.drift;
    if (f.y - f.r > height) {
      f.y = -f.r - 2;
      f.x = Math.random() * width;
    }
    ctx.globalAlpha = f.opacity;
    ctx.strokeStyle = `rgb(${stroke})`;
    ctx.lineWidth = f.lineWidth;
    if (f.glow) {
      ctx.shadowBlur = 5;
      ctx.shadowColor = `rgba(${accent}, 0.55)`;
    } else {
      ctx.shadowBlur = 0;
    }
    drawCrystal(x, f.y, f.r, f.rotation);
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  rafId = requestAnimationFrame(draw);
}

function resize() {
  const c = canvasRef.value;
  if (!c) return;
  const parent = c.parentElement;
  if (!parent) return;
  width = parent.clientWidth;
  height = parent.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = width * dpr;
  c.height = height * dpr;
  c.style.width = `${width}px`;
  c.style.height = `${height}px`;
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  flakes = createFlakes(FLAKE_COUNT);
}

function onResize() {
  cancelAnimationFrame(rafId);
  resize();
  if (!reducedMotion) rafId = requestAnimationFrame(draw);
  else draw();
}

onMounted(() => {
  const c = canvasRef.value;
  if (!c) return;
  ctx = c.getContext('2d');
  if (!ctx) return;
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  readTheme();
  resize();
  if (!reducedMotion) rafId = requestAnimationFrame(draw);
  else draw();
  window.addEventListener('resize', onResize);
  observer = new MutationObserver(readTheme);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });
});

onUnmounted(() => {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', onResize);
  observer?.disconnect();
});
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
    <canvas ref="canvasRef" class="snow-canvas" />
  </div>
</template>

<style scoped>
.snow-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
</style>
