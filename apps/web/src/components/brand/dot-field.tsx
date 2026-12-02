"use client";

import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BREATHE_DOTS = 150;
const BRIGHT_DOTS = 25;
const ORB_SIZE = 220;
const MOTES = 42;
const FRAME_MS = 33;
/* La boule n'apparaît qu'après 2,5 s, en fondu progressif — le halo de
   points (canvas) suit exactement la même courbe pour rester cohérent. */
const ORB_APPEAR_MS = 2500;
const ORB_FADE_MS = 2400;
const ORB_OPACITY = 0.62;
const TRAIL_MS = 1100;
const TRAIL_MIN_DIST = 2.2;
const TRAIL_MAX = 160;
const STRANDS = 5;

type DotFieldProps = {
  className?: string;
  /**
   * Boule de verre : elle déforme la grille de points, suit le curseur
   * avec une latence douce et traîne des points lumineux en fondu.
   */
  orb?: boolean;
};

export function DotField({ className, orb = false }: DotFieldProps) {
  const dots = useMemo(() => {
    const rnd = seeded(17);
    return Array.from({ length: BREATHE_DOTS }, () => ({
      left: 4 + rnd() * 92,
      top: 4 + rnd() * 92,
      size: 0.9 + rnd() * 1.2,
      delay: rnd() * 9,
      duration: 5 + rnd() * 6,
    }));
  }, []);

  const brightDots = useMemo(() => {
    const rnd = seeded(41);
    return Array.from({ length: BRIGHT_DOTS }, () => ({
      left: 6 + rnd() * 88,
      top: 6 + rnd() * 88,
      size: 1.3 + rnd() * 1.2,
      delay: rnd() * 9,
      duration: 4.5 + rnd() * 5,
    }));
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!orb) return;
    const canvas = canvasRef.current;
    const orbEl = orbRef.current;
    if (!canvas || !orbEl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let startedAt = 0;
    let lastPaint = -Infinity;
    let initialized = false;
    let cx = 0;
    let cy = 0;
    let subtle: [number, number, number] = [116, 132, 126];
    let accent: [number, number, number] = [78, 216, 195];
    let points: { x: number; y: number; phase: number }[] = [];
    const pointer = { x: 0, y: 0, at: -Infinity };
    const velocity = { x: 0, y: 0 };
    const deform = {
      energy: 0,
      angle: 0,
      rot: 0,
      sx: 1,
      sy: 1,
      phase: Math.random() * Math.PI * 2,
    };
    let anchored = false;
    let anchorX = 0;
    let anchorY = 0;
    let visibleMs = 0;
    let reveal = 0;
    const trail: { x: number; y: number; t: number }[] = [];

    const parseRgb = (name: string, fallback: [number, number, number]) => {
      const raw = getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim()
        .replace("#", "");
      if (/^[0-9a-f]{6}$/i.test(raw)) {
        return [
          parseInt(raw.slice(0, 2), 16),
          parseInt(raw.slice(2, 4), 16),
          parseInt(raw.slice(4, 6), 16),
        ] as [number, number, number];
      }
      return fallback;
    };

    const readColors = () => {
      subtle = parseRgb("--a-fg-subtle", subtle);
      accent = parseRgb("--a-accent", accent);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      readColors();
      const gap = width < 640 ? 15 : 12;
      points = [];
      trail.length = 0;
      for (let y = gap * 0.5; y < height; y += gap) {
        for (let x = gap * 0.5; x < width; x += gap) {
          points.push({ x, y, phase: (x * 0.011 + y * 0.017) % (Math.PI * 2) });
        }
      }
      if (!anchored) {
        anchored = true;
        anchorX = width * (0.2 + Math.random() * 0.6);
        anchorY = height * (0.22 + Math.random() * 0.56);
        cx = anchorX;
        cy = anchorY;
      }
    };

    const applyOrb = (opacity: number) => {
      orbEl.style.transform =
        `translate3d(${cx - ORB_SIZE / 2}px, ${cy - ORB_SIZE / 2}px, 0) ` +
        `rotate(${deform.rot.toFixed(4)}rad) scale(${deform.sx.toFixed(4)}, ${deform.sy.toFixed(4)})`;
      orbEl.style.opacity = Math.max(0, Math.min(1, opacity)).toFixed(3);
    };

    const motes = Array.from({ length: MOTES }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: ORB_SIZE * (0.36 + Math.random() * 0.34),
      drift: 5 + Math.random() * 14,
      spin: (Math.random() - 0.5) * 0.5,
      ttl: 1.8 + Math.random() * 2.2,
      life: Math.random() * 2,
      size: 1 + Math.random() * 1.1,
    }));

    const stepMotes = (dt: number) => {
      const surge = 1 + deform.energy * 1.8;
      for (const m of motes) {
        m.life += dt;
        m.angle += m.spin * dt * (1 + deform.energy * 1.5);
        m.radius += m.drift * dt * surge;
        if (m.life > m.ttl) {
          m.life = 0;
          m.angle = Math.random() * Math.PI * 2;
          m.radius = ORB_SIZE * (0.34 + Math.random() * 0.2);
          m.ttl = 1.8 + Math.random() * 2.2;
          m.drift = 5 + Math.random() * 14;
          m.spin = (Math.random() - 0.5) * 0.5;
          m.size = 1 + Math.random() * 1.1;
        }
      }
    };

    const drawTrail = () => {
      if (reduced || reveal <= 0.02 || trail.length < 3) return;
      const newest = trail[trail.length - 1];
      const energy = deform.energy;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let s = 0; s < STRANDS; s += 1) {
        const spread = (s - (STRANDS - 1) / 2) * (5 + energy * 10);
        const sway = 4 + energy * 18 + s * 1.6;
        const phase = newest.t * 0.0011 + s * 0.9;
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < trail.length; i += 1) {
          const sample = trail[i];
          const age = Math.min(1, (newest.t - sample.t) / TRAIL_MS);
          const prev = i > 0 ? trail[i - 1] : sample;
          const dx = sample.x - prev.x;
          const dy = sample.y - prev.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const drift = age ** 0.7;
          const wave =
            (Math.sin(age * 11 + phase) * 0.72 +
              Math.sin(age * 23 + phase * 1.7) * 0.28) *
            sway *
            age;
          pts.push({
            x: sample.x + nx * (spread * drift + wave),
            y: sample.y + ny * (spread * drift - wave),
          });
        }
        if (pts.length < 2) continue;
        const head = pts[0];
        const tail = pts[pts.length - 1];
        const base = (0.16 + 0.08 * energy) * reveal;
        const grad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
        grad.addColorStop(0, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${base.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${(base * 0.4).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, 0)`);
        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const mx = (pts[i].x + pts[i + 1].x) / 2;
          const my = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        ctx.lineTo(tail.x, tail.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.9 + energy * 1.1 + (s === 2 ? 0.5 : 0);
        ctx.stroke();
      }
    };

    const drawScene = (t: number, withMotes: boolean) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      drawTrail();

      const radius = ORB_SIZE / 2;
      const reach = radius * 1.8;
      const step = 0.055;
      const paths: (Path2D | undefined)[] = new Array(10);
      for (const p of points) {
        let x = p.x;
        let y = p.y;
        let alpha = 0.16 + 0.03 * Math.sin(t * 0.0009 + p.phase);
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < reach && reveal > 0) {
          const k = (1 - dist / reach) * reveal;
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          const push = k * k * radius * 0.5;
          const swirl = k * k * 22 * (1 + deform.energy * 1.3);
          x += nx * push - ny * swirl;
          y += ny * push + nx * swirl;
          if (deform.energy > 0.02) {
            const turb =
              Math.sin(p.x * 0.031 + t * 0.006) *
              Math.cos(p.y * 0.027 - t * 0.005);
            x += -ny * turb * k * deform.energy * 9;
            y += nx * turb * k * deform.energy * 9;
          }
          alpha += k * 0.3;
        }
        const bucket = Math.min(9, Math.floor(alpha / step));
        const path = (paths[bucket] ??= new Path2D());
        path.rect(x, y, 1.5, 1.5);
      }
      for (let i = 0; i < 10; i += 1) {
        const path = paths[i];
        if (!path) continue;
        const alpha = Math.min(0.55, (i + 0.5) * step);
        ctx.fillStyle = `rgba(${subtle[0]}, ${subtle[1]}, ${subtle[2]}, ${alpha.toFixed(3)})`;
        ctx.fill(path);
      }

      if (!withMotes) return;
      for (const m of motes) {
        const progress = m.life / m.ttl;
        const alpha = Math.sin(Math.PI * progress) ** 1.3 * 0.9 * reveal;
        if (alpha <= 0.01) continue;
        const mx = cx + Math.cos(m.angle) * m.radius;
        const my = cy + Math.sin(m.angle) * m.radius;
        ctx.beginPath();
        ctx.fillStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${(alpha * 0.16).toFixed(3)})`;
        ctx.arc(mx, my, m.size * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${alpha.toFixed(3)})`;
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const paint = (now: number) => {
      if (now - lastPaint < FRAME_MS) return;
      const dt = lastPaint === -Infinity ? 0.016 : Math.min(0.1, (now - lastPaint) / 1000);
      lastPaint = now;
      if (!startedAt) startedAt = now;
      const t = now - startedAt + 1400;

      visibleMs += dt * 1000;
      const revealRaw = Math.min(
        1,
        Math.max(0, (visibleMs - ORB_APPEAR_MS) / ORB_FADE_MS),
      );
      reveal = revealRaw * revealRaw * (3 - 2 * revealRaw);

      const driftX =
        anchorX +
        width * (0.035 * Math.sin(t * 0.00016) + 0.014 * Math.sin(t * 0.00053));
      const driftY =
        anchorY +
        height * (0.028 * Math.cos(t * 0.00013) + 0.011 * Math.cos(t * 0.00047));
      const follow = now - pointer.at < 2600 && reveal > 0.05;
      const targetX = follow ? pointer.x : driftX;
      const targetY = follow ? pointer.y : driftY;
      const tau = follow ? 0.26 : 1.1;

      if (!initialized) {
        cx = targetX;
        cy = targetY;
        initialized = true;
      } else {
        const ease = 1 - Math.exp(-dt / tau);
        cx += (targetX - cx) * ease;
        cy += (targetY - cy) * ease;
      }

      const lastTrail = trail[trail.length - 1];
      if (
        !lastTrail ||
        Math.hypot(cx - lastTrail.x, cy - lastTrail.y) > TRAIL_MIN_DIST
      ) {
        trail.push({ x: cx, y: cy, t: now });
        if (trail.length > TRAIL_MAX) trail.shift();
      }
      while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();

      deform.energy *= Math.exp(-dt / 0.62);
      const energy = deform.energy;
      deform.phase += dt * (1.6 + 7 * energy);
      const wob =
        Math.sin(deform.phase) * 0.6 + Math.sin(deform.phase * 1.73 + 1.3) * 0.4;
      const damp = 1 - Math.exp(-dt / 0.14);
      deform.sx += (1 + energy * (0.26 + 0.07 * wob) - deform.sx) * damp;
      deform.sy += (1 - energy * (0.19 + 0.05 * wob) - deform.sy) * damp;
      const rotDelta = Math.atan2(
        Math.sin(deform.angle - deform.rot),
        Math.cos(deform.angle - deform.rot),
      );
      deform.rot += rotDelta * damp * 0.9;

      applyOrb(ORB_OPACITY * reveal);
      stepMotes(dt);
      drawScene(t, true);
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      paint(now);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      startedAt = 0;
      lastPaint = -Infinity;
      frame = requestAnimationFrame(draw);
    };

    const onPointerMove = (event: PointerEvent) => {
      const now = performance.now();
      const prevX = pointer.x;
      const prevY = pointer.y;
      const prevAt = pointer.at;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.at = now;
      if (prevAt === -Infinity || reveal <= 0) return;

      const gap = Math.max(16, now - prevAt);
      const vx = ((event.clientX - prevX) / gap) * 1000;
      const vy = ((event.clientY - prevY) / gap) * 1000;
      velocity.x += (vx - velocity.x) * 0.35;
      velocity.y += (vy - velocity.y) * 0.35;
      const speed = Math.hypot(velocity.x, velocity.y);
      const energy = Math.min(1, speed / 900);
      if (energy > deform.energy) deform.energy = energy;
      if (speed > 50) deform.angle = Math.atan2(velocity.y, velocity.x);
    };

    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(frame);
      else start();
    };

    resize();
    if (reduced) {
      initialized = true;
      reveal = 1;
      cx = anchorX;
      cy = anchorY;
      applyOrb(0.5);
      drawScene(0, false);
    } else {
      start();
    }
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [orb]);

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden",
        className,
      )}
    >
      {orb ? null : <div className="a-dot-grid absolute inset-0" />}
      {dots.map((dot, index) => (
        <span
          key={index}
          className="a-dot-shimmer"
          style={{
            left: `${dot.left}%`,
            top: `${dot.top}%`,
            width: dot.size,
            height: dot.size,
            animationDelay: `${dot.delay}s`,
            animationDuration: `${dot.duration}s`,
          }}
        />
      ))}
      {brightDots.map((dot, index) => (
        <span
          key={`b${index}`}
          className="a-dot-shimmer a-dot-shimmer--bright"
          style={{
            left: `${dot.left}%`,
            top: `${dot.top}%`,
            width: dot.size,
            height: dot.size,
            animationDelay: `${dot.delay}s`,
            animationDuration: `${dot.duration}s`,
          }}
        />
      ))}
      {orb ? (
        <canvas
          ref={canvasRef}
          className="a-orb-canvas absolute inset-0 h-full w-full"
        />
      ) : null}
      <div className="a-grid-vignette absolute inset-0" />
      {orb ? <div ref={orbRef} className="a-orb" /> : null}
    </div>
  );
}
