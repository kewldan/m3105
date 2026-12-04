"use client";

import { Maximize, Minus, Plus, Scissors } from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CheckResult,
  canAttach,
  layoutTree,
  type Pos,
  type Side,
  subtreeIds,
  type Tree,
} from "@/lib/rbtree/tree";
import { usePhysics } from "@/lib/rbtree/use-physics";

export type NodeMark = "error" | "focus" | "hot";

const SX = 54;
const SY = 78;
const R = 19;
const SLOT_DX = 21;
const SLOT_DY = 52;
const SNAP = 46;

interface Slot {
  parent: number;
  side: Side;
  x: number;
  y: number;
}

interface DragState {
  id: number;
  startX: number;
  startY: number;
  active: boolean;
  dx: number;
  dy: number;
  subtree: Set<number>;
  slots: Slot[];
  target: Slot | null;
  hadParent: boolean;
}

interface PanState {
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  moved: boolean;
}

interface View {
  x: number;
  y: number;
  k: number;
}

export interface TreeCanvasProps {
  tree: Tree;
  selected: number | null;
  locked: boolean;
  marks: Map<number, NodeMark>;
  errorEdges: Set<string>;
  showNil: boolean;
  blackHeight: CheckResult["blackHeight"] | null;
  editingId: number | null;
  fitSignal: number;
  floating: boolean;
  onSelect: (id: number | null) => void;
  onAttach: (id: number, parent: number, side: Side) => void;
  onDetach: (id: number) => void;
  onCut: (childId: number) => void;
  onContextMenu: (id: number, x: number, y: number) => void;
  onCreate: () => void;
  onEditStart: (id: number) => void;
  onEditDone: (id: number, value: string | null) => void;
}

