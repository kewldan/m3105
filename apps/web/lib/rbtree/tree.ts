// Модель КЧ-дерева для песочницы. Дерево хранится как «лес»: основной корень
// и, возможно, оторванные фрагменты (узлы без родителя, кроме корня).

export type Color = "red" | "black";
export type Side = "left" | "right";

export interface RBNode {
  id: number;
  key: number;
  color: Color;
  left: number | null;
  right: number | null;
  parent: number | null;
}

export interface Tree {
  nodes: Record<number, RBNode>;
  root: number | null;
  nextId: number;
}

export interface Frame {
  tree: Tree;
  message: string;
  focus: number[];
  kind?: "info" | "case" | "done" | "warn";
}

export const emptyTree = (): Tree => ({ nodes: {}, root: null, nextId: 1 });

export function cloneTree(t: Tree): Tree {
  const nodes: Record<number, RBNode> = {};
  for (const node of Object.values(t.nodes)) nodes[node.id] = { ...node };
  return { nodes, root: t.root, nextId: t.nextId };
}

export const opposite = (s: Side): Side => (s === "left" ? "right" : "left");
export const sideName = (s: Side) => (s === "left" ? "влево" : "вправо");

export const isRed = (t: Tree, id: number | null) =>
  id !== null && t.nodes[id]?.color === "red";

export function sideOf(t: Tree, id: number): Side | null {
  const p = t.nodes[id].parent;
  if (p === null) return null;
  return t.nodes[p].left === id ? "left" : "right";
}

export function topOf(t: Tree, id: number): number {
  let cur = id;
  while (t.nodes[cur].parent !== null) cur = t.nodes[cur].parent as number;
  return cur;
}

export function subtreeIds(t: Tree, id: number | null): number[] {
  const out: number[] = [];
  const stack: (number | null)[] = [id];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === null || cur === undefined) continue;
    out.push(cur);
    stack.push(t.nodes[cur].right, t.nodes[cur].left);
  }
  return out;
}

/** Является ли `id` потомком `ancestor` (или им самим). */
export function isInSubtree(t: Tree, ancestor: number, id: number): boolean {
  let cur: number | null = id;
  while (cur !== null) {
    if (cur === ancestor) return true;
    cur = t.nodes[cur].parent;
  }
  return false;
}

/** Ставит `newId` на место `oldId` у родителя `oldId`. */
function replaceChild(t: Tree, oldId: number, newId: number | null) {
  const p = t.nodes[oldId].parent;
  if (newId !== null) t.nodes[newId].parent = p;
  if (p === null) {
    if (t.root === oldId) t.root = newId;
    return;
  }
  const pn = t.nodes[p];
  if (pn.left === oldId) pn.left = newId;
  else pn.right = newId;
}

/** Поворот вокруг x в направлении dir. Возвращает false, если невозможен. */
export function rotate(t: Tree, xId: number, dir: Side): boolean {
  const x = t.nodes[xId];
  const yId = dir === "left" ? x.right : x.left;
  if (yId === null) return false;
  const y = t.nodes[yId];
  const inner = dir === "left" ? y.left : y.right;
  replaceChild(t, xId, yId);
  if (dir === "left") {
    x.right = inner;
    y.left = xId;
  } else {
    x.left = inner;
    y.right = xId;
  }
  if (inner !== null) t.nodes[inner].parent = xId;
  x.parent = yId;
  return true;
}

export function detach(t: Tree, id: number) {
  const node = t.nodes[id];
  if (node.parent === null) return;
  const p = t.nodes[node.parent];
  if (p.left === id) p.left = null;
  else p.right = null;
  node.parent = null;
}

export function canAttach(
  t: Tree,
  id: number,
  parentId: number,
  side: Side,
): boolean {
  const p = t.nodes[parentId];
  if (!p || p[side] !== null) return false;
  return !isInSubtree(t, id, parentId);
}

export function attach(t: Tree, id: number, parentId: number, side: Side) {
  if (!canAttach(t, id, parentId, side)) return false;
  detach(t, id);
  t.nodes[parentId][side] = id;
  t.nodes[id].parent = parentId;
  if (t.root !== null) t.root = topOf(t, t.root);
  else t.root = topOf(t, id);
  return true;
}

