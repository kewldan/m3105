"use client";

import {
  ArrowDownToLine,
  ChevronDown,
  CircleDot,
  Crown,
  Dices,
  Keyboard,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  Unlink,
  X,
} from "lucide-react";
import "./rbtree.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  attach,
  type CheckResult,
  checkTree,
  cloneTree,
  createNode,
  deleteNode,
  deserialize,
  detach,
  EXAMPLE_KEYS,
  type Frame,
  findKey,
  fromKeys,
  insert,
  keysOf,
  makeRoot,
  PRESETS,
  type Preset,
  randomKeys,
  rotate,
  type Side,
  serialize,
  type Tree,
  treeHeight,
} from "@/lib/rbtree/tree";
import {
  InspectorCard,
  InvariantCard,
  type Playback,
  StepLogCard,
} from "./sidebar";
import { type NodeMark, TreeCanvas } from "./tree-canvas";
import {
  Button,
  ContextMenu,
  Dialog,
  Kbd,
  type MenuItem,
  type ToastItem,
  type ToastKind,
  Toasts,
  Toggle,
} from "./ui";

interface History {
  past: Tree[];
  present: Tree;
  future: Tree[];
}

const STORAGE_KEY = "rb-sandbox:v1";
const SETTINGS_KEY = "rb-sandbox:settings:v1";

function parseKeys(s: string): number[] {
  return s
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && Math.abs(n) < 1e6);
}

