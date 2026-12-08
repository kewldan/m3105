"use client";

import { ChevronDownIcon, ScaleIcon } from "lucide-react";
import { useMemo, useState } from "react";

import type { Sheet } from "@/components/site/grades/compare-dialog";
import { GroupBadge } from "@/components/site/group-badge";
import { Spinner } from "@/components/ui/spinner";
import type { GradesResponse } from "@/lib/api/types";
import {
  type FairSheet,
  fairness,
  type GroupFairness,
  indexPoints,
  indexZ,
  pValue,
  type Verdict,
} from "@/lib/fairness";
import { plural } from "@/lib/format";
import { fmtDelta, fmtScore } from "@/lib/grades";
import { cn } from "@/lib/utils";

const VERDICT: Record<Verdict, { label: string; tone: string; bar: string }> = {
  low: {
    label: "сильно ниже",
    tone: "bg-red-500/15 text-red-700 dark:text-red-300",
    bar: "bg-red-500",
  },
  lowish: {
    label: "ниже нормы",
    tone: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    bar: "bg-orange-500",
  },
  normal: {
    label: "в норме",
    tone: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground/40",
  },
  highish: {
    label: "выше нормы",
    tone: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
    bar: "bg-teal-500",
  },
  high: {
    label: "сильно выше",
    tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    bar: "bg-emerald-500",
  },
};

/** «реже чем раз из 400»: вероятность случайно получить такое отклонение. */
function rarity(z: number): string {
  const p = pValue(z);
  if (p > 0.2) return "такое бывает и случайно";
  const n = 1 / p;
  const round =
    n < 20 ? Math.round(n) : n < 1000 ? Math.round(n / 10) * 10 : 1000;
  return n >= 1000
    ? "случайно — реже, чем раз из 1000"
    : `случайно — примерно раз из ${round}`;
}

/** «−1,3 балла», «+2 балла», «0 баллов». */
function points(v: number): string {
  const r = Math.round(Math.abs(v) * 100) / 100;
  const word = Number.isInteger(r)
    ? plural(r, "балл", "балла", "баллов")
    : "балла";
  return `${fmtDelta(v)} ${word}`;
}

/** Z с одним знаком после запятой и настоящим минусом. */
function fmtZ(z: number): string {
  return fmtDelta(Math.round(z * 10) / 10);
}

