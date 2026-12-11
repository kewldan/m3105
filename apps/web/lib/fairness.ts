/**
 * «Индекс честности»: насколько баллы учебной группы отличаются от того,
 * что ей «положено», если оценивать всех одинаково.
 *
 * Модель:
 * 1. Сравниваются только выставленные столбцы. Столбец выставлен группе, если
 *    он есть в её строках и ненулевой хотя бы у трети группы; иначе это
 *    «не выставлено» (ещё не проверили или не внесли), а не «все получили 0».
 *    В сравнение идут столбцы, выставленные хотя бы трём группам.
 * 2. По каждому такому столбцу балл студента переводится в z-оценку
 *    относительно всех студентов, кому столбец выставлен. Оценка студента —
 *    среднее его z по столбцам, выставленным его группе, с весами по максимуму
 *    столбца.
 * 3. Уровень студента — та же оценка по другим предметам (кто он «вообще»).
 *    Линейная регрессия по всему курсу даёт ожидаемую оценку по этому
 *    предмету; остаток — то, что уровнем не объясняется.
 * 4. Индекс группы — средний остаток её студентов. Если группа — случайная
 *    выборка курса, средний остаток ≈ 0 ± σ/√n; Z = индекс / (σ/√n).
 *    |Z| ≥ 2 — заметно, |Z| ≥ 3 — аномалия (при ~10 группах случайно
 *    |Z| ≥ 3 почти не бывает).
 */
import type {
  GradeColumn,
  GradeEntry,
  GradeSourceSummary,
} from "@/lib/api/types";
import { mean } from "@/lib/grades";

export type FairSheet = { source: GradeSourceSummary; rows: GradeEntry[] };

/** Столбец выставлен группе: доля ненулевых не меньше этой. */
const GRADED_SHARE = 1 / 3;
/** Столбец сравним: выставлен стольким группам. */
const MIN_GROUPS = 3;
/** Поправку на уровень строим, если нашлось столько студентов. */
const MIN_MATCHED = 20;

export const NOTABLE_Z = 2;
export const ANOMALY_Z = 3;

const studentKey = (r: { name: string; group: string }) =>
  `${r.group}\u0000${r.name}`;

const value = (r: GradeEntry, key: string) => r.parts[key] ?? 0;

