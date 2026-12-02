<script setup lang="ts">
/**
 * ClickParticles — 点击粒子特效（独立组件）。
 * 颜色跟随主题 --accent-1/--accent-2，点击按钮/链接时触发彩虹爆发。
 *
 * 后台可控项（useSettings）：
 * - clickEffectEnabled 总开关（关闭时监听与绘制全部停用）
 * - clickEffect     形态：爱心 / 炸开圆点 / 星星 / 烟花 / 花瓣 / 彩带 / 涟漪 / 自定义图片
 * - clickEffectSize 大小倍率 0.4~3（1 = 原始）
 * - clickEffectGlow 发光样式：无 / 柔和 / 强光 / 霓虹
 * - clickEffectGlowIntensity 发光强度 0~100
 * - clickEffectMulticolor 是否多彩（关闭则只用主题色）
 *
 * 八种形态做成不同的运动与绘制，让前台表现对得上后台描述：
 * - hearts   柔和飘心：慢速上升 + 左右轻摆 + 呼吸缩放 + 柔和渐变
 * - burst    四散弹开：全向高速放射 + 拖尾 + 白色高光
 * - sparkle  向上迸射：四芒星光 + 向上拖尾 + 闪烁脉动
 * - firework 烟花绽放：全向抛射 + 重力弧线 + 长拖尾 + 末端闪烁消散
 * - petal    飘落花瓣：花瓣形 + 左右摇摆 + scaleX 翻面 + 缓慢下坠
 * - confetti 庆祝彩带：矩形彩片 + 快速旋转翻面 + 重力飘落
 * - ripple   涟漪光环：点击点扩散的同心圆环（非散点渲染）
 * - custom   上传图案：向上轻飘 + 原图旋转
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSettings } from '../../composables/useSettings';

/**
 * effectOverride / autoListen 给特效展示页做本地预览用：
 * 传了 override 就不写全局设置，也不监听全站点击，只由页面按钮调用 emitPreview。
 * 默认行为保持不变，现有调用方无需改动。
 */
const props = withDefaults(
  defineProps<{ effectOverride?: string; autoListen?: boolean }>(),
  { effectOverride: '', autoListen: true },
);

const particleCanvasRef = ref<HTMLCanvasElement | null>(null);
const {
  clickEffectEnabled,
  clickEffect,
  customClickImage,
  clickEffectSize,
  clickEffectGlow,
  clickEffectGlowIntensity,
  clickEffectMulticolor,
} = useSettings();
const route = useRoute();
const isAdmin = computed(() => route.path.startsWith('/admin'));
const activeEffect = computed(() => props.effectOverride || clickEffect.value);

type ParticleKind = 'hearts' | 'burst' | 'sparkle' | 'firework' | 'petal' | 'confetti' | 'ripple' | 'custom';
type GlowKind = 'none' | 'soft' | 'strong' | 'neon';

interface Particle {
  x: number; y: number; vx: number; vy: number;
  size: number; alpha: number; decay: number;
  useAccent2: boolean; rotation: number; rotationSpeed: number;
  kind: ParticleKind; img?: HTMLImageElement;
  isBurst?: boolean; burstRgb?: string;
  glowPhase: number;
  /** 存活帧数：用于呼吸/闪烁/摆动随时间推进 */
  age: number;
  /** 拖尾历史点（burst/sparkle/烟花/爆发） */
  trail: Array<{ x: number; y: number }>;
  /** 闪烁相位，避免所有粒子同步闪 */
  twinklePhase: number;
  /** 个体随机种子，让同批粒子节奏错开 */
  seed: number;
}

let particleCtx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let rafId = 0;
let dpr = 1;
let accent1 = '#06b6d4';
let accent2 = '#2563eb';

const BURST_COLORS = [
  '255,107,107', '255,193,7', '76,175,80', '33,150,243',
  '156,39,176', '255,64,129', '0,229,255', '255,235,59', '255,87,34',
];

let customImg: HTMLImageElement | null = null;
function loadCustomImage(src: string) {
  if (!src) { customImg = null; return; }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => { customImg = img; };
  img.onerror = () => { customImg = null; };
  img.src = src;
}
loadCustomImage(customClickImage.value);

function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  return `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)}`;
}
function readAccentColors() {
  const s = getComputedStyle(document.documentElement);
  const a1 = s.getPropertyValue('--accent-1').trim();
  const a2 = s.getPropertyValue('--accent-2').trim();
  if (a1) accent1 = a1;
  if (a2) accent2 = a2;
}

