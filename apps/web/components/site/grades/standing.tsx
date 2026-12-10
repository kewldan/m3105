import {
  CrownIcon,
  type LucideIcon,
  SirenIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";

import type { GradeSourceSummary } from "@/lib/api/types";
import { plural } from "@/lib/format";
import {
  fmtCount,
  fmtScore,
  type Standing as StandingData,
  type StandingTier,
  sharePercent,
} from "@/lib/grades";
import { subjectColor } from "@/lib/subject-colors";
import { cn } from "@/lib/utils";

const TIERS: Record<
  StandingTier,
  { title: string; advice: string; icon: LucideIcon; tone: string }
> = {
  top: {
    title: "Вы в числе лучших",
    advice: "можно выдохнуть",
    icon: CrownIcon,
    tone: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  ahead: {
    title: "Выше большинства",
    advice: "держите темп",
    icon: TrendingUpIcon,
    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  middle: {
    title: "Как большинство",
    advice: "можно подтянуть",
    icon: UsersIcon,
    tone: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  },
  behind: {
    title: "Отстаёте от большинства",
    advice: "стоит ботать",
    icon: TrendingDownIcon,
    tone: "bg-orange-500/12 text-orange-700 dark:text-orange-300",
  },
  far: {
    title: "Сильно отстаёте",
    advice: "пора ботать",
    icon: SirenIcon,
    tone: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  },
};

/** «12 баллов (≈ одна лаба)»: a gap in points and, if known, in labs. */
function gap(points: number, labMax: number | null): string {
  const text = fmtCount(points, "балл", "балла", "баллов");
  if (!labMax) return text;
  const labs = points / labMax;
  if (labs < 0.75) return `${text} — меньше одной лабы`;
  const n = Math.round(labs);
  const word =
    n === 1 ? "одна лаба" : `${n} ${plural(n, "лаба", "лабы", "лаб")}`;
  return `${text}, это примерно ${word}`;
}

function explain(
  mine: number,
  s: StandingData,
  of: string,
  labMax: number | null,
): string {
  const pct = (n: number) => `${sharePercent(n, s.pool)}%`;
  switch (s.tier) {
    case "top":
      return s.above === 0
        ? "Больше вас не набрал никто. Ради рейтинга ботать незачем — просто не сбавляйте."
        : `Больше вас набрали только ${pct(s.above)} ${of}. Ради рейтинга ботать незачем — просто не сбавляйте.`;
    case "ahead":
      return `Вы обогнали ${pct(s.below)} ${of}${
        s.upper > mine
          ? `, до верхней четверти — ${gap(s.upper - mine, labMax)}`
          : ""
      }. Запас есть, но расслабляться рано.`;
    case "middle":
      return `Вы в общей массе: на вашем уровне ${pct(s.level)} ${of}, впереди ${pct(s.above)}.${
        s.upper > mine
          ? ` В верхнюю четверть — ещё ${gap(s.upper - mine, labMax)}.`
          : ""
      }`;
    case "behind":
      return `Больше вас набрали ${pct(s.above)} ${of}. До середины — ${gap(Math.max(0, s.median - mine), labMax)}: догнать реально.`;
    case "far":
      if (mine <= 0) {
        return `Пока ни одного балла, а у ${s.pool} ${plural(s.pool, "человека", "человек", "человек")} ${of} они уже есть. До середины — ${gap(s.median, labMax)}, и чем раньше начать, тем проще.`;
      }
      return `Больше вас набрали ${pct(s.above)} ${of}. До середины — ${gap(Math.max(0, s.median - mine), labMax)}, и чем раньше начать, тем проще.`;
  }
}

/** One extra line when the study group and the course tell different stories. */
function groupNote(course: StandingData, group: StandingData | null) {
  if (!group) return null;
  const groupAbove = group.above / group.pool;
  if (
    groupAbove <= 0.3 &&
    (course.tier === "behind" || course.tier === "far")
  ) {
    return "В группе вы среди сильных, но курс в целом ушёл вперёд — ориентируйтесь на него.";
  }
  if (groupAbove >= 0.5 && (course.tier === "top" || course.tier === "ahead")) {
    return "В группе многие выше, но это группа сильная — по курсу у вас всё хорошо.";
  }
  return null;
}

/**
 * Plain-language verdict on top of the places: is the student behind most of
 * the course, and is it worth catching up. Built on scores, not places, see
 * `standing` in lib/grades.
 */
export function Standing({
  mine,
  course,
  group,
  of,
  labMax,
  color,
}: {
  mine: number;
  course: StandingData;
  group: StandingData | null;
  /** The whole list in the genitive: «курса», «потока», «таблицы». */
  of: string;
  /** Typical lab maximum, to put a gap in labs; null without labs. */
  labMax: number | null;
  color: GradeSourceSummary["subjectColor"];
}) {
  const t = TIERS[course.tier];
  const c = subjectColor(color);
  const note = groupNote(course, group);
  const people = (n: number) =>
    `${n} ${plural(n, "человек", "человека", "человек")}`;
  const parts = [
    { key: "below", n: course.below, cls: c.dot, label: "вы обогнали" },
    {
      key: "level",
      n: course.level,
      cls: cn(c.dot, "opacity-40"),
      label: "на вашем уровне",
    },
    {
      key: "above",
      n: course.above,
      cls: "bg-muted-foreground/25",
      label: "впереди",
    },
  ];
  return (
    <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3 sm:max-w-md">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            t.tone,
          )}
          aria-hidden
        >
          <t.icon className="size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <span className="font-semibold">{t.title}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium",
              t.tone,
            )}
          >
            {t.advice}
          </span>
        </div>
      </div>
      <p className="text-sm text-pretty">{explain(mine, course, of, labMax)}</p>
      <div>
        <div
          className="flex h-2 gap-0.5 overflow-hidden rounded-full"
          role="img"
          aria-label={parts.map((p) => `${p.label}: ${people(p.n)}`).join(", ")}
        >
          {parts.map((p) =>
            p.n ? (
              <span
                key={p.key}
                className={cn(
                  "h-full transition-[flex-grow] duration-500",
                  p.cls,
                )}
                style={{ flexGrow: p.n }}
              />
            ) : null,
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {parts.map((p) => (
            <span key={p.key} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", p.cls)} aria-hidden />
              {p.label} {p.n}
            </span>
          ))}
          {course.idle ? (
            <span title="Ничего не сдали — в сравнении не участвуют">
              {fmtScore(course.idle)} с нулём не в счёт
            </span>
          ) : null}
        </div>
      </div>
      {note ? (
        <p className="text-xs text-muted-foreground text-pretty">{note}</p>
      ) : null}
    </div>
  );
}
