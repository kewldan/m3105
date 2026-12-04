"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Pos } from "./tree";

export interface PhysicsDrag {
  /** Корень перетаскиваемого поддерева — жёстко следует за курсором. */
  root: number;
  /** Узлы поддерева — тянутся следом на пружинах. */
  ids: Set<number>;
  dx: number;
  dy: number;
}

export interface PhysicsInput {
  target: Record<number, Pos>;
  /** Рёбра родитель → ребёнок. */
  edges: [number, number][];
  parentOf: Record<number, number | null>;
  drag: PhysicsDrag | null;
  float: boolean;
}

// Пружина к месту в раскладке: слегка недодемпфирована, чтобы узлы
// «доплывали» с небольшим покачиванием.
const K_ANCHOR = 90;
const K_ANCHOR_DRAGGED = 38;
const K_EDGE = 55;
const K_REPEL = 2600;
const REPEL_DIST = 46;
const DAMPING = 11;
const MAX_STRETCH = 32;
const FLOAT_AMP = 3.2;
const SLEEP_EPS = 0.02;

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  phase2: number;
  freq: number;
}

/**
 * Пружинная физика узлов в духе графа Obsidian: каждый узел привязан
 * пружиной к своему месту в раскладке, рёбра — тоже пружины, соседние узлы
 * отталкиваются, а сами места медленно «дышат».
 */
export function usePhysics(input: PhysicsInput): Record<number, Pos> {
  const inputRef = useRef(input);
  useLayoutEffect(() => {
    inputRef.current = input;
  });
  const bodies = useRef(new Map<number, Body>());
  const [positions, setPositions] = useState<Record<number, Pos>>(
    () => input.target,
  );

  // Пробуждаем симуляцию при любом изменении входа
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    wake.current();
  });

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let raf = 0;
    let running = false;
    let last = performance.now();

    const step = (dt: number, time: number) => {
      const { target, edges, parentOf, drag, float } = inputRef.current;
      const map = bodies.current;
      const floatOn = float && !reduced;

      for (const id of map.keys()) if (!target[id]) map.delete(id);
      for (const [key, t] of Object.entries(target)) {
        const id = Number(key);
        if (map.has(id)) continue;
        const parent = parentOf[id];
        const from = parent != null ? map.get(parent) : undefined;
        map.set(id, {
          x: from ? from.x : t.x,
          y: from ? from.y : t.y,
          vx: 0,
          vy: 0,
          phase: Math.random() * Math.PI * 2,
          phase2: Math.random() * Math.PI * 2,
          freq: 0.45 + Math.random() * 0.35,
        });
      }

      const fx = new Map<number, number>();
      const fy = new Map<number, number>();
      const add = (id: number, x: number, y: number) => {
        fx.set(id, (fx.get(id) ?? 0) + x);
        fy.set(id, (fy.get(id) ?? 0) + y);
      };

      // Якорные пружины
      for (const [id, b] of map) {
        const t = target[id];
        const inDrag = drag?.ids.has(id) ?? false;
        let ax = t.x + (inDrag && drag ? drag.dx : 0);
        let ay = t.y + (inDrag && drag ? drag.dy : 0);
        if (floatOn && !inDrag) {
          ax += Math.sin(time * b.freq + b.phase) * FLOAT_AMP;
          ay += Math.cos(time * b.freq * 0.8 + b.phase2) * FLOAT_AMP;
        }
        const k = inDrag ? K_ANCHOR_DRAGGED : K_ANCHOR;
        add(id, (ax - b.x) * k, (ay - b.y) * k);
      }

      // Рёбра-пружины: длина покоя — как в раскладке
      for (const [p, c] of edges) {
        const bp = map.get(p);
        const bc = map.get(c);
        const tp = target[p];
        const tc = target[c];
        if (!bp || !bc || !tp || !tc) continue;
        const rest = Math.hypot(tc.x - tp.x, tc.y - tp.y);
        const dx = bc.x - bp.x;
        const dy = bc.y - bp.y;
        const len = Math.hypot(dx, dy) || 1;
        const stretch = Math.max(
          -MAX_STRETCH,
          Math.min(MAX_STRETCH, len - rest),
        );
        const f = K_EDGE * stretch;
        const ux = dx / len;
        const uy = dy / len;
        add(p, ux * f, uy * f);
        add(c, -ux * f, -uy * f);
      }

      // Мягкое отталкивание близких узлов
      const list = [...map.entries()];
      for (let i = 0; i < list.length; i++) {
        const [ia, a] = list[i];
        for (let j = i + 1; j < list.length; j++) {
          const [ib, b] = list[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          if (Math.abs(dx) > REPEL_DIST || Math.abs(dy) > REPEL_DIST) continue;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d >= REPEL_DIST) continue;
          const f = (K_REPEL * (REPEL_DIST - d)) / REPEL_DIST;
          add(ia, (-dx / d) * f, (-dy / d) * f);
          add(ib, (dx / d) * f, (dy / d) * f);
        }
      }

      // Интегрирование
      const damp = Math.exp(-DAMPING * dt);
      let energy = 0;
      for (const [id, b] of map) {
        if (drag && id === drag.root) {
          const t = target[id];
          b.x = t.x + drag.dx;
          b.y = t.y + drag.dy;
          b.vx = 0;
          b.vy = 0;
          continue;
        }
        b.vx = (b.vx + (fx.get(id) ?? 0) * dt) * damp;
        b.vy = (b.vy + (fy.get(id) ?? 0) * dt) * damp;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const t = target[id];
        energy += Math.abs(b.vx) + Math.abs(b.vy);
        energy +=
          Math.abs(b.x - t.x) > 0.3 || Math.abs(b.y - t.y) > 0.3 ? 1 : 0;
      }
      return energy;
    };

    const tick = (now: number) => {
      const frameDt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sub = 3;
      let energy = 0;
      for (let i = 0; i < sub; i++) {
        energy = step(frameDt / sub, now / 1000);
      }
      const out: Record<number, Pos> = {};
      for (const [id, b] of bodies.current) out[id] = { x: b.x, y: b.y };
      setPositions(out);
      const { float, drag } = inputRef.current;
      // Без плавания симуляция засыпает, когда всё успокоилось
      if ((float && !reduced) || drag || energy > SLEEP_EPS) {
        raf = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    wake.current = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    wake.current();
    return () => {
      cancelAnimationFrame(raf);
      running = false;
      wake.current = () => {};
    };
  }, []);

  return positions;
}
