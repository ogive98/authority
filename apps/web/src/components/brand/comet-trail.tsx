"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Tone = "dark" | "light";

const CYCLE_MS = 16000;
const FRAME_MS = 33;

const PALETTES = {
  dark: {
    head: "rgba(205, 255, 244,",
    tail: "rgba(78, 216, 195,",
    dustA: "rgba(176, 255, 238,",
    dustB: "rgba(78, 216, 195,",
  },
  light: {
    head: "rgba(11, 122, 109,",
    tail: "rgba(11, 122, 109,",
    dustA: "rgba(11, 122, 109,",
    dustB: "rgba(11, 122, 109,",
  },
} as const;

type Comet = {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  start: number;
  dur: number;
  micro: boolean;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  ttl: number;
  r: number;
  a: number;
  tw: number;
  twSpeed: number;
  bright: boolean;
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mixSeed(seed: number, index: number, salt: number) {
  return (seed ^ Math.imul(index + 7, 0x9e3779b1) ^ salt) >>> 0;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function span(
  px: number,
  py: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
) {
  let t = Infinity;
  if (dx > 1e-4) t = Math.min(t, (width * 0.94 - px) / dx);
  if (dx < -1e-4) t = Math.min(t, (width * 0.06 - px) / dx);
  if (dy > 1e-4) t = Math.min(t, (height * 0.94 - py) / dy);
  if (dy < -1e-4) t = Math.min(t, (height * 0.06 - py) / dy);
  return Math.max(0, t);
}

/**
 * Comète périodique discrète (au plus une principale par 16 s, parfois une
 * micro-comète, parfois aucune) et traînée de poussière cosmique derrière le
 * curseur.
 */
export function CometTrail({
  tone = "dark",
  seed,
  className,
}: {
  tone?: Tone;
  seed?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const palette = PALETTES[tone];
    const baseSeed = seed ?? Math.floor(Math.random() * 0xffffffff);

    let width = 1;
    let height = 1;
    let frame = 0;
    let running = false;
    let lastPaint = -Infinity;
    let lastTime = 0;
    let cycle = -1;
    let comets: Comet[] = [];
    const particles: Particle[] = [];

    const buildCycle = (index: number): Comet[] => {
      const rnd = mulberry32(mixSeed(baseSeed, index, 0x5bd1e995));
      const list: Comet[] = [];
      const make = (micro: boolean, maxStart: number) => {
        const angle = rnd() * Math.PI * 2;
        const ux = Math.cos(angle);
        const uy = Math.sin(angle);
        const px = width * (0.2 + rnd() * 0.6);
        const py = height * (0.2 + rnd() * 0.6);
        const minDim = Math.min(width, height);
        const target =
          minDim * (micro ? 0.11 + rnd() * 0.06 : 0.21 + rnd() * 0.08);
        const fwd = span(px, py, ux, uy, width, height);
        const back = span(px, py, -ux, -uy, width, height);
        const half = Math.max(6, Math.min(target / 2, fwd, back));
        const start = rnd() * maxStart;
        const dur = (micro ? 1100 : 1500) + rnd() * (micro ? 500 : 600);
        list.push({
          sx: px - ux * half,
          sy: py - uy * half,
          ex: px + ux * half,
          ey: py + uy * half,
          start,
          dur,
          micro,
        });
      };
      if (rnd() < 0.62) make(false, 700);
      if (rnd() < 0.32) make(true, 9000);
      return list;
    };

    const emitDust = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
    ) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const steps = Math.min(14, Math.max(1, Math.floor(dist / 2.6)));
      const baseAngle = Math.atan2(dy, dx);
      for (let i = 1; i <= steps; i += 1) {
        const ratio = i / steps;
        const px = x0 + dx * ratio + (Math.random() - 0.5) * 7;
        const py = y0 + dy * ratio + (Math.random() - 0.5) * 7;
        const spread = (Math.random() - 0.5) * 1.7;
        const speed = 4 + Math.random() * 14;
        particles.push({
          x: px,
          y: py,
          vx: Math.cos(baseAngle + spread) * speed,
          vy: Math.sin(baseAngle + spread) * speed - 4,
          life: 0,
          ttl: 0.7 + Math.random() * 0.9,
          r: 0.5 + Math.random() * 1.1,
          a: 0.32 + Math.random() * 0.5,
          tw: Math.random() * Math.PI * 2,
          twSpeed: 4 + Math.random() * 6,
          bright: Math.random() > 0.55,
        });
      }
      while (particles.length > 220) particles.shift();
    };

    let hasLast = false;
    let lastX = 0;
    let lastY = 0;
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const inside =
        x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      if (!inside) {
        hasLast = false;
        return;
      }
      if (!hasLast) {
        hasLast = true;
        lastX = x;
        lastY = y;
        return;
      }
      const dist = Math.hypot(x - lastX, y - lastY);
      if (dist < 2.2) return;
      emitDust(lastX, lastY, x, y);
      lastX = x;
      lastY = y;
    };

    const drawComet = (comet: Comet, localMs: number) => {
      const elapsed = localMs - comet.start;
      if (elapsed < 0 || elapsed > comet.dur) return;
      const u = elapsed / comet.dur;
      const env =
        smoothstep(0.02, 0.24, u) * (1 - smoothstep(0.74, 1, u));
      if (env <= 0.001) return;

      const move = u * u * (3 - 2 * u);
      const hx = comet.sx + (comet.ex - comet.sx) * move;
      const hy = comet.sy + (comet.ey - comet.sy) * move;
      const tailFrac = comet.micro ? 0.45 : 0.5;
      const tailT = Math.max(0, move - tailFrac);
      const tx = comet.sx + (comet.ex - comet.sx) * tailT;
      const ty = comet.sy + (comet.ey - comet.sy) * tailT;
      const k = comet.micro ? 0.62 : 1;

      if (Math.hypot(hx - tx, hy - ty) > 1) {
        const grad = ctx.createLinearGradient(hx, hy, tx, ty);
        grad.addColorStop(0, `${palette.tail} ${(0.5 * env * k + 0.1).toFixed(3)})`);
        grad.addColorStop(0.45, `${palette.tail} ${(0.2 * env * k).toFixed(3)})`);
        grad.addColorStop(1, `${palette.tail} 0)`);
        ctx.lineCap = "round";
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.25 * k;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      const glowR = 10 * k;
      const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, glowR);
      glow.addColorStop(0, `${palette.head} ${(0.42 * env * k).toFixed(3)})`);
      glow.addColorStop(0.4, `${palette.tail} ${(0.15 * env * k).toFixed(3)})`);
      glow.addColorStop(1, `${palette.tail} 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hx, hy, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `${palette.head} ${(0.9 * env).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 1.4 * k, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawDust = (dt: number, nowSec: number) => {
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i]!;
        p.life += dt;
        if (p.life >= p.ttl) {
          particles.splice(i, 1);
          continue;
        }
        const drag = Math.exp(-dt * 2.3);
        p.vx *= drag;
        p.vy = p.vy * drag - 5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        const progress = p.life / p.ttl;
        const fade = Math.sin(Math.PI * progress);
        const twinkle = 0.78 + 0.22 * Math.sin(p.tw + nowSec * p.twSpeed);
        const alpha = p.a * fade * twinkle;
        if (alpha <= 0.01) continue;
        const color = p.bright ? palette.dustA : palette.dustB;

        if (p.r > 1.05) {
          ctx.fillStyle = `${color} ${(alpha * 0.22).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `${color} ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cycle = -1;
      comets = [];
      ctx.clearRect(0, 0, width, height);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastPaint < FRAME_MS) return;
      const dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      lastPaint = now;

      const nowMs = Date.now();
      const index = Math.floor(nowMs / CYCLE_MS);
      const localMs = nowMs % CYCLE_MS;
      if (index !== cycle) {
        cycle = index;
        comets = buildCycle(index);
      }

      ctx.clearRect(0, 0, width, height);
      drawDust(dt, nowMs / 1000);
      for (const comet of comets) drawComet(comet, localMs);
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      lastPaint = -Infinity;
      lastTime = 0;
      frame = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    resize();
    startLoop();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopLoop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [tone, seed]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full",
        className,
      )}
    />
  );
}