export function Sandbox() {
  const [hist, setHist] = useState<History>(() => ({
    past: [],
    present: fromKeys(EXAMPLE_KEYS),
    future: [],
  }));
  const tree = hist.present;
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [balance, setBalance] = useState(true);
  const [animate, setAnimate] = useState(true);
  const [showNil, setShowNil] = useState(false);
  const [showBh, setShowBh] = useState(false);
  const [floating, setFloating] = useState(true);
  const [live, setLive] = useState(false);
  const [check, setCheck] = useState<{
    tree: Tree;
    result: CheckResult;
  } | null>(null);
  const [hoverViolation, setHoverViolation] = useState<number | null>(null);
  const [play, setPlay] = useState<Playback | null>(null);
  const [speed, setSpeed] = useState(1);
  const [challenge, setChallenge] = useState<Preset | null>(null);
  const [solved, setSolved] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(
    null,
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [fitSignal, setFitSignal] = useState(0);
  const [keyInput, setKeyInput] = useState("");
  const [searchPath, setSearchPath] = useState<number[] | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [okFlash, setOkFlash] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastId = useRef(0);

  const toast = useCallback((kind: ToastKind, text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  // ---------------------------------------------------------------- история
  const commit = useCallback((next: Tree, keepPlay = false) => {
    setHist((h) => ({
      past: [...h.past.slice(-199), h.present],
      present: next,
      future: [],
    }));
    if (!keepPlay) setPlay(null);
    setSearchPath(null);
  }, []);

  /** Изменить копию текущего дерева и закоммитить. */
  const edit = useCallback(
    (fn: (t: Tree) => unknown) => {
      const next = cloneTree(tree);
      if (fn(next) === false) return false;
      commit(next);
      return true;
    },
    [tree, commit],
  );

  const undo = useCallback(() => {
    setHist((h) =>
      h.past.length
        ? {
            past: h.past.slice(0, -1),
            present: h.past[h.past.length - 1],
            future: [h.present, ...h.future],
          }
        : h,
    );
    setPlay(null);
    setEditingId(null);
  }, []);
  const redo = useCallback(() => {
    setHist((h) =>
      h.future.length
        ? {
            past: [...h.past, h.present],
            present: h.future[0],
            future: h.future.slice(1),
          }
        : h,
    );
    setPlay(null);
  }, []);

  // ---------------------------------------------------------- загрузка/сохранение
  useEffect(() => {
    try {
      const hash = new URLSearchParams(window.location.hash.slice(1)).get("t");
      const saved = localStorage.getItem(STORAGE_KEY);
      const fromHash = hash !== null ? deserialize(hash) : null;
      const fromSaved = saved !== null ? deserialize(saved) : null;
      const initial = fromHash ?? fromSaved;
      if (initial) setHist({ past: [], present: initial, future: [] });
      if (fromHash) {
        history.replaceState(null, "", window.location.pathname);
      }
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
      if (typeof s.balance === "boolean") setBalance(s.balance);
      if (typeof s.animate === "boolean") setAnimate(s.animate);
      if (typeof s.showNil === "boolean") setShowNil(s.showNil);
      if (typeof s.showBh === "boolean") setShowBh(s.showBh);
      if (typeof s.floating === "boolean") setFloating(s.floating);
      if (typeof s.live === "boolean") setLive(s.live);
      if (typeof s.speed === "number") setSpeed(s.speed);
    } catch {
      // повреждённое сохранение — начинаем с примера
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, serialize(tree));
  }, [tree, ready]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        balance,
        animate,
        showNil,
        showBh,
        floating,
        live,
        speed,
      }),
    );
  }, [ready, balance, animate, showNil, showBh, floating, live, speed]);

  // -------------------------------------------------------------- проигрывание
  const lastFrame = play ? play.frames.length - 1 : 0;
  const viewing = play !== null && play.index < lastFrame;
  const shownTree = viewing ? play.frames[play.index].tree : tree;
  const frame: Frame | null = viewing ? play.frames[play.index] : null;

  useEffect(() => {
    if (!play?.playing) return;
    if (play.index >= play.frames.length - 1) {
      setPlay((p) => (p ? { ...p, playing: false } : p));
      return;
    }
    const id = setTimeout(
      () => setPlay((p) => (p ? { ...p, index: p.index + 1 } : p)),
      (play.index === 0 ? 700 : 1000) / speed,
    );
    return () => clearTimeout(id);
  }, [play, speed]);

  const startPlayback = (title: string, frames: Frame[]) => {
    if (!frames.length) return;
    commit(frames[frames.length - 1].tree, true);
    setPlay({
      title,
      frames,
      index: animate ? 0 : frames.length - 1,
      playing: animate && frames.length > 1,
    });
  };

  const jump = (index: number) =>
    setPlay((p) => (p ? { ...p, index, playing: false } : p));
  const togglePlay = () =>
    setPlay((p) => {
      if (!p) return p;
      if (p.playing) return { ...p, playing: false };
      const last = p.frames.length - 1;
      return { ...p, index: p.index >= last ? 0 : p.index, playing: true };
    });

  // ---------------------------------------------------------------- проверка
  const liveResult = useMemo(
    () => (live ? checkTree(shownTree) : null),
    [live, shownTree],
  );
  const result = live ? liveResult : (check?.result ?? null);
  const stale = !live && check !== null && check.tree !== tree;

  const runCheck = useCallback(() => {
    const r = checkTree(tree);
    setCheck({ tree, result: r });
    setPlay((p) =>
      p ? { ...p, index: p.frames.length - 1, playing: false } : p,
    );
    if (r.ok) {
      setOkFlash((x) => x + 1);
      if (r.empty) toast("info", "Пустое дерево формально корректно");
      else toast("success", "Все свойства красно-чёрного дерева выполнены");
      if (challenge && !r.empty) setSolved(true);
    } else {
      toast(
        "error",
        `Найдено нарушений: ${r.violations.length}. Они подсвечены на холсте`,
      );
    }
  }, [tree, toast, challenge]);

  useEffect(() => {
    if (live && challenge && liveResult?.ok && !liveResult.empty && !viewing) {
      setSolved(true);
    }
  }, [live, challenge, liveResult, viewing]);

  // ------------------------------------------------------------- подсветка
  const { marks, errorEdges } = useMemo(() => {
    const marks = new Map<number, NodeMark>();
    const errorEdges = new Set<string>();
    if (result && !stale && !viewing) {
      for (const v of result.violations) {
        for (const id of v.nodes) marks.set(id, "error");
        for (const [a, b] of v.edges) errorEdges.add(`${a}-${b}`);
      }
      if (hoverViolation !== null) {
        for (const id of result.violations[hoverViolation]?.nodes ?? []) {
          marks.set(id, "hot");
        }
      }
    }
    if (frame) for (const id of frame.focus) marks.set(id, "focus");
    if (searchPath) for (const id of searchPath) marks.set(id, "focus");
    return { marks, errorEdges };
  }, [result, stale, viewing, hoverViolation, frame, searchPath]);

  // ---------------------------------------------------------- операции с ключами
  const doInsert = (raw = keyInput) => {
    const keys = parseKeys(raw);
    if (!keys.length) {
      toast("warn", "Введите один или несколько целых ключей");
      inputRef.current?.focus();
      return;
    }
    let t = tree;
    const frames: Frame[] = [];
    const skipped: number[] = [];
    let lastId: number | undefined;
    for (const key of keys) {
      const r = insert(t, key, balance);
      if (r.error) {
        skipped.push(key);
        continue;
      }
      frames.push(...r.frames);
      t = r.frames[r.frames.length - 1].tree;
      lastId = r.nodeId;
    }
    if (skipped.length)
      toast("warn", `Уже есть в дереве: ${skipped.join(", ")}`);
    if (!frames.length) return;
    startPlayback(
      keys.length === 1
        ? `Вставка ${keys[0]}`
        : `Вставка ${keys.length} ключей`,
      frames,
    );
    if (lastId !== undefined) setSelected(lastId);
    setKeyInput("");
  };

  const doDelete = (raw = keyInput) => {
    const keys = parseKeys(raw);
    if (!keys.length) {
      if (selected !== null) return removeNode(selected);
      toast("warn", "Введите ключ или выберите узел");
      return;
    }
    let t = tree;
    const frames: Frame[] = [];
    const missing: number[] = [];
    for (const key of keys) {
      const f = findKey(t, key).found;
      if (f === null) {
        missing.push(key);
        continue;
      }
      const r = deleteNode(t, f, balance);
      frames.push(...r.frames);
      t = r.frames[r.frames.length - 1].tree;
    }
    if (missing.length) toast("warn", `Не найдено: ${missing.join(", ")}`);
    if (!frames.length) return;
    startPlayback(
      keys.length === 1
        ? `Удаление ${keys[0]}`
        : `Удаление ${keys.length} ключей`,
      frames,
    );
    setSelected(null);
    setKeyInput("");
  };

  const doSearch = (raw = keyInput) => {
    const [key] = parseKeys(raw);
    if (key === undefined) {
      toast("warn", "Введите ключ для поиска");
      return;
    }
    const { found, path } = findKey(tree, key);
    setSearchPath(path);
    setTimeout(() => setSearchPath(null), 2400);
    if (found !== null) {
      setSelected(found);
      toast("success", `Найден ${key}: сравнений — ${path.length}`);
    } else {
      toast("info", `${key} не найден, просмотрено узлов: ${path.length}`);
    }
  };

  const doRandom = () => {
    const existing = new Set(keysOf(tree));
    const free = randomKeys(99).filter((k) => !existing.has(k));
    if (!free.length) return toast("warn", "Свободных ключей 1–99 не осталось");
    doInsert(String(free[0]));
  };

  // ------------------------------------------------------------ операции с узлом
  const removeNode = (id: number) => {
    const key = tree.nodes[id]?.key;
    if (key === undefined) return;
    const r = deleteNode(tree, id, balance);
    startPlayback(`Удаление ${key}`, r.frames);
    setSelected(null);
  };

  const toggleColor = (id: number) =>
    edit((t) => {
      t.nodes[id].color = t.nodes[id].color === "red" ? "black" : "red";
    });

  const doRotate = (id: number, dir: Side) => {
    const n = tree.nodes[id];
    if (!n) return;
    const child = dir === "left" ? n.right : n.left;
    if (child === null) {
      toast(
        "warn",
        `Поворот ${dir === "left" ? "влево" : "вправо"} невозможен: нет ${
          dir === "left" ? "правого" : "левого"
        } ребёнка`,
      );
      return;
    }
    edit((t) => rotate(t, id, dir));
  };

  const doDetach = (id: number) => {
    if (tree.nodes[id]?.parent === null) return;
    edit((t) => detach(t, id));
  };

  const doAttach = (id: number, parent: number, side: Side) => {
    edit((t) => attach(t, id, parent, side));
  };

  const doMakeRoot = (id: number) => {
    edit((t) => makeRoot(t, id));
    toast("info", "Фрагмент стал основным деревом");
  };

  const suggestKey = (near?: { id: number; side: Side }) => {
    const keys = new Set(keysOf(tree));
    if (near) {
      const base = tree.nodes[near.id].key;
      const step = near.side === "left" ? -1 : 1;
      for (let k = base + step; Math.abs(k - base) < 1000; k += step) {
        if (!keys.has(k)) return k;
      }
    }
    const typed = parseKeys(keyInput)[0];
    if (typed !== undefined && !keys.has(typed)) return typed;
    let k = keys.size ? Math.max(...keys) + 1 : 1;
    while (keys.has(k)) k++;
    return k;
  };

  const createFree = () => {
    const next = cloneTree(tree);
    const id = createNode(
      next,
      suggestKey(),
      next.root === null ? "black" : "red",
    );
    commit(next);
    setSelected(id);
    setEditingId(id);
  };

  const createChild = (parent: number, side: Side) => {
    const next = cloneTree(tree);
    const id = createNode(next, suggestKey({ id: parent, side }), "red");
    attach(next, id, parent, side);
    commit(next);
    setSelected(id);
    setEditingId(id);
  };

  const finishEdit = (id: number, value: string | null) => {
    setEditingId(null);
    if (value === null) return;
    const key = Number(value.trim());
    if (!value.trim() || !Number.isInteger(key)) {
      toast("warn", "Ключ должен быть целым числом");
      return;
    }
    if (tree.nodes[id]?.key === key) return;
    if (keysOf(tree).includes(key))
      toast("warn", `Ключ ${key} уже есть — это нарушит BST`);
    edit((t) => {
      if (!t.nodes[id]) return false;
      t.nodes[id].key = key;
    });
  };

  const loadPreset = (p: Preset) => {
    commit(p.build());
    setSelected(null);
    setCheck(null);
    setSolved(false);
    setChallenge(p.goal ? p : null);
    setPresetsOpen(false);
    setFitSignal((x) => x + 1);
  };

  // ------------------------------------------------------------- горячие клавиши
  const hk = useRef<(e: KeyboardEvent) => void>(() => {});
  hk.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const typing =
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable;
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.code === "KeyZ" && !typing) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.code === "KeyY" && !typing) {
      e.preventDefault();
      redo();
      return;
    }
    if (typing || mod || e.altKey || menu || helpOpen || shareOpen) return;

    if (play && play.frames.length > 1) {
      const last = play.frames.length - 1;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (viewing) {
        if (e.code === "ArrowRight")
          return jump(Math.min(last, play.index + 1));
        if (e.code === "ArrowLeft") return jump(Math.max(0, play.index - 1));
        if (e.code === "Home") return jump(0);
        if (e.code === "Escape" || e.code === "End") return jump(last);
        return;
      }
    }

    const sel = selected !== null && tree.nodes[selected] ? selected : null;
    const n = sel !== null ? tree.nodes[sel] : null;
    if (/^Digit\d$/.test(e.code) || e.key === "-") {
      inputRef.current?.focus();
      return; // символ допечатается в поле
    }
    switch (e.code) {
      case "KeyV":
        runCheck();
        return;
      case "KeyF":
        setFitSignal((x) => x + 1);
        return;
      case "KeyN":
        createFree();
        return;
      case "KeyI":
        e.preventDefault();
        inputRef.current?.focus();
        return;
      case "Slash":
        if (e.shiftKey) setHelpOpen(true);
        return;
      case "Escape":
        setSelected(null);
        setCheck(null);
        return;
    }
    if (!n || sel === null) {
      if (e.code.startsWith("Arrow") && tree.root !== null) {
        e.preventDefault();
        setSelected(tree.root);
      }
      return;
    }
    switch (e.code) {
      case "KeyC":
        toggleColor(sel);
        break;
      case "KeyQ":
        doRotate(sel, "left");
        break;
      case "KeyE":
        doRotate(sel, "right");
        break;
      case "KeyX":
        doDetach(sel);
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        removeNode(sel);
        break;
      case "Enter":
      case "F2":
        e.preventDefault();
        setEditingId(sel);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (n.parent !== null) setSelected(n.parent);
        break;
      case "ArrowLeft":
        e.preventDefault();
        if (n.left !== null) setSelected(n.left);
        break;
      case "ArrowRight":
        e.preventDefault();
        if (n.right !== null) setSelected(n.right);
        break;
      case "ArrowDown":
        e.preventDefault();
        if (n.left !== null) setSelected(n.left);
        else if (n.right !== null) setSelected(n.right);
        break;
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => hk.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // Сброс выделения, если узел исчез
  useEffect(() => {
    if (selected !== null && !tree.nodes[selected]) setSelected(null);
  }, [tree, selected]);

  // ----------------------------------------------------------------- данные UI
  const nodeCount = Object.keys(tree.nodes).length;
  const fragments = Object.values(tree.nodes).filter(
    (n) => n.parent === null && n.id !== tree.root,
  ).length;
  const height = treeHeight(tree);
  const rootBh = useMemo(() => {
    let h = 0;
    let cur = tree.root;
    while (cur !== null) {
      if (tree.nodes[cur].color === "black") h++;
      cur = tree.nodes[cur].left;
    }
    return h;
  }, [tree]);
  const bhForCanvas = showBh ? checkTree(shownTree).blackHeight : null;

  const menuNode = menu ? tree.nodes[menu.id] : null;
  const menuItems: (MenuItem | "sep")[] = menuNode
    ? [
        {
          label:
            menuNode.color === "red" ? "Сделать чёрным" : "Сделать красным",
          icon: <CircleDot size={14} />,
          shortcut: "C",
          onClick: () => toggleColor(menuNode.id),
        },
        {
          label: "Изменить ключ",
          icon: <Pencil size={14} />,
          shortcut: "↵",
          onClick: () => setEditingId(menuNode.id),
        },
        "sep",
        {
          label: "Поворот влево",
          icon: <RotateCcw size={14} />,
          shortcut: "Q",
          disabled: menuNode.right === null,
          onClick: () => doRotate(menuNode.id, "left"),
        },
        {
          label: "Поворот вправо",
          icon: <RotateCw size={14} />,
          shortcut: "E",
          disabled: menuNode.left === null,
          onClick: () => doRotate(menuNode.id, "right"),
        },
        "sep",
        {
          label: "Новый левый ребёнок",
          icon: <Plus size={14} />,
          disabled: menuNode.left !== null,
          onClick: () => createChild(menuNode.id, "left"),
        },
        {
          label: "Новый правый ребёнок",
          icon: <Plus size={14} />,
          disabled: menuNode.right !== null,
          onClick: () => createChild(menuNode.id, "right"),
        },
        menuNode.parent === null
          ? {
              label: "Сделать корнем",
              icon: <Crown size={14} />,
              disabled: menuNode.id === tree.root,
              onClick: () => doMakeRoot(menuNode.id),
            }
          : {
              label: "Оторвать от родителя",
              icon: <Unlink size={14} />,
              shortcut: "X",
              onClick: () => doDetach(menuNode.id),
            },
        "sep",
        {
          label: "Удалить узел",
          icon: <Trash2 size={14} />,
          shortcut: "Del",
          danger: true,
          onClick: () => removeNode(menuNode.id),
        },
      ]
    : [];

  const shareUrl = !shareOpen
    ? ""
    : `${window.location.origin}${window.location.pathname}#t=${encodeURIComponent(serialize(tree))}`;

  return (
    <div className="rb-root flex flex-col overflow-hidden rounded-xl border border-zinc-800 lg:h-[calc(100dvh-11rem)] lg:min-h-[600px]">
      {/* ------------------------------------------------------------ шапка */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-800/80 bg-zinc-950/80 px-4 py-2.5 backdrop-blur">
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            doInsert();
          }}
        >
          <div className="relative">
            <input
              ref={inputRef}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setKeyInput("");
                  e.currentTarget.blur();
                }
                if (e.key === "Enter" && e.shiftKey) {
                  e.preventDefault();
                  doDelete();
                }
              }}
              placeholder="Ключи: 5 12 40"
              aria-label="Ключи"
              disabled={viewing}
              className="h-8 w-40 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 pr-7 font-mono text-sm text-zinc-100 placeholder:font-sans placeholder:text-zinc-500 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 focus:outline-none"
            />
            <span className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2">
              <Kbd>I</Kbd>
            </span>
          </div>
          <Button
            variant="primary"
            disabled={viewing}
            onClick={() => doInsert()}
            title="Вставить (Enter)"
          >
            <ArrowDownToLine size={15} />
            Вставить
          </Button>
          <Button
            disabled={viewing}
            onClick={() => doDelete()}
            title="Удалить ключ (Shift+Enter) или выбранный узел"
          >
            <Trash2 size={15} />
            Удалить
          </Button>
          <Button disabled={viewing} onClick={() => doSearch()} title="Найти">
            <Search size={15} />
          </Button>
          <Button
            disabled={viewing}
            onClick={doRandom}
            title="Вставить случайный ключ"
          >
            <Dices size={15} />
          </Button>
        </form>

        <div className="flex items-center">
          <Toggle
            checked={balance}
            onChange={setBalance}
            label="Автобаланс"
            title="Выключите, чтобы вставка/удаление работали как в обычном BST, а баланс вы восстанавливали сами"
          />
          <Toggle
            checked={animate}
            onChange={setAnimate}
            label="Анимация"
            title="Показывать вставку и удаление по шагам"
          />
        </div>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            disabled={!hist.past.length}
            onClick={undo}
            title="Отменить (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </Button>
          <Button
            variant="ghost"
            disabled={!hist.future.length}
            onClick={redo}
            title="Повторить (Ctrl+Shift+Z)"
          >
            <Redo2 size={16} />
          </Button>
          <div className="relative">
            <Button
              variant="ghost"
              onClick={() => setPresetsOpen((v) => !v)}
              title="Примеры и задачи"
            >
              <Sparkles size={15} />
              Сценарии
              <ChevronDown size={14} />
            </Button>
            {presetsOpen && (
              <PresetMenu
                onPick={loadPreset}
                onClose={() => setPresetsOpen(false)}
              />
            )}
          </div>
          <Button
            variant="ghost"
            onClick={() => setShareOpen(true)}
            title="Поделиться / импорт"
          >
            <Share2 size={15} />
          </Button>
          <Button
            variant="ghost"
            onClick={() => setHelpOpen(true)}
            title="Горячие клавиши (?)"
          >
            <Keyboard size={16} />
          </Button>
        </div>
      </header>

      {/* ------------------------------------------------------------ тело */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative min-h-[60vh] min-w-0 flex-1 lg:min-h-0">
          {ready && (
            <TreeCanvas
              tree={shownTree}
              selected={selected}
              locked={viewing}
              marks={marks}
              errorEdges={errorEdges}
              showNil={showNil}
              blackHeight={bhForCanvas}
              editingId={editingId}
              fitSignal={fitSignal}
              floating={floating}
              onSelect={(id) => {
                setSelected(id);
                setEditingId(null);
              }}
              onAttach={doAttach}
              onDetach={doDetach}
              onCut={doDetach}
              onContextMenu={(id, x, y) => {
                setSelected(id);
                setMenu({ id, x, y });
              }}
              onCreate={createFree}
              onEditStart={(id) => {
                setSelected(id);
                setEditingId(id);
              }}
              onEditDone={finishEdit}
            />
          )}

          {/* Задача */}
          {challenge && (
            <div
              className={`absolute top-3 left-3 max-w-sm rounded-xl border px-4 py-3 shadow-xl backdrop-blur ${
                solved
                  ? "rb-success-glow border-emerald-500/50 bg-emerald-950/80"
                  : "border-amber-500/30 bg-zinc-900/90"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {solved ? (
                  <Trophy
                    size={18}
                    className="mt-0.5 shrink-0 text-emerald-300"
                  />
                ) : (
                  <Sparkles
                    size={18}
                    className="mt-0.5 shrink-0 text-amber-300"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-zinc-100">
                    {solved ? "Задача решена!" : challenge.title}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-400">
                    {solved
                      ? "Дерево удовлетворяет всем свойствам. Попробуйте другую задачу."
                      : `${challenge.goal}. Затем нажмите «Проверить инвариант».`}
                  </div>
                  {!solved && (
                    <button
                      type="button"
                      onClick={() => loadPreset(challenge)}
                      className="mt-1.5 text-xs text-amber-300/90 hover:text-amber-200"
                    >
                      Начать заново
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChallenge(null);
                    setSolved(false);
                  }}
                  aria-label="Закрыть задачу"
                  className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Текущий шаг анимации */}
          {frame && (
            <div className="pointer-events-none absolute top-3 left-1/2 w-max max-w-[min(640px,90%)] -translate-x-1/2 rounded-xl border border-amber-500/30 bg-zinc-900/95 px-4 py-2.5 text-center text-sm text-zinc-100 shadow-xl backdrop-blur">
              <div className="mb-0.5 text-[11px] text-amber-300/80 uppercase tracking-wider">
                Шаг {play ? play.index + 1 : 0} из {play?.frames.length} ·
                редактирование на паузе
              </div>
              {frame.message}
            </div>
          )}

          {/* Нижняя панель: отображение и статистика */}
          <div className="pointer-events-none absolute right-3 bottom-3 left-[200px] flex flex-wrap-reverse items-center justify-end gap-2">
            <div className="pointer-events-auto flex items-center rounded-lg border border-zinc-800 bg-zinc-900/90 px-1.5 py-0.5 shadow-lg backdrop-blur">
              <Toggle
                checked={floating}
                onChange={setFloating}
                label="Плавание"
                title="Узлы на пружинах слегка дрейфуют, связи тянутся"
              />
              <Toggle checked={showNil} onChange={setShowNil} label="NIL" />
              <Toggle
                checked={showBh}
                onChange={setShowBh}
                label={<span className="whitespace-nowrap">Ч. высота</span>}
                title="Показывать чёрную высоту над каждым узлом"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 whitespace-nowrap rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 font-mono text-xs text-zinc-400 shadow-lg backdrop-blur">
              <span>
                узлов <b className="text-zinc-200">{nodeCount}</b>
              </span>
              <span>
                высота <b className="text-zinc-200">{height}</b>
                {nodeCount > 0 && (
                  <span className="text-zinc-600">
                    {" "}
                    / ≤{(2 * Math.log2(nodeCount + 1)).toFixed(1)}
                  </span>
                )}
              </span>
              <span>
                ч.в. корня <b className="text-zinc-200">{rootBh}</b>
              </span>
              {fragments > 0 && (
                <span className="text-amber-300">
                  фрагментов <b>{fragments}</b>
                </span>
              )}
            </div>
          </div>
        </main>

        {/* ------------------------------------------------------- сайдбар */}
        <aside className="flex w-full shrink-0 flex-col gap-3 border-t border-zinc-800/80 bg-zinc-950/60 p-3 lg:w-[340px] lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <InvariantCard
            result={result}
            stale={stale}
            live={live}
            onLive={setLive}
            onCheck={runCheck}
            hovered={hoverViolation}
            onHover={setHoverViolation}
            flash={okFlash}
            onPick={(i) => {
              const v = result?.violations[i];
              if (v?.nodes[0] !== undefined) setSelected(v.nodes[0]);
            }}
          />
          <InspectorCard
            tree={shownTree}
            selected={selected}
            locked={viewing}
            result={result && !stale ? result : null}
            actions={{
              color: () => selected !== null && toggleColor(selected),
              rotate: (dir) => selected !== null && doRotate(selected, dir),
              detach: () => selected !== null && doDetach(selected),
              remove: () => selected !== null && removeNode(selected),
              makeRoot: () => selected !== null && doMakeRoot(selected),
              edit: () => selected !== null && setEditingId(selected),
              select: setSelected,
            }}
          />
          <StepLogCard
            play={play}
            speed={speed}
            onSpeed={setSpeed}
            onJump={jump}
            onToggle={togglePlay}
          />
        </aside>
      </div>

      {menu && menuNode && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={
            <>
              Узел <b className="font-mono text-zinc-300">{menuNode.key}</b>
            </>
          }
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      )}

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        url={shareUrl}
        code={serialize(tree)}
        onCopied={() => toast("success", "Скопировано в буфер обмена")}
        onImport={(code) => {
          const t = deserialize(code);
          if (!t) {
            toast("error", "Не удалось разобрать строку дерева");
            return false;
          }
          commit(t);
          setChallenge(null);
          setFitSignal((x) => x + 1);
          toast("success", "Дерево загружено");
          return true;
        }}
      />
      <Toasts items={toasts} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function PresetMenu({
  onPick,
  onClose,
}: {
  onPick: (p: Preset) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const groups = [
    { title: "Деревья", items: PRESETS.filter((p) => !p.goal) },
    { title: "Задачи", items: PRESETS.filter((p) => p.goal) },
  ];
  return (
    <div
      ref={ref}
      className="rb-toast-in absolute top-10 right-0 z-40 w-72 rounded-xl border border-zinc-700/80 bg-zinc-900/95 p-1.5 shadow-2xl backdrop-blur"
    >
      {groups.map((g) => (
        <div key={g.title} className="mb-1 last:mb-0">
          <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            {g.title}
          </div>
          {g.items.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPick(p)}
              className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-zinc-800"
            >
              <div className="flex items-center gap-2 text-sm text-zinc-100">
                {p.goal && <Trophy size={13} className="text-amber-300" />}
                {p.title}
              </div>
              <div className="text-xs text-zinc-500">{p.description}</div>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

const SHORTCUTS: [string, string][][] = [
  [
    ["Клик / перетаскивание", "выбрать узел / перенести поддерево в слот"],
    ["Бросить в пустоту", "разорвать связь с родителем"],
    ["Клик по ребру", "разрезать ребро"],
    ["Двойной клик", "по узлу — ключ, по холсту — новый узел"],
    ["ПКМ по узлу", "контекстное меню"],
    ["Колесо / тачпад", "прокрутка холста"],
    ["Ctrl + колесо, щипок", "масштаб"],
  ],
  [
    ["C", "перекрасить узел"],
    ["Q / E", "поворот влево / вправо"],
    ["X", "оторвать от родителя"],
    ["Del", "удалить узел (с балансировкой, если включена)"],
    ["Enter", "изменить ключ"],
    ["↑ ← → ↓", "перемещение по дереву"],
    ["N", "новый свободный узел"],
  ],
  [
    ["V", "проверить инвариант"],
    ["F", "вписать дерево в экран"],
    ["I или цифра", "к полю ключей; Enter — вставить, Shift+Enter — удалить"],
    ["Ctrl+Z / Ctrl+Shift+Z", "отменить / повторить"],
    ["Пробел, ← →", "анимация: пауза, шаги"],
    ["Esc", "сбросить выделение / к результату анимации"],
    ["?", "эта справка"],
  ],
];

function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Управление" wide>
      <div className="space-y-4">
        {SHORTCUTS.map((group) => (
          <dl
            key={group[0][0]}
            className="grid grid-cols-[minmax(0,13rem)_1fr] gap-x-4 gap-y-1.5 text-sm"
          >
            {group.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-zinc-200">
                  {k.length <= 24 && !k.includes(" ") ? <Kbd>{k}</Kbd> : k}
                </dt>
                <dd className="text-zinc-400">{v}</dd>
              </div>
            ))}
          </dl>
        ))}
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-sm text-zinc-400">
          <div className="mb-1 font-medium text-zinc-200">
            Свойства КЧ-дерева
          </div>
          <ol className="list-decimal space-y-0.5 pl-5">
            <li>Каждый узел красный или чёрный.</li>
            <li>Корень чёрный, листья NIL — чёрные.</li>
            <li>У красного узла оба ребёнка чёрные.</li>
            <li>
              Все пути от узла до NIL содержат одинаковое число чёрных узлов.
            </li>
            <li>Плюс порядок двоичного дерева поиска.</li>
          </ol>
        </div>
      </div>
    </Dialog>
  );
}

function ShareDialog({
  open,
  onClose,
  url,
  code,
  onCopied,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  url: string;
  code: string;
  onCopied: () => void;
  onImport: (code: string) => boolean;
}) {
  const [draft, setDraft] = useState("");
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    onCopied();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Поделиться и импорт">
      <div className="space-y-4 text-sm">
        <div>
          <div className="mb-1.5 text-zinc-400">Ссылка на текущее дерево</div>
          <div className="flex gap-2">
            <input
              readOnly
              value={url}
              aria-label="Ссылка"
              onFocus={(e) => e.currentTarget.select()}
              className="h-8 min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 font-mono text-xs text-zinc-300"
            />
            <Button variant="primary" onClick={() => copy(url)}>
              Копировать
            </Button>
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-zinc-400">
            Строка дерева (прямой обход:{" "}
            <code className="text-zinc-300">13b</code> — чёрный 13,{" "}
            <code className="text-zinc-300">8r</code> — красный 8,{" "}
            <code className="text-zinc-300">_</code> — NIL, фрагменты через{" "}
            <code className="text-zinc-300">|</code>)
          </div>
          <div className="flex gap-2">
            <code className="block min-w-0 flex-1 truncate rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-300">
              {code || "пусто"}
            </code>
            <Button onClick={() => copy(code)}>Копировать</Button>
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-zinc-400">Загрузить из строки</div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            placeholder="10b.5r._._.15r"
            aria-label="Строка дерева для импорта"
            className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
          />
          <div className="mt-2 flex justify-end">
            <Button
              variant="primary"
              disabled={!draft.trim()}
              onClick={() => {
                if (onImport(draft)) {
                  setDraft("");
                  onClose();
                }
              }}
            >
              Загрузить
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
