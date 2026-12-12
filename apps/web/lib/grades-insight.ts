import type {
  GradeColumn,
  GradeEntry,
  GradeSourceSummary,
} from "@/lib/api/types";
import { plural } from "@/lib/format";
import {
  fmtCount,
  fmtScore,
  median,
  SMALL_GAP,
  STANDING_MIN_POOL,
  type Standing,
  type StandingTier,
  sharePercent,
  standing,
  toNextLetter,
} from "@/lib/grades";

/**
 * «Разбор» on the grades page: a verdict written like a short note, with
 * what to pass next. The text is assembled from templates; the variant of
 * every sentence is picked by a seed from the student's own scores, so the
 * wording holds still between visits and changes only when the scores do.
 */

export type TipKind = "theory" | "pending" | "missing" | "next" | "weak";

export type Tip = {
  kind: TipKind;
  /** What to do, short: «Теормин по Лабе 3». */
  label: string;
  /** Points it is likely to bring. */
  gain: number;
  /** Why, in a few words; may hold **bold**. */
  note: string;
};

export type Insight = {
  /** Changes only with the student's own scores. */
  signature: string;
  tier: StandingTier;
  title: string;
  advice: string;
  /** «Thinking» lines shown before the text is «written». */
  thinking: string[];
  /** Paragraphs with **bold** marks. */
  paragraphs: string[];
  tipsIntro: string | null;
  tips: Tip[];
  closing: string | null;
  course: Standing;
};

// ── seed ───────────────────────────────────────────────────────────────────

/** FNV-1a, enough to tell one set of scores from another. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small seeded generator, the same seed — the same text. */
function generator(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(variants: readonly T[]): T =>
    variants[Math.floor(next() * variants.length)];
  /** Picks for a list of similar lines: no variant twice until all are used. */
  const deck = <T>(variants: readonly T[]) => {
    let left: T[] = [];
    return (): T => {
      if (left.length === 0) left = [...variants];
      return left.splice(Math.floor(next() * left.length), 1)[0];
    };
  };
  return Object.assign(pick, { deck });
}