export function makeRoot(t: Tree, id: number) {
  detach(t, id);
  t.root = id;
}

export function createNode(t: Tree, key: number, color: Color): number {
  const id = t.nextId++;
  t.nodes[id] = { id, key, color, left: null, right: null, parent: null };
  if (t.root === null) t.root = id;
  return id;
}

/** Убирает узел целиком вместе с поддеревом (для «удалить фрагмент»). */
export function removeSubtree(t: Tree, id: number) {
  detach(t, id);
  for (const sid of subtreeIds(t, id)) delete t.nodes[sid];
  if (t.root !== null && !t.nodes[t.root]) t.root = null;
  if (t.root === null) {
    const first = Object.values(t.nodes).find((n) => n.parent === null);
    t.root = first ? first.id : null;
  }
}

export function findKey(t: Tree, key: number) {
  const path: number[] = [];
  let cur = t.root;
  while (cur !== null) {
    path.push(cur);
    const n = t.nodes[cur];
    if (key === n.key) return { found: cur, path };
    cur = key < n.key ? n.left : n.right;
  }
  return { found: null as number | null, path };
}

export const keysOf = (t: Tree) => Object.values(t.nodes).map((n) => n.key);

// ---------------------------------------------------------------------------
// Вставка

export interface OpResult {
  frames: Frame[];
  error?: string;
  nodeId?: number;
}

export function insert(src: Tree, key: number, balance: boolean): OpResult {
  const t = cloneTree(src);
  const frames: Frame[] = [];
  const snap = (message: string, focus: number[], kind?: Frame["kind"]) =>
    frames.push({ tree: cloneTree(t), message, focus, kind });

  if (t.root === null) {
    const id = createNode(t, key, balance ? "black" : "red");
    snap(
      balance
        ? `Дерево пустое — ${key} становится чёрным корнем`
        : `Дерево пустое — ${key} становится корнем (красным, без балансировки)`,
      [id],
      "done",
    );
    return { frames, nodeId: id };
  }

  const path: number[] = [];
  let cur: number | null = t.root;
  let parent = t.root;
  let side: Side = "left";
  while (cur !== null) {
    const n: RBNode = t.nodes[cur];
    path.push(n.key);
    if (key === n.key) {
      return { frames: [], error: `Ключ ${key} уже есть в дереве` };
    }
    parent = cur;
    side = key < n.key ? "left" : "right";
    cur = n[side];
  }
  const id = createNode(t, key, "red");
  t.nodes[parent][side] = id;
  t.nodes[id].parent = parent;
  snap(
    `Спуск ${path.join(" → ")}. Вставляем ${key} красным листом`,
    [id],
    "info",
  );

  if (!balance) {
    snap(
      "Автобалансировка выключена — восстановите свойства вручную",
      [id],
      "warn",
    );
    return { frames, nodeId: id };
  }

  const k = (x: number) => t.nodes[x].key;
  let z = id;
  for (let guard = 0; guard < 256; guard++) {
    const p = t.nodes[z].parent;
    if (p === null) {
      if (isRed(t, z)) {
        t.nodes[z].color = "black";
        snap(`Корень ${k(z)} красный — перекрашиваем в чёрный`, [z], "case");
      }
      break;
    }
    if (!isRed(t, z)) break;
    if (!isRed(t, p)) {
      snap(`Родитель ${k(p)} чёрный — свойства не нарушены`, [z, p], "info");
      break;
    }
    const g = t.nodes[p].parent;
    if (g === null) {
      t.nodes[p].color = "black";
      snap(`Родитель ${k(p)} — корень, красим его в чёрный`, [p], "case");
      break;
    }
    const pSide = sideOf(t, p) as Side;
    const u = pSide === "left" ? t.nodes[g].right : t.nodes[g].left;
    if (isRed(t, u)) {
      const uid = u as number;
      t.nodes[p].color = "black";
      t.nodes[uid].color = "black";
      t.nodes[g].color = "red";
      snap(
        `Случай 1: дядя ${k(uid)} красный — ${k(p)} и ${k(uid)} чёрные, дед ${k(g)} красный; поднимаемся к ${k(g)}`,
        [p, uid, g],
        "case",
      );
      z = g;
      continue;
    }
    let pp = p;
    const zSide = sideOf(t, z) as Side;
    if (zSide !== pSide) {
      rotate(t, p, pSide);
      snap(
        `Случай 2: «зигзаг» (дядя чёрный) — поворот ${sideName(pSide)} вокруг ${k(p)}`,
        [z, p],
        "case",
      );
      z = p;
      pp = t.nodes[z].parent as number;
    }
    t.nodes[pp].color = "black";
    t.nodes[g].color = "red";
    rotate(t, g, opposite(pSide));
    snap(
      `Случай 3: «линия» — ${k(pp)} чёрный, ${k(g)} красный, поворот ${sideName(opposite(pSide))} вокруг ${k(g)}`,
      [pp, g],
      "case",
    );
    break;
  }
  if (t.root !== null && isRed(t, t.root)) {
    t.nodes[t.root].color = "black";
    snap(`Корень ${k(t.root)} перекрашиваем в чёрный`, [t.root], "case");
  }
  snap(`Готово: ${key} вставлен`, [id], "done");
  return { frames, nodeId: id };
}