function GroupRow({
  g,
  scale,
  mine,
  adjustedBy,
}: {
  g: GroupFairness;
  /** Полуширина шкалы в баллах. */
  scale: number;
  mine: boolean;
  adjustedBy: string;
}) {
  const [open, setOpen] = useState(false);
  const v = VERDICT[g.verdict];
  const value = indexPoints(g);
  const z = indexZ(g);
  const pos = (x: number) =>
    50 + (Math.max(-scale, Math.min(scale, x)) / scale) * 50;
  const expected =
    g.adjustedPoints != null ? g.rawPoints - g.adjustedPoints : null;
  return (
    <li className={cn(mine && "bg-primary/5")}>
      <button
        type="button"
        className="grid w-full grid-cols-[minmax(0,1fr)_auto_3.5rem] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 sm:grid-cols-[11rem_minmax(0,1fr)_3.5rem_9.5rem] sm:px-4"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span
          className={cn(
            "order-1 flex min-w-0 items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap sm:order-none",
            mine && "font-medium",
          )}
        >
          <GroupBadge group={g.group} />
          <span className="truncate">{g.group}</span>
        </span>
        <span
          className="relative order-last col-span-full block h-5 sm:order-none sm:col-span-1"
          role="img"
          aria-label={`${g.group}: ${points(value)} от ожидаемого, ${v.label}`}
        >
          <span
            className="absolute inset-y-1 rounded-sm bg-muted"
            style={{
              left: `${pos(-g.noisePoints)}%`,
              right: `${100 - pos(g.noisePoints)}%`,
            }}
          />
          <span className="absolute inset-y-0 left-1/2 border-l border-foreground/25" />
          <span
            className={cn(
              "absolute inset-y-1.5 rounded-sm transition-[left,right] duration-500",
              v.bar,
            )}
            style={
              value < 0
                ? { left: `${pos(value)}%`, right: "50%" }
                : { left: "50%", right: `${100 - pos(value)}%` }
            }
          />
        </span>
        <span className="order-3 text-right text-sm font-semibold tabular-nums sm:order-none">
          {fmtDelta(value)}
        </span>
        <span className="order-2 flex items-center justify-between gap-2 sm:order-none">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              v.tone,
            )}
          >
            {v.label}
          </span>
          <ChevronDownIcon
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </span>
      </button>
      {open ? (
        <div className="space-y-3 px-4 pb-4 text-sm">
          <p className="text-pretty text-muted-foreground">
            {expected != null ? (
              <>
                По другим предметам ({adjustedBy}) группа{" "}
                {Math.abs(expected) < 1
                  ? "на уровне курса, поэтому ожидали средний результат"
                  : expected > 0
                    ? `сильнее средней: ожидали ${points(expected)} от среднего`
                    : `слабее средней: ожидали ${points(expected)} от среднего`}
                , по факту {points(g.rawPoints)}. Разница —{" "}
                <span className="font-medium text-foreground">
                  {points(value)}
                </span>
                .{" "}
              </>
            ) : (
              <>
                Без поправки на уровень: студентов группы не нашлось в других
                предметах. По выставленным столбцам —{" "}
                <span className="font-medium text-foreground">
                  {points(value)}
                </span>{" "}
                от среднего.{" "}
              </>
            )}
            Шум для группы из {g.count} человек — ±{fmtScore(g.noisePoints)}{" "}
            (серая полоса); Z = {fmtZ(z)}, {rarity(z)}.
          </p>
          {g.columns.length ? (
            <table className="w-full text-xs tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 text-left font-normal">Столбец</th>
                  <th className="py-1 text-right font-normal">У группы</th>
                  <th className="py-1 text-right font-normal">У остальных</th>
                  <th className="py-1 text-right font-normal">Разница</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {g.columns.map((c) => (
                  <tr key={c.column.key}>
                    <td className="py-1">{c.column.label}</td>
                    <td className="py-1 text-right">{fmtScore(c.mine)}</td>
                    <td className="py-1 text-right">{fmtScore(c.others)}</td>
                    <td
                      className={cn(
                        "py-1 text-right",
                        c.z <= -2 &&
                          "font-medium text-red-600 dark:text-red-400",
                        c.z >= 2 &&
                          "font-medium text-emerald-600 dark:text-emerald-400",
                      )}
                      title={`Z = ${fmtZ(c.z)}`}
                    >
                      {fmtDelta(c.mine - c.others)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {g.missing.length ? (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-pretty text-amber-800 dark:text-amber-200">
              Не выставлено:{" "}
              {g.missing
                .map(
                  (m) => `${m.column.label} (у других ≈${fmtScore(m.others)})`,
                )
                .join(", ")}
              . В индекс не входит: это пустые ячейки, а не низкие оценки. Пока
              их не заполнят, итог группы в среднем ниже на ≈
              {fmtScore(g.missingPoints)}.
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * «Честность»: группы по отклонению от ожидаемого балла с поправкой на
 * уровень студентов по другим предметам. Модель — в `lib/fairness.ts`.
 */
export function FairnessBoard({
  data,
  sheets,
  myGroup,
}: {
  data: GradesResponse;
  /** Другие таблицы: грузятся при открытии вкладки. */
  sheets: Record<number, Sheet>;
  myGroup: string;
}) {
  const others = useMemo(
    () =>
      Object.values(sheets).flatMap((s): FairSheet[] =>
        typeof s === "object" && s.source
          ? [{ source: s.source, rows: s.rows }]
          : [],
      ),
    [sheets],
  );
  const loading = Object.values(sheets).some((s) => s === "loading");
  const model = useMemo(
    () =>
      data.source
        ? fairness({ source: data.source, rows: data.rows }, others)
        : null,
    [data, others],
  );
  if (!model) return null;

  const scale = Math.max(
    1,
    ...model.groups.flatMap((g) => [Math.abs(indexPoints(g)), g.noisePoints]),
  );
  const low = model.groups.filter(
    (g) => g.verdict === "low" || g.verdict === "lowish",
  );
  const high = model.groups.filter(
    (g) => g.verdict === "high" || g.verdict === "highish",
  );
  const adjustedBy = model.abilityFrom.join(", ");
  const anyMissing = model.groups.some((g) => g.missing.length);

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <ScaleIcon className="size-4 text-muted-foreground" aria-hidden />
          Индекс честности
          {loading ? <Spinner className="size-3.5" /> : null}
        </h3>
        <p className="text-sm text-pretty text-muted-foreground">
          Насколько группа получила больше или меньше, чем «положено»: средний
          студент группы против среднего студента курса на тех же выставленных
          столбцах
          {model.slope != null
            ? `, с поправкой на то, как эти же студенты учатся по другим предметам (${adjustedBy})`
            : loading
              ? " (поправка на уровень по другим предметам загружается)"
              : ""}
          . Серая полоса — разброс, который бывает у группы такого размера
          просто случайно; полоса за её краем — повод присмотреться.
        </p>
        <p className="text-sm text-pretty">
          {low.length || high.length ? (
            <>
              {low.length ? (
                <>
                  Ниже ожидаемого:{" "}
                  <span className="font-medium">
                    {low.map((g) => g.group).join(", ")}
                  </span>
                  .{" "}
                </>
              ) : null}
              {high.length ? (
                <>
                  Выше ожидаемого:{" "}
                  <span className="font-medium">
                    {high.map((g) => g.group).join(", ")}
                  </span>
                  .
                </>
              ) : null}
            </>
          ) : (
            "Все группы в пределах случайного разброса."
          )}
        </p>
      </section>

      <ol className="divide-y overflow-hidden rounded-xl border bg-card">
        {model.groups.map((g) => (
          <GroupRow
            key={g.group}
            g={g}
            scale={scale * 1.1}
            mine={g.group === myGroup}
            adjustedBy={adjustedBy}
          />
        ))}
      </ol>

      {model.incomparable.length ? (
        <p className="text-xs text-pretty text-muted-foreground">
          {model.incomparable.join(", ")}: в таблице свои столбцы, сравнить не с
          чем.
        </p>
      ) : null}

      <details className="group rounded-xl border bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer list-none font-medium marker:hidden">
          <span className="flex items-center justify-between gap-2">
            Как считается
            <ChevronDownIcon
              className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </span>
        </summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-pretty text-muted-foreground">
          <li>
            Берутся только выставленные столбцы: столбец выставлен группе, если
            баллы в нём есть хотя бы у трети группы. Пустой столбец — это «ещё
            не проверили или не внесли», а не «всем ноль»
            {anyMissing ? ", такие показаны отдельно" : ""}. Сравниваются
            столбцы, выставленные хотя бы трём группам.
          </li>
          <li>
            Балл в каждом столбце переводится в стандартные отклонения от
            среднего по курсу, затем усредняется с весом по максимуму столбца —
            так ДЗ на 10 и экзамен на 40 не весят одинаково.
          </li>
          <li>
            {model.slope != null ? (
              <>
                Уровень студента — тот же показатель по другим предметам (
                {adjustedBy}; зачётные не берутся: там баллы — скорее
                посещаемость и сроки). Линейная регрессия по {model.matched}{" "}
                {plural(model.matched, "студенту", "студентам", "студентам")}{" "}
                предсказывает ожидаемый балл; уровень объясняет{" "}
                {Math.round((model.r2 ?? 0) * 100)}% разброса. Индекс — средняя
                разница «получил − ожидали» по группе.
              </>
            ) : (
              <>
                Поправка на уровень студентов по другим предметам появится,
                когда загрузятся их таблицы; пока индекс — просто отклонение
                группы от среднего.
              </>
            )}
          </li>
          <li>
            Если бы группы были случайными выборками курса, средняя разница была
            бы около нуля с разбросом σ/√n. Z — во сколько раз отклонение больше
            этого разброса: от 2 — ниже или выше нормы, от 3 — аномалия (среди
            десятка групп случайно почти не встречается).
          </li>
        </ol>
        <p className="mt-3 text-xs text-pretty text-muted-foreground">
          Это статистика, а не приговор практику: группы не совсем случайны
          (расписание, кто с кем пришёл), часть столбцов могут проверять позже,
          а баллы промежуточные. Индекс говорит, где отклонение больше
          случайного, но не почему.
        </p>
      </details>
    </div>
  );
}
