"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { useSnow } from "@/components/site/new-year/use-snow";
import { isFestivePath } from "@/lib/new-year/festive-path";

type Flake = {
  x: number;
  y: number;
  r: number;
  /** Пикселей в секунду. */
  speed: number;
  sway: number;
  phase: number;
};

/** Одна снежинка на столько квадратных пикселей экрана, но не больше MAX. */
const AREA = 16_000;
const MAX = 90;

function flake(w: number, h: number): Flake {
  const r = 1 + Math.random() * 2.2;
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    r,
    // Крупные ближе, поэтому падают быстрее.
    speed: 14 + r * 12,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
  };
}

function SnowCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    // Сам холст прячет motion-reduce: сервер настройки системы не знает.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(MAX, Math.round((w * h) / AREA));
      // На телефоне высота меняется при прокрутке: лишь добираем или убираем.
      flakes = flakes.slice(0, n);
      while (flakes.length < n) flakes.push(flake(w, h));
    };

    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.classList.contains("dark");
      // На светлом фоне белого снега не видно — он голубой.
      ctx.fillStyle = dark ? "rgba(255,255,255,0.6)" : "rgba(96,150,205,0.5)";
      for (const f of flakes) {
        f.y += f.speed * dt;
        if (f.y - f.r > h) {
          f.y = -f.r;
          f.x = Math.random() * w;
        }
        const x = f.x + Math.sin(t / 1600 + f.phase) * f.sway;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    raf = requestAnimationFrame((t) => {
      last = t;
      frame(t);
    });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-snow
      className="pointer-events-none fixed inset-0 z-30 size-full motion-reduce:hidden print:hidden"
    />
  );
}

/** Снегопад поверх страницы; в фоновой вкладке браузер сам его останавливает. */
export function Snow() {
  const [on] = useSnow();
  const festive = isFestivePath(usePathname());
  return on && festive ? <SnowCanvas /> : null;
}