export function TreeCanvas(props: TreeCanvasProps) {
  const {
    tree,
    selected,
    locked,
    marks,
    errorEdges,
    showNil,
    blackHeight,
    editingId,
    fitSignal,
    floating,
  } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [smooth, setSmooth] = useState(true);
  const [autoFit, setAutoFit] = useState(true);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverEdge, setHoverEdge] = useState<number | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);

  const layout = useMemo(() => layoutTree(tree), [tree]);
  const target = useMemo(() => {
    const out: Record<number, Pos> = {};
    for (const [id, p] of Object.entries(layout.pos)) {
      out[Number(id)] = { x: p.x * SX, y: p.y * SY };
    }
    return out;
  }, [layout]);
  const graph = useMemo(() => {
    const edges: [number, number][] = [];
    const parentOf: Record<number, number | null> = {};
    for (const n of Object.values(tree.nodes)) {
      parentOf[n.id] = n.parent;
      if (n.parent !== null) edges.push([n.parent, n.id]);
    }
    return { edges, parentOf };
  }, [tree]);
  const physicsDrag = useMemo(
    () =>
      drag?.active
        ? { root: drag.id, ids: drag.subtree, dx: drag.dx, dy: drag.dy }
        : null,
    [drag],
  );
  const sim = usePhysics({
    target,
    edges: graph.edges,
    parentOf: graph.parentOf,
    drag: physicsDrag,
    float: floating,
  });

  // Размер контейнера
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const pts = Object.values(target);
    if (!pts.length) {
      setView({ x: size.w / 2, y: size.h / 3, k: 1 });
      return;
    }
    const minX = Math.min(...pts.map((p) => p.x)) - R - 30;
    const maxX = Math.max(...pts.map((p) => p.x)) + R + 30;
    const minY = Math.min(...pts.map((p) => p.y)) - R - 34;
    const maxY = Math.max(...pts.map((p) => p.y)) + R + SLOT_DY + 10;
    const pad = 48;
    const k = Math.min(
      (size.w - pad * 2) / (maxX - minX),
      (size.h - pad * 2) / (maxY - minY),
      1.5,
    );
    setView({
      x: (size.w - (maxX - minX) * k) / 2 - minX * k,
      y: Math.max(pad, (size.h - (maxY - minY) * k) / 2.4) - minY * k,
      k,
    });
  }, [target, size]);

  useEffect(() => {
    if (autoFit && !dragRef.current) {
      setSmooth(true);
      fit();
    }
  }, [autoFit, fit]);

  useEffect(() => {
    if (fitSignal > 0) {
      setAutoFit(true);
      setSmooth(true);
    }
  }, [fitSignal]);

  // Колесо: прокрутка — панорама, Ctrl/⌘ или щипок — масштаб
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setAutoFit(false);
      setSmooth(false);
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      setView((v) => {
        if (e.ctrlKey || e.metaKey) {
          const k = Math.min(
            3,
            Math.max(0.2, v.k * Math.exp(-e.deltaY * 0.01)),
          );
          return {
            k,
            x: cx - ((cx - v.x) * k) / v.k,
            y: cy - ((cy - v.y) * k) / v.k,
          };
        }
        return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    setAutoFit(false);
    setSmooth(true);
    setView((v) => {
      const k = Math.min(3, Math.max(0.2, v.k * factor));
      const cx = size.w / 2;
      const cy = size.h / 2;
      return {
        k,
        x: cx - ((cx - v.x) * k) / v.k,
        y: cy - ((cy - v.y) * k) / v.k,
      };
    });
  };

  // Отображаемая позиция с учётом перетаскивания
  const posOf = (id: number): Pos => {
    return sim[id] ?? target[id] ?? { x: 0, y: 0 };
  };

  const startNodeDrag = (e: ReactPointerEvent, id: number) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    track();
    const subtree = new Set(subtreeIds(tree, id));
    const slots: Slot[] = [];
    for (const n of Object.values(tree.nodes)) {
      if (subtree.has(n.id)) continue;
      const p = target[n.id];
      if (!p) continue;
      for (const side of ["left", "right"] as const) {
        if (n[side] === null && canAttach(tree, id, n.id, side)) {
          slots.push({
            parent: n.id,
            side,
            x: p.x + (side === "left" ? -SLOT_DX : SLOT_DX),
            y: p.y + SLOT_DY,
          });
        }
      }
    }
    dragRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      dx: 0,
      dy: 0,
      subtree,
      slots,
      target: null,
      hadParent: tree.nodes[id].parent !== null,
    };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    track();
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      vx: view.x,
      vy: view.y,
      moved: false,
    };
  };

  const onPointerMove = (e: { clientX: number; clientY: number }) => {
    const d = dragRef.current;
    if (d) {
      const sx = e.clientX - d.startX;
      const sy = e.clientY - d.startY;
      if (!d.active && Math.hypot(sx, sy) < 5) return;
      const dx = sx / view.k;
      const dy = sy / view.k;
      const base = target[d.id];
      const rx = base.x + dx;
      const ry = base.y + dy;
      let best: Slot | null = null;
      let bestDist = SNAP;
      for (const s of d.slots) {
        const dist = Math.hypot(s.x - rx, s.y - ry);
        if (dist < bestDist) {
          bestDist = dist;
          best = s;
        }
      }
      const next = { ...d, active: true, dx, dy, target: best };
      dragRef.current = next;
      setDrag(next);
      return;
    }
    const p = panRef.current;
    if (p) {
      const dx = e.clientX - p.startX;
      const dy = e.clientY - p.startY;
      if (!p.moved && Math.hypot(dx, dy) < 4) return;
      p.moved = true;
      setAutoFit(false);
      setSmooth(false);
      setView((v) => ({ ...v, x: p.vx + dx, y: p.vy + dy }));
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d) {
      setDrag(null);
      if (!d.active) {
        props.onSelect(d.id);
        return;
      }
      if (d.target) props.onAttach(d.id, d.target.parent, d.target.side);
      else if (d.hadParent) props.onDetach(d.id);
      else {
        // Фрагмент просто отпустили — пусть плавно вернётся на место
        props.onSelect(d.id);
      }
      return;
    }
    const p = panRef.current;
    panRef.current = null;
    if (p && !p.moved) props.onSelect(null);
  };

  const handlers = useRef({ move: onPointerMove, up: onPointerUp });
  useEffect(() => {
    handlers.current = { move: onPointerMove, up: onPointerUp };
  });
  function track() {
    const move = (e: PointerEvent) => handlers.current.move(e);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      handlers.current.up();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  const nodes = Object.values(tree.nodes);
  const k = view.k;

  // Подсказка во время перетаскивания
  let hint: string | null = null;
  if (drag?.active) {
    const key = tree.nodes[drag.id]?.key;
    if (drag.target) {
      const pk = tree.nodes[drag.target.parent].key;
      hint = `Отпустите: ${key} станет ${drag.target.side === "left" ? "левым" : "правым"} ребёнком ${pk}`;
    } else if (drag.hadParent) {
      hint = `Отпустите в пустом месте — связь ${key} с родителем разорвётся`;
    } else {
      hint = "Поднесите к пустому слоту, чтобы прикрепить";
    }
  }

  const editing = editingId !== null ? tree.nodes[editingId] : null;
  const editPos = editingId !== null ? posOf(editingId) : null;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full touch-none select-none overflow-hidden ${
        drag?.active ? "cursor-grabbing" : "cursor-default"
      }`}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget || e.target instanceof SVGSVGElement) {
          if (!locked) props.onCreate();
        }
      }}
      role="application"
      aria-label="Холст дерева"
    >
      {/* Точечная сетка */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "radial-gradient(circle, #27272a 1px, transparent 1px)",
          backgroundSize: `${24 * k}px ${24 * k}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
      />

      <svg
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label="Красно-чёрное дерево"
      >
        <defs>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="g-red" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#f87171" />
            <stop offset="100%" stopColor="#dc2626" />
          </radialGradient>
          <radialGradient id="g-black" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#3f3f46" />
            <stop offset="100%" stopColor="#18181b" />
          </radialGradient>
        </defs>
        <g
          className={smooth && !drag ? "rb-view-smooth" : undefined}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${k})`,
          }}
        >
          {/* Метки корня и фрагментов */}
          {layout.tops.map((top) => {
            const p = posOf(top);
            const isRoot = top === tree.root;
            return (
              <text
                key={`lbl-${top}`}
                x={p.x}
                y={p.y - R - 12}
                textAnchor="middle"
                className={`pointer-events-none text-[10px] font-medium uppercase tracking-wider ${
                  isRoot ? "fill-zinc-500" : "fill-amber-400/80"
                }`}
              >
                {isRoot ? "корень" : "фрагмент"}
              </text>
            );
          })}

          {/* Рёбра */}
          {nodes.map((n) => {
            if (n.parent === null) return null;
            const isDragRoot = drag?.active && drag.id === n.id;
            const a = posOf(n.parent);
            const b = posOf(n.id);
            const bad = errorEdges.has(`${n.parent}-${n.id}`);
            const hovered = hoverEdge === n.id && !locked && !drag;
            if (isDragRoot) {
              return (
                <line
                  key={`e-${n.id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={
                    drag?.target ? "stroke-zinc-700" : "stroke-rose-500/70"
                  }
                  strokeWidth={2}
                  strokeDasharray="5 5"
                />
              );
            }
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            return (
              <g key={`e-${n.id}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={
                    hovered
                      ? "stroke-rose-400"
                      : bad
                        ? "stroke-rose-500"
                        : "stroke-zinc-600"
                  }
                  strokeWidth={bad || hovered ? 3 : 2}
                  strokeDasharray={hovered ? "6 4" : undefined}
                />
                {/* biome-ignore lint/a11y/noStaticElementInteractions: зона клика по ребру */}
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="transparent"
                  strokeWidth={14}
                  className={locked ? "" : "cursor-pointer"}
                  onPointerEnter={() => setHoverEdge(n.id)}
                  onPointerLeave={() =>
                    setHoverEdge((h) => (h === n.id ? null : h))
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (locked) return;
                    setHoverEdge(null);
                    props.onCut(n.id);
                  }}
                />
                {hovered && (
                  <g
                    transform={`translate(${mx} ${my})`}
                    className="pointer-events-none"
                  >
                    <circle r={11} className="fill-zinc-900 stroke-rose-400" />
                    <Scissors
                      x={-6}
                      y={-6}
                      width={12}
                      height={12}
                      className="text-rose-300"
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* Предпросмотр новой связи */}
          {drag?.active &&
            drag.target &&
            (() => {
              const a = posOf(drag.target.parent);
              const b = posOf(drag.id);
              return (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className="stroke-emerald-400"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
              );
            })()}

          {/* NIL-слоты */}
          {(showNil || drag?.active) &&
            nodes.map((n) =>
              (["left", "right"] as const).map((side) => {
                if (n[side] !== null) return null;
                if (drag?.active && drag.subtree.has(n.id) && !showNil) {
                  return null;
                }
                const p = posOf(n.id);
                const sx = p.x + (side === "left" ? -SLOT_DX : SLOT_DX);
                const sy = p.y + SLOT_DY;
                const isTarget =
                  drag?.target?.parent === n.id && drag.target.side === side;
                const isCandidate =
                  drag?.active &&
                  !drag.subtree.has(n.id) &&
                  drag.slots.some((s) => s.parent === n.id && s.side === side);
                return (
                  <g
                    key={`nil-${n.id}-${side}`}
                    className="pointer-events-none"
                  >
                    <line
                      x1={p.x + (side === "left" ? -R * 0.5 : R * 0.5)}
                      y1={p.y + R * 0.85}
                      x2={sx}
                      y2={sy - 6}
                      className={
                        isTarget ? "stroke-emerald-400" : "stroke-zinc-700"
                      }
                      strokeWidth={1}
                      strokeDasharray="2 3"
                    />
                    {isCandidate ? (
                      <circle
                        cx={sx}
                        cy={sy}
                        r={isTarget ? 13 : 9}
                        className={
                          isTarget
                            ? "fill-emerald-500/25 stroke-emerald-400"
                            : "fill-zinc-900 stroke-zinc-500"
                        }
                        strokeWidth={isTarget ? 2 : 1.2}
                        strokeDasharray={isTarget ? undefined : "3 2"}
                        style={{ transition: "r 120ms" }}
                      />
                    ) : (
                      <rect
                        x={sx - 9}
                        y={sy - 6}
                        width={18}
                        height={12}
                        rx={2}
                        className="fill-zinc-950 stroke-zinc-700"
                      />
                    )}
                    {!isCandidate && (
                      <text
                        x={sx}
                        y={sy + 2.5}
                        textAnchor="middle"
                        className="fill-zinc-500 font-mono text-[7px]"
                      >
                        NIL
                      </text>
                    )}
                  </g>
                );
              }),
            )}

          {/* Узлы: перетаскиваемые — последними, чтобы были сверху */}
          {[...nodes]
            .sort(
              (a, b) =>
                Number(drag?.subtree.has(a.id) ?? 0) -
                Number(drag?.subtree.has(b.id) ?? 0),
            )
            .map((n) => {
              const p = posOf(n.id);
              const mark = marks.get(n.id);
              const isSel = selected === n.id;
              const dragging = drag?.active && drag.subtree.has(n.id);
              const bh = blackHeight?.[n.id];
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: узел дерева перетаскивается мышью, клавиатура — через горячие клавиши
                <g
                  key={n.id}
                  transform={`translate(${p.x} ${p.y})`}
                  className={locked ? "cursor-default" : "cursor-grab"}
                  onPointerDown={(e) => startNodeDrag(e, n.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!locked) props.onEditStart(n.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!locked)
                      props.onContextMenu(n.id, e.clientX, e.clientY);
                  }}
                  opacity={dragging ? 0.92 : 1}
                >
                  <g className="rb-node-pop">
                    {mark && (
                      <circle
                        r={R + 7}
                        className={`${
                          mark === "focus"
                            ? "fill-amber-400/15 stroke-amber-400"
                            : mark === "hot"
                              ? "fill-rose-500/25 stroke-rose-400"
                              : "rb-ring-pulse fill-rose-500/10 stroke-rose-500"
                        }`}
                        strokeWidth={2}
                      />
                    )}
                    {isSel && (
                      <circle
                        r={R + 4}
                        className="fill-none stroke-sky-400"
                        strokeWidth={2.5}
                      />
                    )}
                    <circle
                      r={R}
                      fill={n.color === "red" ? "url(#g-red)" : "url(#g-black)"}
                      className={
                        n.color === "red"
                          ? "stroke-red-300/70"
                          : "stroke-zinc-500"
                      }
                      strokeWidth={1.5}
                      filter={dragging ? "url(#glow)" : undefined}
                    />
                    <text
                      y={4.5}
                      textAnchor="middle"
                      className={`pointer-events-none fill-white font-mono font-semibold ${
                        String(n.key).length > 3 ? "text-[10px]" : "text-[13px]"
                      }`}
                    >
                      {n.key}
                    </text>
                    {bh && (
                      <g className="pointer-events-none">
                        <rect
                          x={R - 4}
                          y={-R - 6}
                          width={bh.left === bh.right ? 16 : 28}
                          height={13}
                          rx={6.5}
                          className={
                            bh.left === bh.right
                              ? "fill-zinc-800 stroke-zinc-600"
                              : "fill-rose-950 stroke-rose-500"
                          }
                        />
                        <text
                          x={R - 4 + (bh.left === bh.right ? 8 : 14)}
                          y={-R + 3.5}
                          textAnchor="middle"
                          className={`font-mono text-[9px] ${
                            bh.left === bh.right
                              ? "fill-zinc-300"
                              : "fill-rose-200"
                          }`}
                        >
                          {bh.left === bh.right
                            ? bh.left
                            : `${bh.left}≠${bh.right}`}
                        </text>
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
        </g>
      </svg>

      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-center text-zinc-500">
            <div className="text-lg font-medium text-zinc-300">
              Дерево пустое
            </div>
            <div className="mt-1 text-sm">
              Вставьте ключ сверху или дважды кликните по холсту
            </div>
          </div>
        </div>
      )}

      {editing && editPos && (
        <KeyEditor
          key={editing.id}
          initial={editing.key}
          left={editPos.x * k + view.x}
          top={editPos.y * k + view.y}
          onDone={(v) => props.onEditDone(editing.id, v)}
        />
      )}

      {hint && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-zinc-700 bg-zinc-900/90 px-4 py-1.5 text-sm text-zinc-200 shadow-lg backdrop-blur">
          {hint}
        </div>
      )}

      {/* Масштаб */}
      <div
        className="absolute bottom-3 left-3 flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900/90 p-1 shadow-lg backdrop-blur"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <IconBtn
          title="Отдалить (Ctrl + колесо)"
          onClick={() => zoomBy(1 / 1.2)}
        >
          <Minus size={15} />
        </IconBtn>
        <button
          type="button"
          className="w-12 rounded px-1 py-1 text-center font-mono text-xs text-zinc-400 hover:bg-zinc-800"
          title="Сбросить масштаб"
          onClick={() => zoomBy(1 / view.k)}
        >
          {Math.round(view.k * 100)}%
        </button>
        <IconBtn title="Приблизить (Ctrl + колесо)" onClick={() => zoomBy(1.2)}>
          <Plus size={15} />
        </IconBtn>
        <div className="mx-0.5 h-4 w-px bg-zinc-800" />
        <IconBtn
          title="Вписать в экран (F)"
          active={autoFit}
          onClick={() => {
            setAutoFit(true);
            setSmooth(true);
            fit();
          }}
        >
          <Maximize size={14} />
        </IconBtn>
      </div>
    </div>
  );
}

function IconBtn({
  children,
  title,
  onClick,
  active,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-zinc-800 hover:text-zinc-100 ${
        active ? "text-sky-400" : "text-zinc-400"
      }`}
    >
      {children}
    </button>
  );
}

function KeyEditor({
  initial,
  left,
  top,
  onDone,
}: {
  initial: number;
  left: number;
  top: number;
  onDone: (v: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      defaultValue={initial}
      inputMode="numeric"
      aria-label="Ключ узла"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="absolute z-10 h-9 w-16 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-sky-400 bg-zinc-900 text-center font-mono text-sm text-white shadow-xl outline-none"
      style={{ left, top }}
    />
  );
}