// ---------------------------------------------------------------------------
// Удаление

export function deleteNode(src: Tree, zId: number, balance: boolean): OpResult {
  const t = cloneTree(src);
  const frames: Frame[] = [];
  const snap = (message: string, focus: number[], kind?: Frame["kind"]) =>
    frames.push({ tree: cloneTree(t), message, focus, kind });
  const k = (x: number) => t.nodes[x].key;
  const deletedKey = k(zId);

  let y = zId;
  const z = t.nodes[zId];
  if (z.left !== null && z.right !== null) {
    let s = z.right;
    while (t.nodes[s].left !== null) s = t.nodes[s].left as number;
    snap(
      `У ${deletedKey} два ребёнка — берём преемника ${k(s)} (минимум правого поддерева)`,
      [zId, s],
      "info",
    );
    z.key = t.nodes[s].key;
    snap(
      `Копируем ключ ${k(s)} наверх и удаляем узел-преемник`,
      [zId, s],
      "info",
    );
    y = s;
  }

  const yNode = t.nodes[y];
  const yColor = yNode.color;
  const x = yNode.left ?? yNode.right;
  let xp = yNode.parent;
  let xSide: Side | null = sideOf(t, y);
  replaceChild(t, y, x);
  delete t.nodes[y];
  if (t.root === null) {
    const first = Object.values(t.nodes).find((n) => n.parent === null);
    t.root = first ? first.id : null;
  }
  snap(
    x === null
      ? "Вырезаем узел (у него нет детей)"
      : `Вырезаем узел, его место занимает ${k(x)}`,
    x === null ? (xp === null ? [] : [xp]) : [x],
    "info",
  );

  if (yColor === "red") {
    snap("Удалён красный узел — чёрная высота не изменилась", [], "done");
    return { frames };
  }
  if (!balance) {
    snap(
      "Автобалансировка выключена — удалён чёрный узел, проверьте чёрную высоту",
      [],
      "warn",
    );
    return { frames };
  }

  let cur: number | null = x;
  for (let guard = 0; guard < 256; guard++) {
    if (xp === null || isRed(t, cur)) break;
    const side = xSide as Side;
    const far = opposite(side);
    let w = t.nodes[xp][far];
    const xName = cur === null ? "NIL" : String(k(cur));
    if (w === null) break; // некорректное дерево — дальше нечего чинить
    if (isRed(t, w)) {
      t.nodes[w].color = "black";
      t.nodes[xp].color = "red";
      rotate(t, xp, side);
      snap(
        `Случай 1: брат ${k(w)} красный — перекрашиваем и поворачиваем ${sideName(side)} вокруг ${k(xp)}`,
        [w, xp],
        "case",
      );
      w = t.nodes[xp][far];
      if (w === null) break;
    }
    const wn: RBNode = t.nodes[w];
    if (!isRed(t, wn.left) && !isRed(t, wn.right)) {
      wn.color = "red";
      snap(
        `Случай 2: у брата ${wn.key} оба ребёнка чёрные — красим брата в красный, «двойная чернота» ${xName} уходит к ${k(xp)}`,
        [w, xp],
        "case",
      );
      cur = xp;
      xp = t.nodes[cur].parent;
      xSide = sideOf(t, cur);
      continue;
    }
    if (!isRed(t, wn[far])) {
      const near = wn[side] as number;
      t.nodes[near].color = "black";
      wn.color = "red";
      rotate(t, w, far);
      snap(
        `Случай 3: ближний племянник ${k(near)} красный, дальний чёрный — поворот ${sideName(far)} вокруг брата ${wn.key}`,
        [near, w],
        "case",
      );
      w = t.nodes[xp][far] as number;
    }
    const w2 = t.nodes[w];
    w2.color = t.nodes[xp].color;
    t.nodes[xp].color = "black";
    if (w2[far] !== null) t.nodes[w2[far] as number].color = "black";
    rotate(t, xp, side);
    snap(
      `Случай 4: дальний племянник красный — брат ${w2.key} берёт цвет родителя, поворот ${sideName(side)} вокруг ${k(xp)}`,
      [w, xp],
      "case",
    );
    cur = null;
    break;
  }
  if (cur !== null && isRed(t, cur)) {
    t.nodes[cur].color = "black";
    snap(
      `Узел ${k(cur)} красный — красим в чёрный, баланс восстановлен`,
      [cur],
      "case",
    );
  }
  if (t.root !== null && isRed(t, t.root)) {
    t.nodes[t.root].color = "black";
    snap("Корень перекрашиваем в чёрный", [t.root], "case");
  }
  snap(`Готово: ${deletedKey} удалён`, [], "done");
  return { frames };
}