/** Everything of the student's own that the text depends on. */
function signatureOf(sourceId: number, me: GradeEntry): string {
  const parts = Object.entries(me.parts ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v ?? ""}`)
    .join(",");
  const pending = Object.entries(me.pending ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(",");
  const labs = Object.entries(me.labs ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, l]) => `${k}=${l.status}:${l.plus ?? 0}:${l.minus ?? 0}`)
    .join(",");
  return hash(`${sourceId}|${me.total}|${parts}|${pending}|${labs}`).toString(
    36,
  );
}

// ── words ──────────────────────────────────────────────────────────────────

const people = (n: number) =>
  `${n} ${plural(n, "человек", "человека", "человек")}`;
const pts = (n: number) => fmtCount(n, "балл", "балла", "баллов");
const b = (s: string | number) => `**${s}**`;

// ── tips ───────────────────────────────────────────────────────────────────

/** Columns as the student thinks of them: «КР, задача 3a» are one КР. */
type Unit = { label: string; keys: string[]; max: number; lab: boolean };

function unitsOf(columns: GradeColumn[]): Unit[] {
  const prefix = (c: GradeColumn) => /^(.+?),\s/.exec(c.label)?.[1];
  const count = new Map<string, number>();
  for (const c of columns) {
    const p = prefix(c);
    if (p) count.set(p, (count.get(p) ?? 0) + 1);
  }
  const out: Unit[] = [];
  const merged = new Map<string, Unit>();
  for (const c of columns) {
    const p = prefix(c);
    if (p && (count.get(p) ?? 0) > 1) {
      const u = merged.get(p);
      if (u) {
        u.keys.push(c.key);
        u.max += c.max;
        continue;
      }
      const unit = { label: p, keys: [c.key], max: c.max, lab: false };
      merged.set(p, unit);
      out.push(unit);
      continue;
    }
    out.push({
      label: c.label,
      keys: [c.key],
      max: c.max,
      lab: /^(лаба|лр|lab)/i.test(c.label),
    });
  }
  return out;
}

/** The unit's points in a row; undefined when the row has none of it. */
function unitValue(row: GradeEntry, u: Unit): number | undefined {
  if (!u.keys.some((k) => k in (row.parts ?? {}))) return undefined;
  return u.keys.reduce((sum, k) => sum + (row.parts?.[k] ?? 0), 0);
}

function tipsFor(
  me: GradeEntry,
  others: GradeEntry[],
  source: GradeSourceSummary,
  of: string,
  pick: ReturnType<typeof generator>,
): Tip[] {
  const minGain = source.maxTotal * 0.01;
  const label = new Map(source.columns.map((c) => [c.key, c.label]));
  const pool = others.filter((r) => r.total > 0);
  const handled = new Set<string>();
  const theory: Tip[] = [];
  const pending: Tip[] = [];
  const theoryNote = pick.deck([
    "лаба уже принята — баллы ждут только теормина",
    "без теормина принятая лаба даёт ноль",
    "это зачёт, пересдавать можно сколько угодно",
    "самые быстрые баллы: работа уже сделана",
  ]);
  const pendingNote = pick.deck([
    "работа проверена, осталось защитить",
    "балл уже стоит на вкладке задания — до защиты его не засчитали",
    "проверено, но в итог пока не входит",
  ]);
  const missingNote = pick.deck([
    (pct: string) => `есть у ${b(pct)} ${of}, у вас пусто`,
    (pct: string, lab: boolean) =>
      `${lab ? "сдали" : "закрыли"} уже ${b(pct)} ${of}`,
    (pct: string, lab: boolean) =>
      `большинство это уже ${lab ? "сдало" : "закрыло"}: ${b(pct)}`,
    (pct: string) => `у ${b(pct)} ${of} тут уже баллы`,
  ]);
  const weakNote = pick.deck([
    (mine: number, typical: number, max: number) =>
      `у вас ${b(fmtScore(mine))}${max ? ` из ${fmtScore(max)}` : ""}, обычно — ${b(fmtScore(typical))}`,
    (mine: number, typical: number) =>
      `здесь вы теряете: медиана ${b(fmtScore(typical))}, у вас ${fmtScore(mine)}`,
    (mine: number, typical: number) =>
      `слабое место: ${fmtScore(mine)} против обычных ${b(fmtScore(typical))}`,
  ]);

  for (const [key, lab] of Object.entries(me.labs ?? {})) {
    if (lab.status !== "accepted") continue;
    handled.add(key);
    const name = label.get(key) ?? key;
    const gain =
      lab.potential ?? source.columns.find((c) => c.key === key)?.max ?? 0;
    theory.push({
      kind: "theory",
      label: `Теормин по «${name}»`,
      gain,
      note: theoryNote(),
    });
  }
  for (const [key, points] of Object.entries(me.pending ?? {})) {
    const gain = points - (me.parts?.[key] ?? 0);
    if (gain <= 0) continue;
    handled.add(key);
    pending.push({
      kind: "pending",
      label: `Защитить «${label.get(key) ?? key}»`,
      gain,
      note: pendingNote(),
    });
  }

  const missing: (Tip & { share: number })[] = [];
  const weak: Tip[] = [];
  let next: Tip | null = null;
  for (const u of unitsOf(source.columns)) {
    if (u.keys.some((k) => handled.has(k))) continue;
    // Балл из БАРС — по другой шкале, с таблицей остальных его не сравнить.
    if (!source.combined && u.keys.some((k) => me.bars?.[k] !== undefined))
      continue;
    const mine = unitValue(me, u);
    if (mine === undefined) continue;
    const values = pool
      .map((r) => unitValue(r, u))
      .filter((v): v is number => v !== undefined);
    if (values.length < STANDING_MIN_POOL) continue;
    const done = values.filter((v) => v > 0);
    const share = done.length / values.length;
    const typical = median(done);
    if (typical < minGain) continue;
    const pct = `${sharePercent(done.length, values.length)}%`;
    if (mine <= 0) {
      if (share >= 0.5) {
        missing.push({
          kind: "missing",
          label: u.label,
          gain: typical,
          share,
          note: missingNote()(pct, u.lab),
        });
      } else if (!next && share >= 0.15) {
        next = {
          kind: "next",
          label: u.label,
          gain: typical,
          note: pick([
            `следующий шаг: уже ${u.lab ? "сдали" : "закрыли"} ${b(pct)} ${of}`,
            `${b(pct)} ${of} уже здесь — можно успеть в первой волне`,
            `пока ${u.lab ? "сдали" : "закрыли"} только ${b(pct)} — хороший момент`,
          ]),
        };
      }
      continue;
    }
    const scale = u.max > 0 ? u.max : typical;
    const gap = typical - mine;
    if (share >= 0.5 && gap >= Math.max(minGain, scale * 0.25)) {
      weak.push({
        kind: "weak",
        label: u.label,
        gain: gap,
        note: weakNote()(mine, typical, u.max),
      });
    }
  }
  missing.sort((x, y) => y.gain * y.share - x.gain * x.share);
  weak.sort((x, y) => y.gain - x.gain);
  return [...theory, ...pending, ...missing, ...(next ? [next] : []), ...weak]
    .slice(0, 3)
    .map(({ kind, label, gain, note }) => ({ kind, label, gain, note }));
}

// ── text ───────────────────────────────────────────────────────────────────

const TITLES: Record<StandingTier, readonly string[]> = {
  top: [
    "Вы в числе лучших",
    "Сильный результат",
    "Верхушка рейтинга",
    "Вы задаёте планку",
  ],
  ahead: [
    "Выше большинства",
    "Уверенно выше середины",
    "Хороший запас",
    "Лучше большинства",
  ],
  middle: [
    "Как большинство",
    "В общей массе",
    "Ровно посередине",
    "В середине рейтинга",
  ],
  behind: ["Отстаёте от большинства", "Ниже середины", "Пора догонять"],
  far: [
    "Сильно отстаёте",
    "Заметно позади",
    "Нужно догонять",
    "Тревожный звоночек",
  ],
};

const ADVICE: Record<StandingTier, readonly string[]> = {
  top: ["можно выдохнуть", "держите планку", "всё под контролем"],
  ahead: ["держите темп", "не сбавляйте", "хороший ход"],
  middle: ["можно подтянуть", "есть куда расти", "рывок — и вы выше"],
  behind: ["стоит ботать", "пора подтянуть", "время нагнать"],
  far: ["пора ботать", "срочно догонять", "начните сегодня"],
};

/** How the text calls the list the student is compared with. */
const LISTS = {
  course: { of: "курса", where: "на курсе", whole: "курс", by: "по курсу" },
  stream: { of: "потока", where: "в потоке", whole: "поток", by: "по потоку" },
  picked: { of: "списка", where: "в списке", whole: "список", by: "по списку" },
} as const;

/** The whole course, one stream of it, or a list cut by other filters. */
export type ListKind = keyof typeof LISTS;

export function buildInsight({
  me,
  course,
  group,
  source,
  grouped,
  list,
}: {
  me: GradeEntry;
  /** Every row of the sheet, me included. */
  course: GradeEntry[];
  /** My study group, me included; empty without one. */
  group: GradeEntry[];
  source: GradeSourceSummary;
  /** False for one group's sheet: the course is the sheet. */
  grouped: boolean;
  /** What `course` holds once the course rating is filtered. */
  list: ListKind;
}): Insight | null {
  const max = source.maxTotal;
  const others = course.filter((r) => !r.me);
  const s = standing(
    me.total,
    others.map((r) => r.total),
    max,
  );
  if (!s) return null;
  const g = grouped
    ? standing(
        me.total,
        group.filter((r) => !r.me).map((r) => r.total),
        max,
      )
    : null;

  const signature = signatureOf(source.id, me);
  const pick = generator(hash(signature));
  const { whole, by } = LISTS[list];
  const of = grouped ? LISTS[list].of : "таблицы";
  const where = grouped ? LISTS[list].where : "в таблице";

  const mine = me.total;
  const pct = (n: number) => `${sharePercent(n, s.pool)}%`;
  const toMedian = Math.max(0, s.median - mine);
  const easy = toMedian <= max * SMALL_GAP;
  const top = s.above === 0;

  const title = top
    ? pick(["Выше — никого", "Лучший результат", "Вершина рейтинга"])
    : s.tier === "behind" && easy
      ? pick(["Чуть ниже середины", "Есть что догнать", "Немного не хватает"])
      : pick(TITLES[s.tier]);
  const advice = pick(ADVICE[s.tier]);

  const thinking = [
    pick([
      `Сравниваю с ${people(s.pool)} ${of}…`,
      `Смотрю на ${people(s.pool)} ${of} с баллами…`,
      `Раскладываю ${of} по баллам…`,
    ]),
    pick([
      "Ищу, где лежат недобранные баллы…",
      "Перебираю столбцы таблицы…",
      "Сверяю ваши работы с остальными…",
    ]),
    pick(["Считаю разрыв до середины…", "Собираю разбор…", "Почти готово…"]),
  ];

  // Первый абзац: где вы.
  const position: Record<StandingTier, readonly (() => string)[]> = {
    top: top
      ? [
          () =>
            `Выше вас нет никого ${where} — вы задаёте планку для ${b(people(s.pool))}.`,
          () =>
            `Это лучший результат ${where}: остальные ${people(s.pool)} позади или рядом.`,
          () =>
            `Больше вас не набрал никто из ${b(people(s.pool))} ${of}. Сейчас рейтинг меряется по вам.`,
        ]
      : [
          () =>
            `Больше вас набрали только ${b(pct(s.above))} ${of} — ${people(s.above)}. На этом уровне рейтинг уже не тянет вниз.`,
          () =>
            `Из ${people(s.pool)} ${of} обогнать вас смогли лишь ${b(s.above)}. Позади — ${b(pct(s.below))}.`,
          () =>
            `Результат выше, чем у ${b(pct(s.below))} ${of}. Впереди — горстка: ${people(s.above)}.`,
          () =>
            `Вы в верхних ${b(pct(s.above + 1))} ${of}: позади ${people(s.below)}.`,
        ],
    ahead: [
      () =>
        `Вы обогнали ${b(pct(s.below))} ${of}: позади ${people(s.below)}, впереди — ${s.above}.`,
      () =>
        `Позади вас ${b(people(s.below))} — это ${pct(s.below)} ${of}. Основная масса уже за спиной.`,
      () =>
        `Ваш результат лучше, чем у ${b(pct(s.below))} ${of}, и середину вы прошли с запасом в ${b(pts(Math.max(0, mine - s.median)))}.`,
      () =>
        `Большинство уже позади: ${b(pct(s.below))} ${of} набрали меньше вас.`,
    ],
    middle: [
      () =>
        `Вы в самой плотной части рейтинга: примерно столько же у ${b(pct(s.level))} ${of}, впереди ${pct(s.above)}, позади ${pct(s.below)}.`,
      () =>
        `Рядом с вами ${b(people(s.level))} почти с тем же баллом. Впереди ${pct(s.above)} ${of}, позади — ${pct(s.below)}.`,
      () =>
        `Позади ${b(pct(s.below))} ${of}, впереди ${b(pct(s.above))}. Всё решит следующая работа.`,
      () =>
        `Вы не отстаёте, но и не выделяетесь: на вашем уровне ${b(pct(s.level))} ${of}, впереди — ${pct(s.above)}.`,
    ],
    behind: [
      () =>
        `Больше вас набрали ${b(pct(s.above))} ${of}. До середины — ${b(pts(toMedian))}, ${easy ? "это вполне догоняемо" : "это уже ощутимо"}.`,
      () =>
        `Впереди ${b(people(s.above))} из ${s.pool}. Чтобы выйти на середину, нужно ${b(pts(toMedian))}.`,
      () =>
        `Медиана ${of} — ${fmtScore(s.median)}, у вас ${fmtScore(mine)}. Разница — ${b(pts(toMedian))}.`,
      () =>
        easy
          ? `${pct(s.above)} ${of} сейчас впереди. Хорошая новость: до середины всего ${b(pts(toMedian))}.`
          : `${pct(s.above)} ${of} сейчас впереди, и разрыв с серединой — ${b(pts(toMedian))}. Сам он не закроется.`,
    ],
    far:
      mine <= 0
        ? [
            () =>
              `Пока ни одного балла, а у ${b(people(s.pool))} ${of} они уже есть. Медиана — ${fmtScore(s.median)}.`,
            () =>
              `Ноль при медиане ${b(fmtScore(s.median))}: таблица ещё не видела ваших работ.`,
            () =>
              `У вас пусто, а у ${b(people(s.pool))} ${of} уже что-то есть. До середины — ${b(pts(s.median))}.`,
          ]
        : [
            () =>
              `Позади вас только ${b(pct(s.below))} ${of}, впереди — ${pct(s.above)}. До середины ${b(pts(toMedian))}.`,
            () =>
              `Большинство ушло вперёд: у ${b(pct(s.above))} ${of} баллов больше. Медиана — ${fmtScore(s.median)}, у вас ${fmtScore(mine)}.`,
            () =>
              `Разрыв с серединой — ${b(pts(toMedian))}. Это много, но он закрывается работами, а не временем.`,
          ],
  };
  const paragraphs = [pick(position[s.tier])()];

  // Второй абзац: ближайшие ступеньки.
  const steps: string[] = [];
  if (!source.combined) {
    const next = toNextLetter(mine, max, source.passFail);
    // До оценки в середине семестра далеко почти всем: только когда близко.
    if (next && next.points <= max * 0.15) {
      const x = b(pts(next.points));
      steps.push(
        source.passFail
          ? pick([
              `До зачёта — ${x}.`,
              `Зачёт начинается через ${x}.`,
              `Ещё ${x} — и зачёт ваш.`,
            ])
          : pick([
              `До ${next.letter} не хватает ${x}.`,
              `Ещё ${x} — и это уже ${next.letter}.`,
              `${next.letter} начинается через ${x}.`,
            ]),
      );
    } else if (!next) {
      steps.push(
        source.passFail
          ? pick(["Зачёт уже набран.", "Зачёт в кармане."])
          : pick([
              "A уже ваша — дальше только удержать.",
              "Это уже A, планка взята.",
            ]),
      );
    }
  }
  const ahead = others
    .filter((r) => r.total > mine)
    .reduce<number | null>(
      (m, r) => (m == null || r.total < m ? r.total : m),
      null,
    );
  const toNext = ahead == null ? 0 : ahead - mine;
  if (ahead != null && toNext <= max * 0.01) {
    const x = b(pts(toNext));
    steps.push(
      pick([
        `Следующее место ${where} — всего ${x}.`,
        `Чтобы обогнать соседа сверху, хватит ${x}.`,
        `Ближайший человек впереди — в ${x} от вас.`,
      ]),
    );
  } else if (
    (s.tier === "middle" || s.tier === "ahead") &&
    s.upper > mine + max * 0.025
  ) {
    const x = b(pts(s.upper - mine));
    steps.push(
      pick([
        `В верхнюю четверть — ещё ${x}.`,
        `До верхней четверти ${of} — ${x}.`,
        `Верхняя четверть начинается через ${x}.`,
      ]),
    );
  }
  if (steps.length) paragraphs.push(steps.join(" "));

  // Группа и курс говорят разное.
  if (g) {
    const groupAbove = g.above / g.pool;
    if (groupAbove <= 0.3 && (s.tier === "behind" || s.tier === "far")) {
      paragraphs.push(
        pick([
          `В группе вы среди сильных, но ${whole} в целом ушёл вперёд — ориентируйтесь на него.`,
          `По группе всё выглядит неплохо, но это заслуга группы: ${whole} набрал больше.`,
          `Внутри группы вы в верхней части, а вот ${where} — пока ниже середины.`,
        ]),
      );
    } else if (groupAbove >= 0.5 && (s.tier === "top" || s.tier === "ahead")) {
      paragraphs.push(
        pick([
          `В группе многие выше, но это группа сильная — ${where} у вас всё хорошо.`,
          `Не смотрите на место в группе: она сильнее ${of}, а ${by} вы выше большинства.`,
          `Место в группе скромнее, чем ${where}: просто вокруг вас сильные люди.`,
        ]),
      );
    }
  }

  // Балл взят из БАРС: по столбцам таблицы не видно, что сдано, и советы
  // досдать уже принятое только запутают.
  const blind =
    !source.combined && !!me.bars && Object.keys(me.parts ?? {}).length === 0;
  const tips = blind ? [] : tipsFor(me, others, source, of, pick);
  const below = s.tier === "behind" || s.tier === "far";
  const tipsIntro = tips.length
    ? pick(
        below
          ? [
              "С чего начать:",
              "Где лежат ближайшие баллы:",
              "Что даст больше всего:",
              "Догонять проще всего здесь:",
            ]
          : [
              "Что ещё можно забрать:",
              "Где лежат ближайшие баллы:",
              "Чтобы подняться выше:",
              "Свободные баллы:",
            ],
      )
    : null;
  const closing = blind
    ? "Балл посчитан по БАРС, а какие работы сданы, в таблице не видно."
    : tips.length
      ? null
      : below
        ? pick([
            "Явных хвостов не видно — баллы добираются на следующих работах.",
            "Долгов по таблице нет: рывок нужен на ближайших работах.",
          ])
        : pick([
            "Хвостов не видно — так держать.",
            "Все текущие работы закрыты, придраться не к чему.",
            "Долгов нет — просто продолжайте в том же духе.",
          ]);

  return {
    signature,
    tier: s.tier,
    title,
    advice,
    thinking,
    paragraphs,
    tipsIntro,
    tips,
    closing,
    course: s,
  };
}