/** 心形路径，size 为半宽 */
function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const topCurveHeight = size * 0.3;
  ctx.beginPath();
  ctx.moveTo(x, y + topCurveHeight);
  ctx.bezierCurveTo(x, y, x - size, y, x - size, y + topCurveHeight);
  ctx.bezierCurveTo(x - size, y + (size + topCurveHeight) / 2, x, y + (size + topCurveHeight) / 2, x, y + size);
  ctx.bezierCurveTo(x, y + (size + topCurveHeight) / 2, x + size, y + (size + topCurveHeight) / 2, x + size, y + topCurveHeight);
  ctx.bezierCurveTo(x + size, y, x, y, x, y + topCurveHeight);
  ctx.closePath();
}

/** 四芒星光路径：细长十字光芒，比五角星更像"迸射" */
function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const waist = size * 0.16;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + waist, y - waist, x + size, y);
  ctx.quadraticCurveTo(x + waist, y + waist, x, y + size);
  ctx.quadraticCurveTo(x - waist, y + waist, x - size, y);
  ctx.quadraticCurveTo(x - waist, y - waist, x, y - size);
  ctx.closePath();
}

/** 花瓣路径：尖端朝上、底部收窄，配合 scaleX 翻面模拟飘落翻转 */
function drawPetal(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.95, -size * 0.45, size * 0.62, size * 0.7, 0, size);
  ctx.bezierCurveTo(-size * 0.62, size * 0.7, -size * 0.95, -size * 0.45, 0, -size);
  ctx.closePath();
}

/** 按粒子形态描出路径，供发光描边/填充复用 */
function traceShape(ctx: CanvasRenderingContext2D, p: Particle) {
  if (p.kind === 'sparkle') drawSparkle(ctx, 0, 0, p.size);
  else if (p.kind === 'hearts') drawHeart(ctx, 0, 0, p.size);
  else if (p.kind === 'petal') drawPetal(ctx, p.size);
  else if (p.kind === 'confetti') ctx.rect(-p.size * 0.31, -p.size * 0.68, p.size * 0.62, p.size * 1.36);
  else { ctx.beginPath(); ctx.arc(0, 0, p.size, 0, Math.PI * 2); }
}

/**
 * 按当前发光设置配置画布阴影。
 * 用 shadowBlur + shadowColor 实现发光，比叠加多层绘制便宜且更平滑。
 */
function applyGlow(ctx: CanvasRenderingContext2D, rgb: string, size: number, alpha: number) {
  const glow = clickEffectGlow.value as GlowKind;
  if (glow === 'none') {
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    return;
  }
  const k = Math.max(0, Math.min(100, clickEffectGlowIntensity.value)) / 100;
  const base = glow === 'soft' ? 8 : glow === 'strong' ? 22 : 34; // neon
  const radius = base * (0.4 + k * 1.1) + size * 0.8;
  const strength = glow === 'neon' ? 1 : glow === 'strong' ? 0.85 : 0.6;
  ctx.shadowBlur = radius;
  ctx.shadowColor = `rgba(${rgb}, ${Math.min(1, strength * (0.5 + k * 0.5)) * alpha})`;
}