// ---------------------------------------------------------------------------
// Проверка инварианта

export type RuleId = "connected" | "bst" | "root" | "red" | "black";

export const RULES: { id: RuleId; title: string; hint: string }[] = [
  {
    id: "connected",
    title: "Одно связное дерево",
    hint: "Все узлы достижимы из корня, оторванных фрагментов нет",
  },
  {
    id: "bst",
    title: "Порядок двоичного поиска",
    hint: "Слева ключи меньше, справа — больше, без повторов",
  },
  { id: "root", title: "Корень чёрный", hint: "Корень дерева всегда чёрный" },
  {
    id: "red",
    title: "Нет двух красных подряд",
    hint: "У красного узла оба ребёнка чёрные (NIL — чёрные)",
  },
  {
    id: "black",
    title: "Равная чёрная высота",
    hint: "На всех путях от узла до NIL одинаковое число чёрных узлов",
  },
];

export interface Violation {
  rule: RuleId;
  message: string;
  nodes: number[];
  edges: [number, number][];
}

export interface CheckResult {
  ok: boolean;
  violations: Violation[];
  byRule: Record<RuleId, number>;
  /** Чёрная высота узла: число чёрных узлов на пути вниз до NIL (без самого узла, NIL считается). */
  blackHeight: Record<number, { left: number; right: number }>;
  empty: boolean;
}

