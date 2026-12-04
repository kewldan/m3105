"use client";

import {
  CheckCircle2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  Crown,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  Unlink,
  XCircle,
} from "lucide-react";
import { useEffect, useRef } from "react";
import {
  type CheckResult,
  type Frame,
  RULES,
  type RuleId,
  type Tree,
} from "@/lib/rbtree/tree";
import { Button, Kbd, Toggle } from "./ui";

function Card({
  title,
  right,
  children,
  className = "",
}: {
  title: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-zinc-800 bg-zinc-900/60 ${className}`}
    >
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <h2 className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
          {title}
        </h2>
        {right}
      </header>
      <div className="px-4 pb-4">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------

export function InvariantCard({
  result,
  stale,
  live,
  onLive,
  onCheck,
  onPick,
  onHover,
  hovered,
  flash,
}: {
  result: CheckResult | null;
  stale: boolean;
  live: boolean;
  onLive: (v: boolean) => void;
  onCheck: () => void;
  onPick: (index: number) => void;
  onHover: (index: number | null) => void;
  hovered: number | null;
  flash: number;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!flash || !btnRef.current) return;
    const el = btnRef.current;
    el.classList.remove("rb-success-glow");
    void el.offsetWidth;
    el.classList.add("rb-success-glow");
  }, [flash]);

  const status = (id: RuleId) => {
    if (!result || stale) return "unknown";
    if (result.empty && id !== "connected") return "ok";
    return result.byRule[id] ? "bad" : "ok";
  };

  return (
    <Card
      title="Инвариант"
      right={
        <Toggle
          checked={live}
          onChange={onLive}
          label="Живая"
          title="Проверять при каждом изменении"
        />
      }
    >
      <button
        ref={btnRef}
        type="button"
        onClick={onCheck}
        className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
          result && !stale
            ? result.ok
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/25"
              : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/25"
            : "bg-sky-500 text-white hover:bg-sky-400"
        }`}
      >
        {result && !stale ? (
          result.ok ? (
            <>
              <CheckCircle2 size={17} /> Это корректное КЧ-дерево
            </>
          ) : (
            <>
              <XCircle size={17} /> Нарушений: {result.violations.length}
            </>
          )
        ) : (
          <>
            <ShieldCheck size={17} /> Проверить инвариант
          </>
        )}
        <Kbd>V</Kbd>
      </button>
      {stale && (
        <p className="mt-2 text-xs text-amber-300/80">
          Дерево изменилось после проверки — проверьте снова
        </p>
      )}

      <ul className="mt-3 space-y-1">
        {RULES.map((r) => {
          const s = status(r.id);
          return (
            <li
              key={r.id}
              className="flex items-start gap-2 text-sm"
              title={r.hint}
            >
              <span className="mt-0.5">
                {s === "ok" && (
                  <CheckCircle2 size={15} className="text-emerald-400" />
                )}
                {s === "bad" && <XCircle size={15} className="text-rose-400" />}
                {s === "unknown" && (
                  <Circle size={15} className="text-zinc-600" />
                )}
              </span>
              <span
                className={
                  s === "bad"
                    ? "text-rose-200"
                    : s === "ok"
                      ? "text-zinc-300"
                      : "text-zinc-400"
                }
              >
                {r.title}
                {s === "bad" && result && (
                  <span className="ml-1.5 rounded bg-rose-500/20 px-1.5 text-xs text-rose-300">
                    {result.byRule[r.id]}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {result && !stale && result.violations.length > 0 && (
        <div className="mt-3 max-h-48 space-y-1 overflow-y-auto pr-1">
          {result.violations.map((v, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: список пересчитывается целиком
              key={i}
              type="button"
              onClick={() => onPick(i)}
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
              className={`block w-full rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                hovered === i
                  ? "border-rose-500/60 bg-rose-500/15 text-rose-100"
                  : "border-zinc-800 bg-zinc-950/50 text-zinc-300 hover:border-zinc-700"
              }`}
            >
              {v.message}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

export function InspectorCard({
  tree,
  selected,
  locked,
  result,
  actions,
}: {
  tree: Tree;
  selected: number | null;
  locked: boolean;
  result: CheckResult | null;
  actions: {
    color: () => void;
    rotate: (dir: "left" | "right") => void;
    detach: () => void;
    remove: () => void;
    makeRoot: () => void;
    edit: () => void;
    select: (id: number) => void;
  };
}) {
  const node = selected !== null ? tree.nodes[selected] : undefined;
  if (!node) {
    return (
      <Card title="Узел">
        <ul className="space-y-1.5 text-sm text-zinc-400">
          <li>
            <span className="text-zinc-200">Клик</span> — выбрать узел
          </li>
          <li>
            <span className="text-zinc-200">Перетащить</span> к пустому слоту —
            перепривязать поддерево
          </li>
          <li>
            <span className="text-zinc-200">Бросить</span> в пустоту или{" "}
            <span className="text-zinc-200">кликнуть ребро</span> — разорвать
            связь
          </li>
          <li>
            <span className="text-zinc-200">Двойной клик</span> по узлу —
            изменить ключ, по холсту — новый узел
          </li>
          <li>
            <span className="text-zinc-200">ПКМ</span> — меню действий
          </li>
        </ul>
      </Card>
    );
  }
  const k = (id: number | null) => (id === null ? "NIL" : tree.nodes[id].key);
  const bh = result?.blackHeight[node.id];
  const isTop = node.parent === null;
  const link = (id: number | null) =>
    id === null ? (
      <span className="text-zinc-600">NIL</span>
    ) : (
      <button
        type="button"
        onClick={() => actions.select(id)}
        className={`rounded px-1.5 font-mono hover:bg-zinc-800 ${
          tree.nodes[id].color === "red" ? "text-red-400" : "text-zinc-200"
        }`}
      >
        {k(id)}
      </button>
    );

  return (
    <Card
      title="Узел"
      right={
        <span className="text-xs text-zinc-500">
          {node.id === tree.root ? "корень" : isTop ? "фрагмент" : ""}
        </span>
      }
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={actions.color}
          disabled={locked}
          title="Перекрасить (C)"
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-mono text-lg font-bold text-white ring-2 transition-transform hover:scale-105 ${
            node.color === "red"
              ? "bg-gradient-to-br from-red-400 to-red-600 ring-red-300/50"
              : "bg-gradient-to-br from-zinc-600 to-zinc-900 ring-zinc-500"
          }`}
        >
          {node.key}
        </button>
        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          <dt className="text-zinc-500">Родитель</dt>
          <dd>{link(node.parent)}</dd>
          <dt className="text-zinc-500">Дети</dt>
          <dd className="flex gap-1">
            {link(node.left)}
            <span className="text-zinc-600">·</span>
            {link(node.right)}
          </dd>
          <dt className="text-zinc-500">Ч. высота</dt>
          <dd className="font-mono text-zinc-300">
            {bh ? (
              bh.left === bh.right ? (
                bh.left
              ) : (
                <span className="text-rose-300">
                  {bh.left} ≠ {bh.right}
                </span>
              )
            ) : (
              <span className="text-zinc-600">—</span>
            )}
          </dd>
        </dl>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <Button disabled={locked} onClick={actions.color} shortcut="C">
          <CircleDot size={14} />
          Цвет
        </Button>
        <Button disabled={locked} onClick={actions.edit} shortcut="↵">
          <Pencil size={14} />
          Ключ
        </Button>
        <Button
          disabled={locked || node.right === null}
          onClick={() => actions.rotate("left")}
          shortcut="Q"
          title="Левый поворот: правый ребёнок поднимается наверх"
        >
          <RotateCcw size={14} />
          Влево
        </Button>
        <Button
          disabled={locked || node.left === null}
          onClick={() => actions.rotate("right")}
          shortcut="E"
          title="Правый поворот: левый ребёнок поднимается наверх"
        >
          <RotateCw size={14} />
          Вправо
        </Button>
        {isTop ? (
          <Button
            disabled={locked || node.id === tree.root}
            onClick={actions.makeRoot}
            title="Сделать этот фрагмент основным деревом"
          >
            <Crown size={14} />В корень
          </Button>
        ) : (
          <Button disabled={locked} onClick={actions.detach} shortcut="X">
            <Unlink size={14} />
            Оторвать
          </Button>
        )}
        <Button
          variant="danger"
          disabled={locked}
          onClick={actions.remove}
          shortcut="Del"
        >
          <Trash2 size={14} />
          Удалить
        </Button>
      </div>
      <p className="mt-2.5 text-xs text-zinc-500">
        Навигация: <Kbd>↑</Kbd> родитель, <Kbd>←</Kbd> <Kbd>→</Kbd> дети
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------

export interface Playback {
  title: string;
  frames: Frame[];
  index: number;
  playing: boolean;
}

export function StepLogCard({
  play,
  speed,
  onSpeed,
  onJump,
  onToggle,
}: {
  play: Playback | null;
  speed: number;
  onSpeed: (v: number) => void;
  onJump: (index: number) => void;
  onToggle: () => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const index = play?.index ?? 0;
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-step="${index}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [index]);

  if (!play) {
    return (
      <Card title="Шаги алгоритма">
        <p className="text-sm text-zinc-500">
          Вставьте или удалите ключ — здесь появится пошаговый разбор
          балансировки: случаи, перекраски и повороты.
        </p>
      </Card>
    );
  }
  const last = play.frames.length - 1;
  return (
    <Card
      title={play.title}
      className="flex min-h-0 flex-1 flex-col"
      right={
        <select
          value={speed}
          onChange={(e) => onSpeed(Number(e.target.value))}
          className="rounded border border-zinc-700 bg-zinc-800 px-1 py-0.5 text-xs text-zinc-300"
          aria-label="Скорость анимации"
        >
          <option value={0.5}>×0.5</option>
          <option value={1}>×1</option>
          <option value={2}>×2</option>
          <option value={4}>×4</option>
        </select>
      }
    >
      <div className="mb-2 flex items-center gap-1">
        <StepBtn title="В начало (Home)" onClick={() => onJump(0)}>
          <ChevronFirst size={16} />
        </StepBtn>
        <StepBtn
          title="Шаг назад (←)"
          onClick={() => onJump(Math.max(0, index - 1))}
        >
          <ChevronLeft size={16} />
        </StepBtn>
        <button
          type="button"
          onClick={onToggle}
          title="Пуск / пауза (Пробел)"
          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-500/15 text-sm font-medium text-sky-300 hover:bg-sky-500/25"
        >
          {play.playing ? <Pause size={15} /> : <Play size={15} />}
          {play.playing ? "Пауза" : index >= last ? "Повторить" : "Играть"}
        </button>
        <StepBtn
          title="Шаг вперёд (→)"
          onClick={() => onJump(Math.min(last, index + 1))}
        >
          <ChevronRight size={16} />
        </StepBtn>
        <StepBtn title="К результату (Esc)" onClick={() => onJump(last)}>
          <ChevronLast size={16} />
        </StepBtn>
      </div>
      <div className="mb-2 h-1 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full bg-sky-400 transition-all duration-300"
          style={{ width: `${last ? (index / last) * 100 : 100}%` }}
        />
      </div>
      <ol
        ref={listRef}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1"
      >
        {play.frames.map((f, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: кадры не переупорядочиваются
          <li key={`${i}-${f.message}`} data-step={i}>
            <button
              type="button"
              onClick={() => onJump(i)}
              className={`flex w-full gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                i === index
                  ? "bg-zinc-800 text-zinc-100 ring-1 ring-sky-500/50"
                  : i < index
                    ? "text-zinc-400 hover:bg-zinc-800/60"
                    : "text-zinc-500 hover:bg-zinc-800/60"
              }`}
            >
              <span
                className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                  f.kind === "case"
                    ? "bg-amber-400"
                    : f.kind === "done"
                      ? "bg-emerald-400"
                      : f.kind === "warn"
                        ? "bg-rose-400"
                        : "bg-zinc-500"
                }`}
              />
              <span>{f.message}</span>
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StepBtn({
  children,
  title,
  onClick,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white"
    >
      {children}
    </button>
  );
}