function spawnParticles(x: number, y: number, isBurst = false) {
  const kind: ParticleKind = activeEffect.value === 'custom' && customImg ? 'custom' : (activeEffect.value as ParticleKind);
  // 大小倍率在此统一生效，各分支只给出基础尺寸
  const scale = Math.max(0.4, Math.min(3, clickEffectSize.value || 1));
  const multicolor = clickEffectMulticolor.value;
  const count = isBurst ? 30 : (
    kind === 'hearts' ? 14 :
    kind === 'burst' ? 20 :
    kind === 'sparkle' ? 16 :
    kind === 'firework' ? 24 :
    kind === 'petal' ? 18 :
    kind === 'confetti' ? 28 :
    kind === 'ripple' ? 4 : 12
  );

  for (let i = 0; i < count; i++) {
    let vx = 0, vy = 0, size = 0, decay = 0, rotationSpeed = 0;
    let particleKind = kind;
    let burstRgb: string | undefined;
    let seed = Math.random();

    if (isBurst) {
      // 交互元素爆发：全向放射 + 彩虹（与原行为一致，用于按钮/链接）
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 6;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed - 1;
      size = (2.5 + Math.random() * 6) * scale;
      decay = 0.016 + Math.random() * 0.01;
      particleKind = 'burst';
      burstRgb = BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)];
      rotationSpeed = (Math.random() - 0.5) * 0.2;
    } else if (kind === 'hearts') {
      // 柔和飘心：慢速上升、左右轻摆、几乎不旋转
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
      const speed = 0.8 + Math.random() * 1.6;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      size = (7 + Math.random() * 9) * scale;
      decay = 0.004 + Math.random() * 0.004; // 生命周期长，慢慢飘散
      rotationSpeed = (Math.random() - 0.5) * 0.05;
    } else if (kind === 'burst') {
      // 四散弹开：全向高速放射
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 5.5;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      size = (3 + Math.random() * 5) * scale;
      decay = 0.014 + Math.random() * 0.01;
      rotationSpeed = (Math.random() - 0.5) * 0.3;
    } else if (kind === 'sparkle') {
      // 向上迸射：向上为主，配拖尾与闪烁
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.0;
      const speed = 2 + Math.random() * 3.5;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      size = (4 + Math.random() * 6) * scale;
      decay = 0.012 + Math.random() * 0.008;
      rotationSpeed = (Math.random() - 0.5) * 0.1;
    } else if (kind === 'firework') {
      // 烟花绽放：全向抛射 + 略微上偏 + 重力弧线，长拖尾
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 4.5;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed - 1.5;
      size = (2 + Math.random() * 3.5) * scale;
      decay = 0.009 + Math.random() * 0.006;
      rotationSpeed = 0;
      if (multicolor) burstRgb = BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)];
    } else if (kind === 'petal') {
      // 飘落花瓣：初速弱、靠重力缓慢下坠，左右摇摆
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const speed = 0.5 + Math.random() * 1.2;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed * 0.4;
      size = (6 + Math.random() * 6) * scale;
      decay = 0.004 + Math.random() * 0.003;
      rotationSpeed = (Math.random() - 0.5) * 0.06;
    } else if (kind === 'confetti') {
      // 庆祝彩带：向两侧上方喷出 + 重力飘落 + 快速旋转翻面
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.0;
      const speed = 2.5 + Math.random() * 4;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      size = (5 + Math.random() * 5) * scale;
      decay = 0.008 + Math.random() * 0.006;
      rotationSpeed = (Math.random() - 0.5) * 0.35;
      if (multicolor) burstRgb = BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)];
    } else if (kind === 'ripple') {
      // 涟漪光环：位置固定，半径靠 age 扩散；seed 存环的相位延迟（0/0.25/0.5/0.75）
      vx = 0; vy = 0;
      size = (2 + Math.random() * 1.2) * scale;
      decay = 0.024;
      rotationSpeed = 0;
      seed = i / count;
    } else {
      // custom：上传图案向上轻飘
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.9;
      const speed = 1 + Math.random() * 2.2;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      size = (20 + Math.random() * 14) * scale;
      decay = 0.008 + Math.random() * 0.006;
      rotationSpeed = (Math.random() - 0.5) * 0.06;
    }

    particles.push({
      x, y, vx, vy, size,
      alpha: 1,
      decay,
      useAccent2: Math.random() > 0.5,
      rotation: (Math.random() - 0.5) * (particleKind === 'hearts' ? 0.4 : 1),
      rotationSpeed,
      kind: particleKind,
      img: customImg || undefined,
      isBurst, burstRgb,
      glowPhase: Math.random() * Math.PI * 2,
      age: 0,
      trail: [],
      twinklePhase: Math.random() * Math.PI * 2,
      seed,
    });
  }
}