export function checkTree(t: Tree): CheckResult {
  const violations: Violation[] = [];
  const blackHeight: CheckResult["blackHeight"] = {};
  const k = (x: number) => t.nodes[x].key;

  for (const n of Object.values(t.nodes)) {
    if (n.parent !== null || n.id === t.root) continue;
    const ids = subtreeIds(t, n.id);
    violations.push({
      rule: "connected",
      message: `Фрагмент с вершиной ${n.key} (${ids.length} шт.) не прикреплён к дереву`,
      nodes: ids,
      edges: [],
    });
  }

  if (t.root !== null && isRed(t, t.root)) {
    violations.push({
      rule: "root",
      message: `Корень ${k(t.root)} красный`,
      nodes: [t.root],
      edges: [],
    });
  }

  type Bound = { key: number; id: number } | null;
  const walk = (id: number | null, lo: Bound, hi: Bound): number => {
    if (id === null) return 1;
    const n = t.nodes[id];
    if ((lo && n.key <= lo.key) || (hi && n.key >= hi.key)) {
      const parts: string[] = [];
      if (lo) parts.push(`больше ${lo.key}`);
      if (hi) parts.push(`меньше ${hi.key}`);
      const bad =
        lo && n.key <= lo.key ? lo : (hi as { key: number; id: number });
      violations.push({
        rule: "bst",
        message:
          n.key === bad.key
            ? `Ключ ${n.key} повторяется`
            : `Ключ ${n.key} стоит не на месте: здесь нужен ключ ${parts.join(" и ")}`,
        nodes: [id, bad.id],
        edges: [],
      });
    }
    if (n.color === "red") {
      for (const c of [n.left, n.right]) {
        if (c !== null && isRed(t, c)) {
          violations.push({
            rule: "red",
            message: `Красный ${n.key} имеет красного ребёнка ${k(c)}`,
            nodes: [id, c],
            edges: [[id, c]],
          });
        }
      }
    }
    const l = walk(n.left, lo, { key: n.key, id });
    const r = walk(n.right, { key: n.key, id }, hi);
    blackHeight[id] = { left: l, right: r };
    if (l !== r) {
      violations.push({
        rule: "black",
        message: `У ${n.key} чёрная высота слева ${l}, справа ${r}`,
        nodes: [id],
        edges: [],
      });
    }
    return Math.max(l, r) + (n.color === "black" ? 1 : 0);
  };
  walk(t.root, null, null);

  const byRule = { connected: 0, bst: 0, root: 0, red: 0, black: 0 };
  for (const v of violations) byRule[v.rule]++;
  return {
    ok: violations.length === 0,
    violations,
    byRule,
    blackHeight,
    empty: t.root === null,
  };
}

// ---------------------------------------------------------------------------
// Раскладка

export interface Pos {
  x: number;
  y: number;
}

export interface Layout {
  pos: Record<number, Pos>;
  tops: number[];
}

/** In-order раскладка: x — порядковый номер, y — глубина. Фрагменты — правее. */
export function layoutTree(t: Tree): Layout {
  const pos: Record<number, Pos> = {};
  const tops = Object.values(t.nodes)
    .filter((n) => n.parent === null)
    .map((n) => n.id)
    .sort((a, b) => (a === t.root ? -1 : b === t.root ? 1 : a - b));
  let x = 0;
  for (const top of tops) {
    const visit = (id: number | null, depth: number) => {
      if (id === null) return;
      visit(t.nodes[id].left, depth + 1);
      pos[id] = { x: x++, y: depth };
      visit(t.nodes[id].right, depth + 1);
    };
    visit(top, 0);
    x += 0.8;
  }
  return { pos, tops };
}

export function treeHeight(t: Tree, id: number | null = t.root): number {
  if (id === null) return 0;
  return (
    1 +
    Math.max(treeHeight(t, t.nodes[id].left), treeHeight(t, t.nodes[id].right))
  );
}

// ---------------------------------------------------------------------------
// Сериализация: прямой обход, «13b 8r _ _ 17b _ _», фрагменты через «|»

export function serialize(t: Tree): string {
  const { tops } = layoutTree(t);
  return tops
    .map((top) => {
      const out: string[] = [];
      const visit = (id: number | null) => {
        if (id === null) {
          out.push("_");
          return;
        }
        const n = t.nodes[id];
        out.push(`${n.key}${n.color === "red" ? "r" : "b"}`);
        visit(n.left);
        visit(n.right);
      };
      visit(top);
      while (out.at(-1) === "_") out.pop();
      return out.join(".");
    })
    .join("|");
}

