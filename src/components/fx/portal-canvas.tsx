"use client";

import { useEffect, useRef } from "react";

type Point = { x: number; y: number; z: number };
type Spore = { angle: number; radius: number; speed: number; depth: number; size: number; hue: number };

const MAJOR = 30; // segmentos del anillo grande
const MINOR = 14; // segmentos del tubo

/**
 * Figura de alambre que gira y partículas alrededor. Se dibuja en un canvas 2D
 * con proyección propia: no carga ninguna librería. Se detiene cuando no se ve.
 */
export function PortalCanvas({ intensity = 1 }: { intensity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let time = 0;
    let visible = true;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let spores: Spore[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * ratio));
      canvas.height = Math.max(1, Math.floor(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.round(Math.min(90, Math.max(34, (width * height) / 22000)));
      spores = Array.from({ length: count }, () => ({
        angle: Math.random() * Math.PI * 2,
        radius: 0.2 + Math.random() * 1.5,
        speed: 0.0006 + Math.random() * 0.0022,
        depth: Math.random(),
        size: 0.4 + Math.random() * 1.5,
        hue: Math.random() < 0.35 ? 88 : Math.random() < 0.6 ? 46 : 196,
      }));
    };

    const paint = () => {
      time += 0.0035;
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      const cx = width / 2 + pointer.x * 26;
      const cy = height / 2 + pointer.y * 18;
      const base = Math.min(width, height);
      const major = base * 0.3;
      const minor = base * 0.085;
      const focal = base * 1.5;
      const ax = -0.62 + pointer.y * 0.34 + Math.sin(time * 0.7) * 0.05;
      const ay = time * 0.55 + pointer.x * 0.4;

      const project = ({ x, y, z }: Point) => {
        const y1 = y * Math.cos(ax) - z * Math.sin(ax);
        const z1 = y * Math.sin(ax) + z * Math.cos(ax);
        const x2 = x * Math.cos(ay) + z1 * Math.sin(ay);
        const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
        const scale = focal / (focal + z2);
        return { x: cx + x2 * scale, y: cy + y1 * scale, scale };
      };
      const torus = (u: number, v: number) =>
        project({
          x: (major + minor * Math.cos(v)) * Math.cos(u),
          y: (major + minor * Math.cos(v)) * Math.sin(u),
          z: minor * Math.sin(v),
        });
      const path = (points: { x: number; y: number }[]) => {
        ctx.beginPath();
        points.forEach((p, index) => (index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      };
      const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => (i / count) * Math.PI * 2);

      for (let i = 0; i < MAJOR; i++) {
        const u = (i / MAJOR) * Math.PI * 2;
        const depth = 0.5 + 0.5 * Math.sin(u + time * 2);
        ctx.strokeStyle = `rgba(${Math.round(143 + depth * 112)}, ${Math.round(227 - depth * 105)}, 255, ${(0.05 + depth * 0.1) * intensity})`;
        ctx.lineWidth = 0.6;
        path(steps(MINOR).map((v) => torus(u, v)));
      }

      for (let j = 0; j <= MINOR; j++) {
        const v = (j / MINOR) * Math.PI * 2;
        const rim = Math.abs(Math.sin(v));
        ctx.strokeStyle =
          j % 2 === 0
            ? `rgba(143, 227, 255, ${(0.06 + rim * 0.34) * intensity})`
            : `rgba(255, 122, 217, ${(0.05 + rim * 0.26) * intensity})`;
        ctx.lineWidth = 0.7 + rim * 0.9;
        path(steps(MAJOR).map((u) => torus(u, v)));
      }

      // Hexágono y triángulo del centro: una tuerca vista de frente.
      const polygon = (sides: number, radius: number, spin: number) =>
        steps(sides).map((a) => project({ x: Math.cos(a + spin) * radius, y: Math.sin(a + spin) * radius, z: 0 }));
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.5 * intensity})`;
      ctx.lineWidth = 1;
      path(polygon(6, major * 0.42, time * 0.6));
      ctx.strokeStyle = `rgba(154, 161, 242, ${0.65 * intensity})`;
      ctx.lineWidth = 1.1;
      path(polygon(3, major * 0.2, -time * 0.9));

      for (const spore of spores) {
        spore.angle += 0.0016 + spore.speed;
        spore.radius += spore.speed * 0.5;
        if (spore.radius > 2.1) {
          spore.radius = 0.16;
          spore.angle = Math.random() * Math.PI * 2;
        }
        const reach = spore.radius * major * 1.35;
        const p = project({
          x: Math.cos(spore.angle) * reach,
          y: Math.sin(spore.angle) * reach * 0.72,
          z: Math.sin(spore.angle * 2 + time) * base * 0.12 * spore.depth,
        });
        const flicker = 0.45 + Math.sin(time * 9 + spore.angle * 7) * 0.55;
        const alpha = Math.max(0, (0.1 + spore.depth * 0.5) * flicker * intensity);
        ctx.beginPath();
        ctx.arc(p.x, p.y, spore.size * p.scale, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${spore.hue}, 90%, ${62 + spore.depth * 18}%, ${alpha})`;
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
    };

    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!still && visible && frame === 0) frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.tx = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      pointer.ty = ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    };
    const onResize = () => {
      resize();
      if (still) paint();
    };
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });

    resize();
    paint();
    watcher.observe(canvas);
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      stop();
      watcher.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [intensity]);

  return <canvas ref={ref} className="fx-portal" aria-hidden="true" />;
}