function sd(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

function byGroup(rows: GradeEntry[]): Map<string, GradeEntry[]> {
  const out = new Map<string, GradeEntry[]>();
  for (const r of rows) {
    const list = out.get(r.group) ?? [];
    list.push(r);
    out.set(r.group, list);
  }
  return out;
}

type ColumnStat = { column: GradeColumn; mean: number; sd: number };

type Relative = {
  groups: Map<string, GradeEntry[]>;
  /** Столбцы, выставленные группе. */
  graded: Map<string, Set<string>>;
  /** Сравнимые столбцы: выставлены ≥ MIN_GROUPS группам и не у всех равны. */
  stats: Map<string, ColumnStat>;
  /** Оценка студента по ключу; нет — не с чем сравнить. */
  scores: Map<string, number>;
};

/** Относительные оценки студентов одной таблицы, шаги 1–2 модели. */
function relative(sheet: FairSheet): Relative {
  const groups = byGroup(sheet.rows);
  const columns = sheet.source.columns;
  const graded = new Map<string, Set<string>>();
  for (const [group, rows] of groups) {
    const keys = new Set<string>();
    for (const c of columns) {
      const present = rows.filter((r) => c.key in r.parts).length;
      const nonzero = rows.filter((r) => value(r, c.key) > 0).length;
      if (present * 2 >= rows.length && nonzero >= rows.length * GRADED_SHARE) {
        keys.add(c.key);
      }
    }
    graded.set(group, keys);
  }

  const stats = new Map<string, ColumnStat>();
  for (const column of columns) {
    const values = [...groups]
      .filter(([g]) => graded.get(g)?.has(column.key))
      .flatMap(([, rows]) => rows.map((r) => value(r, column.key)));
    const inGroups = [...graded.values()].filter((s) =>
      s.has(column.key),
    ).length;
    const s = sd(values);
    if (inGroups >= MIN_GROUPS && s > 0) {
      stats.set(column.key, { column, mean: mean(values), sd: s });
    }
  }

  const weight = (s: ColumnStat) =>
    s.column.max > 0
      ? s.column.max
      : Math.max(1, ...sheet.rows.map((r) => value(r, s.column.key)));

  const scores = new Map<string, number>();
  const seen = new Set<string>();
  for (const [group, rows] of groups) {
    const cols = [...(graded.get(group) ?? [])]
      .map((k) => stats.get(k))
      .filter((s): s is ColumnStat => s != null);
    if (!cols.length) continue;
    const w = cols.reduce((sum, s) => sum + weight(s), 0);
    for (const r of rows) {
      const key = studentKey(r);
      // Тёзки в одной группе: не знаем, кто есть кто в других таблицах.
      if (seen.has(key)) {
        scores.delete(key);
        continue;
      }
      seen.add(key);
      scores.set(
        key,
        cols.reduce(
          (sum, s) =>
            sum + (weight(s) * (value(r, s.column.key) - s.mean)) / s.sd,
          0,
        ) / w,
      );
    }
  }
  return { groups, graded, stats, scores };
}

export type ColumnFairness = {
  column: GradeColumn;
  /** Средний балл группы и остальных групп, кому столбец выставлен. */
  mine: number;
  others: number;
  /** Насколько отклонение больше случайного: (mine − others) / (σ/√n). */
  z: number;
};

export type Verdict = "low" | "lowish" | "normal" | "highish" | "high";

export type GroupFairness = {
  group: string;
  count: number;
  /** Сырое отклонение: средняя z-оценка группы по выставленным столбцам. */
  raw: number;
  rawZ: number;
  /** Сырое отклонение, переведённое в баллы (≈). */
  rawPoints: number;
  /** Уровень группы по другим предметам (средняя z-оценка), если нашёлся. */
  ability: number | null;
  /** С поправкой на уровень; null — поправку построить не из чего. */
  adjusted: number | null;
  adjustedZ: number | null;
  /** Поправленное отклонение, переведённое в баллы (≈). */
  adjustedPoints: number | null;
  /** Шум: при |Z| < 2 отклонение в пределах ±noisePoints. */
  noisePoints: number;
  verdict: Verdict;
  columns: ColumnFairness[];
  /** Сравнимые столбцы, которых у группы нет: сколько в среднем у тех, кому выставили. */
  missing: { column: GradeColumn; others: number }[];
  missingPoints: number;
};

export type FairnessModel = {
  /** Группы, которые можно сравнить, по возрастанию индекса. */
  groups: GroupFairness[];
  /** Группы без единого сравнимого столбца (своя система оценивания). */
  incomparable: string[];
  /** Предметы, по которым считался уровень. */
  abilityFrom: string[];
  /** Наклон и R² регрессии оценки по предмету на уровень. */
  slope: number | null;
  r2: number | null;
  matched: number;
};

function verdictFor(z: number): Verdict {
  if (z <= -ANOMALY_Z) return "low";
  if (z <= -NOTABLE_Z) return "lowish";
  if (z >= ANOMALY_Z) return "high";
  if (z >= NOTABLE_Z) return "highish";
  return "normal";
}

/**
 * Индекс честности по таблице `sheet`; `others` — таблицы других предметов
 * для поправки на уровень студентов (рейтинг курса, одногрупповые и зачётные
 * пропускаются).
 */
export function fairness(
  sheet: FairSheet,
  others: FairSheet[] = [],
): FairnessModel {
  const rel = relative(sheet);

  // Шаг 3: уровень студента по другим предметам и регрессия.
  const usable = others.filter(
    (o) =>
      o.source.id !== sheet.source.id &&
      !o.source.combined &&
      !o.source.membersOnly &&
      // Зачёт (английский, ИСРПО) меряет посещаемость и сроки, а не уровень:
      // с ним поправка начинает зависеть от того, кому раньше поставили зачёт.
      !o.source.passFail,
  );
  const abilityParts = new Map<string, number[]>();
  const abilityFrom: string[] = [];
  for (const o of usable) {
    const r = relative(o);
    let found = 0;
    for (const [key, score] of r.scores) {
      if (!rel.scores.has(key)) continue;
      const list = abilityParts.get(key) ?? [];
      list.push(score);
      abilityParts.set(key, list);
      found++;
    }
    if (found) abilityFrom.push(o.source.title);
  }
  const ability = new Map(
    [...abilityParts].map(([k, list]) => [k, mean(list)] as const),
  );
  const pairs = [...rel.scores]
    .filter(([k]) => ability.has(k))
    .map(([k, y]) => ({ k, x: ability.get(k) ?? 0, y }));
  let slope: number | null = null;
  let intercept = 0;
  let r2: number | null = null;
  const residual = new Map<string, number>();
  if (pairs.length >= MIN_MATCHED) {
    const mx = mean(pairs.map((p) => p.x));
    const my = mean(pairs.map((p) => p.y));
    const sxx = pairs.reduce((s, p) => s + (p.x - mx) ** 2, 0);
    if (sxx > 0) {
      slope = pairs.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
      intercept = my - slope * mx;
      for (const p of pairs) {
        residual.set(p.k, p.y - (intercept + slope * p.x));
      }
      const syy = pairs.reduce((s, p) => s + (p.y - my) ** 2, 0);
      const sse = [...residual.values()].reduce((s, e) => s + e * e, 0);
      r2 = syy > 0 ? 1 - sse / syy : null;
    }
  }

  // Шаг 4: индекс группы.
  const sdRaw = sd([...rel.scores.values()]);
  const sdRes = sd([...residual.values()]);
  const groups: GroupFairness[] = [];
  const incomparable: string[] = [];
  for (const [group, rows] of rel.groups) {
    const keys = rows.map(studentKey).filter((k) => rel.scores.has(k));
    if (!keys.length) {
      incomparable.push(group);
      continue;
    }
    const n = keys.length;
    const raw = mean(keys.map((k) => rel.scores.get(k) ?? 0));
    const rawZ = sdRaw > 0 ? raw / (sdRaw / Math.sqrt(n)) : 0;

    const mineCols = [...(rel.graded.get(group) ?? [])]
      .map((k) => rel.stats.get(k))
      .filter((s): s is ColumnStat => s != null);
    // Разброс суммы по столбцам группы: переводит z-оценку в баллы.
    const pointsPerZ = mineCols.reduce((s, c) => s + c.sd, 0);
    const columns: ColumnFairness[] = mineCols.map((s) => {
      const others = [...rel.groups]
        .filter(([g]) => g !== group && rel.graded.get(g)?.has(s.column.key))
        .flatMap(([, rs]) => rs.map((r) => value(r, s.column.key)));
      const m = mean(rows.map((r) => value(r, s.column.key)));
      const o = mean(others);
      return {
        column: s.column,
        mine: m,
        others: o,
        z: (m - o) / (s.sd / Math.sqrt(rows.length)),
      };
    });
    const rawPoints = raw * pointsPerZ;

    const resKeys = keys.filter((k) => residual.has(k));
    const adjusted =
      resKeys.length >= n / 2
        ? mean(resKeys.map((k) => residual.get(k) ?? 0))
        : null;
    const adjustedZ =
      adjusted != null && sdRes > 0
        ? adjusted / (sdRes / Math.sqrt(resKeys.length))
        : null;
    const abilityKeys = keys.filter((k) => ability.has(k));

    const missing = [...rel.stats.values()]
      .filter(
        (s) =>
          !rel.graded.get(group)?.has(s.column.key) &&
          rows.some((r) => s.column.key in r.parts),
      )
      .map((s) => ({ column: s.column, others: s.mean }));

    const sdUsed = adjustedZ != null ? sdRes : sdRaw;
    groups.push({
      group,
      count: n,
      raw,
      rawZ,
      rawPoints,
      ability: abilityKeys.length
        ? mean(abilityKeys.map((k) => ability.get(k) ?? 0))
        : null,
      adjusted,
      adjustedZ,
      adjustedPoints: adjusted != null ? adjusted * pointsPerZ : null,
      noisePoints: (NOTABLE_Z * sdUsed * pointsPerZ) / Math.sqrt(n),
      verdict: verdictFor(adjustedZ ?? rawZ),
      columns,
      missing,
      missingPoints: missing.reduce((s, m) => s + m.others, 0),
    });
  }
  groups.sort(
    (a, b) =>
      (a.adjustedPoints ?? a.rawPoints) - (b.adjustedPoints ?? b.rawPoints) ||
      a.group.localeCompare(b.group, "ru"),
  );
  incomparable.sort((a, b) => a.localeCompare(b, "ru"));
  return {
    groups,
    incomparable,
    abilityFrom,
    slope,
    r2,
    matched: pairs.length,
  };
}

/** Индекс в баллах, которым группа показывается: с поправкой, если она есть. */
export function indexPoints(g: GroupFairness): number {
  return g.adjustedPoints ?? g.rawPoints;
}

export function indexZ(g: GroupFairness): number {
  return g.adjustedZ ?? g.rawZ;
}

/** Двусторонняя вероятность получить |Z| не меньше этого случайно. */
export function pValue(z: number): number {
  // erfc по Абрамовицу–Стигану 7.1.26, точность ~1e-7: для подписи хватает.
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return Math.min(1, poly * Math.exp(-x * x));
}