export function deserialize(s: string): Tree | null {
  const t = emptyTree();
  const parts = s.trim().split("|").filter(Boolean);
  for (const [pi, part] of parts.entries()) {
    const tokens = part.split(/[.\s,]+/).filter(Boolean);
    let i = 0;
    const build = (): number | null => {
      const tok = tokens[i++];
      if (tok === undefined || tok === "_") return null;
      const m = /^(-?\d+)([rb])$/i.exec(tok);
      if (!m) throw new Error(tok);
      const id = createNode(
        t,
        Number(m[1]),
        m[2].toLowerCase() === "r" ? "red" : "black",
      );
      const l = build();
      const r = build();
      t.nodes[id].left = l;
      t.nodes[id].right = r;
      if (l !== null) t.nodes[l].parent = id;
      if (r !== null) t.nodes[r].parent = id;
      return id;
    };
    try {
      const top = build();
      if (pi === 0) t.root = top;
    } catch {
      return null;
    }
  }
  return t;
}

// ---------------------------------------------------------------------------
// Готовые деревья и задачи

export function fromKeys(keys: number[]): Tree {
  let t = emptyTree();
  for (const key of keys) {
    const r = insert(t, key, true);
    if (r.frames.length) t = r.frames[r.frames.length - 1].tree;
  }
  return t;
}

export const EXAMPLE_KEYS = [13, 8, 17, 1, 11, 15, 25, 6, 22, 27];

export interface Preset {
  id: string;
  title: string;
  description: string;
  goal?: string;
  build: () => Tree;
}

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export function randomKeys(n: number, max = 99): number[] {
  return shuffle(Array.from({ length: max }, (_, i) => i + 1)).slice(0, n);
}

export const PRESETS: Preset[] = [
  {
    id: "example",
    title: "Классический пример",
    description: "10 узлов, корректное дерево",
    build: () => fromKeys(EXAMPLE_KEYS),
  },
  {
    id: "random",
    title: "Случайное дерево",
    description: "12 случайных ключей",
    build: () => fromKeys(randomKeys(12)),
  },
  {
    id: "empty",
    title: "Пустой холст",
    description: "Начать с нуля",
    build: () => emptyTree(),
  },
  {
    id: "task-red",
    title: "Задача: два красных",
    description: "После вставки 23 балансировку «забыли»",
    goal: "Почините дерево перекрашиванием и поворотами (Q/E/C)",
    build: () => insertRaw(fromKeys(EXAMPLE_KEYS), 23),
  },
  {
    id: "task-chain",
    title: "Задача: бамбук",
    description: "Цепочка 1…7 — выродившееся дерево",
    goal: "Сделайте из цепочки корректное КЧ-дерево",
    build: () => {
      const t = emptyTree();
      let prev: number | null = null;
      for (let i = 1; i <= 7; i++) {
        const id = createNode(t, i, "black");
        if (prev !== null) attach(t, id, prev, "right");
        prev = id;
      }
      return t;
    },
  },
  {
    id: "task-puzzle",
    title: "Задача: пазл",
    description: "Все узлы разбросаны, цвета уже верные",
    goal: "Соберите корректное дерево перетаскиванием узлов в слоты",
    build: () => {
      const src = fromKeys([4, 2, 6, 1, 3, 5, 7, 8]);
      const t = cloneTree(src);
      for (const n of Object.values(t.nodes)) {
        n.left = null;
        n.right = null;
        n.parent = null;
      }
      const ids = shuffle(Object.keys(t.nodes).map(Number));
      const out = emptyTree();
      for (const id of ids) createNode(out, t.nodes[id].key, t.nodes[id].color);
      return out;
    },
  },
  {
    id: "task-black",
    title: "Задача: чёрная высота",
    description: "Один узел перекрашен не туда",
    goal: "Найдите и исправьте нарушение чёрной высоты",
    build: () => {
      const t = fromKeys([10, 5, 15, 3, 7, 12, 18, 1, 4, 6, 8]);
      const red = Object.values(t.nodes).find(
        (n) => n.color === "red" && n.left === null,
      );
      if (red) red.color = "black";
      return t;
    },
  },
];

function insertRaw(t: Tree, key: number): Tree {
  const r = insert(t, key, false);
  return r.frames.length ? r.frames[r.frames.length - 1].tree : t;
}