function draw() {
  if (!particleCtx || !particleCanvasRef.value) return;
  const w = particleCanvasRef.value.width / dpr;
  const h = particleCanvasRef.value.height / dpr;
  const ctx = particleCtx;
  ctx.clearRect(0, 0, w, h);

  const rgb1 = hexToRgb(accent1);
  const rgb2 = hexToRgb(accent2);
  const multicolor = clickEffectMulticolor.value;
  const glow = clickEffectGlow.value as GlowKind;
  const scale = Math.max(0.4, Math.min(3, clickEffectSize.value || 1));

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age++;

    // 不同形态用不同重力/阻力：飘心/花瓣缓慢升降，迸射靠初速，圆点与彩带下坠
    const gravity = p.kind === 'hearts' ? -0.012
      : p.kind === 'petal' ? 0.006
      : p.kind === 'ripple' ? 0
      : p.kind === 'firework' ? 0.055
      : p.kind === 'confetti' ? 0.045
      : p.kind === 'custom' ? -0.004
      : p.isBurst ? 0.06
      : p.kind === 'burst' ? 0.03
      : 0.01;
    p.vy += gravity;
    const drag = p.kind === 'hearts' ? 0.994
      : p.kind === 'petal' ? 0.99
      : p.kind === 'ripple' ? 1
      : p.kind === 'firework' ? 0.988
      : 0.985;
    p.vx *= drag;
    p.vy *= drag;
    // 正弦侧摆，让轨迹不是直线
    if (p.kind === 'hearts') p.vx += Math.sin(p.age * 0.07 + p.seed * 6.28) * 0.018;
    if (p.kind === 'petal') p.vx += Math.sin(p.age * 0.05 + p.seed * 6.28) * 0.025;

    const wantTrail = p.kind === 'burst' || p.kind === 'sparkle' || p.kind === 'firework' || !!p.isBurst;
    if (wantTrail) {
      p.trail.push({ x: p.x, y: p.y });
      const maxTrail = p.kind === 'firework' ? 16 : 9;
      if (p.trail.length > maxTrail) p.trail.shift();
    }

    p.x += p.vx;
    p.y += p.vy;
    p.rotation += p.rotationSpeed;
    p.alpha -= p.decay;
    if (p.alpha <= 0 || p.y > h + 60 || p.y < -80 || p.x < -80 || p.x > w + 80) {
      particles.splice(i, 1);
      continue;
    }

    // 多彩关闭时：彩虹色退化为主题色，其余粒子统一用一个主题色
    const rgb = multicolor
      ? (p.burstRgb || (p.useAccent2 ? rgb2 : rgb1))
      : (glow === 'neon' ? rgb1 : (p.useAccent2 ? rgb2 : rgb1));

    const a = Math.max(0, Math.min(1, p.alpha));
    ctx.save();

    // 涟漪：每个粒子是一圈扩散的环，seed 决定起始延迟，形成同心涟漪
    if (p.kind === 'ripple') {
      ctx.translate(p.x, p.y);
      const delay = p.seed * 12;
      const effAge = p.age - delay;
      if (effAge > 0) {
        const life = 46 - delay;
        const radius = 6 + effAge * 2.6 * scale;
        const ringAlpha = Math.max(0, 1 - effAge / life);
        ctx.globalAlpha = ringAlpha * 0.9;
        applyGlow(ctx, rgb, 10, ringAlpha);
        ctx.strokeStyle = `rgba(${rgb},1)`;
        ctx.lineWidth = Math.max(1, p.size * (1 - (effAge / life) * 0.6));
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
      continue;
    }

    // 拖尾画在粒子下方：从最老的点连到当前位置
    if (wantTrail && p.trail.length > 1) {
      ctx.globalAlpha = a * 0.45;
      ctx.strokeStyle = `rgba(${rgb},0.9)`;
      ctx.lineWidth = Math.max(1, p.size * 0.35);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.trail[0].x, p.trail[0].y);
      for (let t = 1; t < p.trail.length; t++) ctx.lineTo(p.trail[t].x, p.trail[t].y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    ctx.translate(p.x, p.y);

    if (p.kind === 'custom' && p.img) {
      ctx.rotate(p.rotation);
      ctx.globalAlpha = a;
      applyGlow(ctx, rgb, p.size, a * 0.6);
      ctx.drawImage(p.img, -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.shadowBlur = 0;
    } else {
      // 霓虹：旋转后画双层描边（外粗半透明 + 内细亮白），形成"描边 + 外发光"
      if (glow === 'neon') {
        ctx.save();
        ctx.rotate(p.rotation);
        traceShape(ctx, p);
        applyGlow(ctx, rgb, p.size, a);
        ctx.strokeStyle = `rgba(${rgb},${a * 0.85})`;
        ctx.lineWidth = Math.max(1.5, p.size * 0.3);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = `rgba(255,255,255,${a * 0.9})`;
        ctx.lineWidth = Math.max(0.8, p.size * 0.1);
        ctx.stroke();
        ctx.restore();
      }

      ctx.rotate(p.rotation);

      if (p.kind === 'hearts') {
        // 呼吸缩放 + 顶白底透的柔和渐变
        const breath = 1 + Math.sin(p.age * 0.11 + p.seed * 6.28) * 0.13;
        ctx.scale(breath, breath);
        ctx.globalAlpha = a;
        applyGlow(ctx, rgb, p.size, a);
        const g = ctx.createLinearGradient(0, -p.size, 0, p.size);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.35, `rgba(${rgb},1)`);
        g.addColorStop(1, `rgba(${rgb},0.4)`);
        ctx.fillStyle = g;
        drawHeart(ctx, 0, 0, p.size);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (p.kind === 'sparkle') {
        // 闪烁脉动：大小感知靠透明度起伏，配合四芒星光
        const twinkle = 0.65 + Math.sin(p.age * 0.28 + p.twinklePhase) * 0.35;
        ctx.globalAlpha = a * twinkle;
        applyGlow(ctx, rgb, p.size, a * twinkle);
        ctx.fillStyle = `rgba(${rgb},1)`;
        drawSparkle(ctx, 0, 0, p.size);
        ctx.fill();
        ctx.shadowBlur = 0;
        // 中心亮点
        ctx.globalAlpha = a * twinkle * 0.9;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, p.size * 0.16), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'petal') {
        // 花瓣翻面：scaleX 随正弦周期压扁，配顶白底透渐变
        const flip = Math.abs(Math.sin(p.age * 0.09 + p.seed * 6.28));
        ctx.scale(Math.max(0.15, flip), 1);
        ctx.globalAlpha = a;
        applyGlow(ctx, rgb, p.size, a);
        const g = ctx.createLinearGradient(0, -p.size, 0, p.size);
        g.addColorStop(0, 'rgba(255,255,255,0.8)');
        g.addColorStop(0.5, `rgba(${rgb},1)`);
        g.addColorStop(1, `rgba(${rgb},0.5)`);
        ctx.fillStyle = g;
        drawPetal(ctx, p.size);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (p.kind === 'confetti') {
        // 彩带翻面：矩形 + scaleX 翻转，侧边留一道高光
        const flip = Math.abs(Math.sin(p.age * 0.16 + p.seed * 6.28));
        ctx.scale(Math.max(0.2, flip), 1);
        ctx.globalAlpha = a;
        applyGlow(ctx, rgb, p.size, a);
        ctx.fillStyle = `rgba(${rgb},1)`;
        const cw = p.size * 0.62, ch = p.size * 1.36;
        ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = a * 0.5;
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(-cw / 2, -ch / 2, cw * 0.32, ch);
      } else {
        // burst / firework：实心圆点 + 白色高光；烟花末端闪烁消散
        const flicker = p.kind === 'firework' && p.alpha < 0.4
          ? 0.45 + Math.abs(Math.sin(p.age * 0.55 + p.twinklePhase)) * 0.55
          : 1;
        ctx.globalAlpha = a * flicker;
        applyGlow(ctx, rgb, p.size, a * flicker);
        ctx.fillStyle = `rgba(${rgb},1)`;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (p.size > 2) {
          ctx.globalAlpha = a * flicker * 0.7;
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath();
          ctx.arc(-p.size * 0.28, -p.size * 0.28, p.size * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

let lastTime = 0;
function loop(time: number) {
  if (time - lastTime > 33) { draw(); lastTime = time; }
  rafId = requestAnimationFrame(loop);
}

function resize() {
  const pc = particleCanvasRef.value;
  if (!pc) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  pc.width = w * dpr; pc.height = h * dpr;
  pc.style.width = `${w}px`; pc.style.height = `${h}px`;
  if (particleCtx) particleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function isInteractiveTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return !!el.closest('button, a, [role="button"], input, textarea, select, label');
}

function handleClick(e: MouseEvent) {
  if (isAdmin.value) return;
  // 总开关关闭时不再生成粒子（组件若仍被挂载也安全）
  if (!clickEffectEnabled.value) return;
  const isBurst = isInteractiveTarget(e.target);
  spawnParticles(e.clientX, e.clientY, isBurst);
}

/** 后台改设置后立即在页面上试一下（用于预览按钮） */
function emitPreview(x: number, y: number, burst = true) {
  // 展示页的本地预览有自己的 override，不受全站总开关影响
  if (!clickEffectEnabled.value && !props.effectOverride) return;
  spawnParticles(x, y, burst);
}
defineExpose({ emitPreview });

let observer: MutationObserver | null = null;

onMounted(() => {
  const pc = particleCanvasRef.value;
  if (!pc) return;
  particleCtx = pc.getContext('2d');
  readAccentColors();
  resize();
  rafId = requestAnimationFrame(loop);

  window.addEventListener('resize', resize);
  if (props.autoListen) document.addEventListener('click', handleClick);

  observer = new MutationObserver(() => { readAccentColors(); });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'data-theme', 'class'],
  });
});

onUnmounted(() => {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', resize);
  document.removeEventListener('click', handleClick);
  observer?.disconnect();
});

watch(customClickImage, (url) => loadCustomImage(url));
</script>

<template>
  <!-- 点击粒子画布（穿透所有页面元素，确保可见） -->
  <canvas
    ref="particleCanvasRef"
    aria-hidden="true"
    class="pointer-events-none fixed inset-0 z-[50] h-full w-full"
  />
</template>
