"use client";

import {
  CrosshairIcon,
  DollarSignIcon,
  GitCompareArrowsIcon,
  LogInIcon,
  ScaleIcon,
  SearchIcon,
  SparklesIcon,
  StarIcon,
  TrophyIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ConnectBot } from "@/components/site/connect-bot";
import { EmptyState } from "@/components/site/empty-state";
import {
  buildOpponents,
  CompareDialog,
  quickPicks,
  type Sheet,
} from "@/components/site/grades/compare-dialog";
import { CourseFilters } from "@/components/site/grades/course-filters";
import { ExamForecast } from "@/components/site/grades/exam-forecast";
import { FairnessBoard } from "@/components/site/grades/fairness-board";
import { Insight } from "@/components/site/grades/insight";
import {
  LabProgress,
  PendingTheory,
  PlusBoard,
} from "@/components/site/grades/lab-stats";
import { LabStrip } from "@/components/site/grades/lab-strip";
import { LetterChip } from "@/components/site/grades/letter-chip";
import { PartBars } from "@/components/site/grades/part-bars";
import { ScoreRing } from "@/components/site/grades/score-ring";
import { GroupBadge } from "@/components/site/group-badge";
import { SubjectIcon } from "@/components/site/subject-icon";
import { UserAvatar } from "@/components/site/user-avatar";
import { useUser } from "@/components/site/user-provider";
import { Button } from "@/components/ui/button";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  GradeColumn,
  GradeSourceSummary,
  GradesResponse,
} from "@/lib/api/types";
import { userApi } from "@/lib/api/user";
import { fmtRelative, plural } from "@/lib/format";
import {
  applyCourseFilter,
  type CourseFilter,
  courseStreams,
  defaultCourseFilter,
  fmtScore,
  type GroupStat,
  groupStats,
  histogram,
  labColumns,
  markFor,
  mean,
  median,
  type RankedEntry,
  rank,
  TUITIONS,
  type Tuition,
  thresholds,
  toNextLetter,
} from "@/lib/grades";
import { buildInsight, type ListKind } from "@/lib/grades-insight";
import { subjectColor } from "@/lib/subject-colors";
import { cn } from "@/lib/utils";

// Выбор предметов и потока в рейтинге курса.
const FILTER_KEY = "grades-course:filter";

const COURSE_WORD: Record<ListKind, string> = {
  course: "на курсе",
  stream: "в потоке",
  picked: "в списке",
};

const TUITION_TAB = { free: " · без платного", paid: " · платное" };

const TUITION_NOTE: Record<Tuition, string> = {
  all: "",
  free: ", без платного обучения (по номеру ИСУ)",
  paid: ", только платное обучение (по номеру ИСУ)",
};

type Scope = "group" | "course" | "site" | "groups" | "plus" | "fair";

/**
 * A row with its index in the response: names repeat (two «Иванов Иван» in
 * one group), so the index is the only stable key.
 */
type Row = RankedEntry & { key: number };

const MEDALS = ["🥇", "🥈", "🥉"];

// Больше столбцов в строку не влезает: тогда разбивка — только по клику.
const MAX_INLINE_PARTS = 8;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums tracking-tight">
        {value}
      </div>
    </div>
  );
}

/**
 * Right edge of the histogram: the whole scale once scores get going, and
 * zoomed to the best score early in the term, when everyone is near zero.
 */
function chartDomain(best: number, max: number): number {
  if (best >= max * 0.6 || best <= 0) return max;
  const step = best <= 20 ? 5 : best <= 50 ? 10 : 20;
  return Math.min(max, Math.ceil((best * 1.05) / step) * step);
}

// Сколько фамилий показать в карточке столбца, остальные — «и ещё N».
const BUCKET_NAMES = 6;

/** «D3» or «E3–C4»: marks of the best and the worst in a bucket. */
function bucketMarks(members: Row[], source: GradeSourceSummary): string {
  if (source.combined || !members.length) return "";
  const best = markFor(members[0].total, source.maxTotal, source.passFail);
  const worst = markFor(
    members[members.length - 1].total,
    source.maxTotal,
    source.passFail,
  );
  return best === worst ? best : `${worst}–${best}`;
}

/** Hover card of one histogram bar: range, share and who is in it. */
function BucketCard({
  from,
  to,
  members,
  total,
  mine,
  source,
}: {
  from: number;
  to: number;
  members: Row[];
  total: number;
  mine: boolean;
  source: GradeSourceSummary;
}) {
  const n = members.length;
  const marks = bucketMarks(members, source);
  const rest = n - BUCKET_NAMES;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium tabular-nums">
          {fmtScore(from)}–{fmtScore(to)}{" "}
          <span className="font-normal text-muted-foreground">
            {plural(Math.round(to), "балл", "балла", "баллов")}
          </span>
        </span>
        {marks ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {marks}
          </span>
        ) : null}
      </div>
      <div className="text-xs text-muted-foreground">
        {n} {plural(n, "студент", "студента", "студентов")} ·{" "}
        {total ? Math.round((n / total) * 100) : 0}%{mine ? " · вы здесь" : ""}
      </div>
      <ul className="space-y-1">
        {members.slice(0, BUCKET_NAMES).map((r) => (
          <li
            key={r.key}
            className={cn(
              "flex items-center gap-2 text-xs",
              r.me && "font-medium",
            )}
          >
            <UserAvatar
              name={r.name}
              photoUrl={r.user?.photoUrl}
              size="sm"
              className={cn("size-5", !r.user && "opacity-60")}
            />
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="w-9 shrink-0 text-right tabular-nums">
              {fmtScore(r.total)}
            </span>
          </li>
        ))}
      </ul>
      {rest > 0 ? (
        <div className="text-xs text-muted-foreground">и ещё {rest}</div>
      ) : null}
    </div>
  );
}

/** Distribution of totals with letter thresholds and the student's bar marked. */
function Distribution({
  rows,
  mine,
  source,
}: {
  /** The current scope, best first. */
  rows: Row[];
  mine: number | null;
  source: GradeSourceSummary;
}) {
  const buckets = 20;
  const totals = rows.map((r) => r.total);
  const domain = chartDomain(Math.max(0, ...totals), source.maxTotal);
  const width = domain / buckets;
  const counts = histogram(totals, domain, buckets);
  const members = useMemo(() => {
    const out = Array.from({ length: buckets }, () => [] as Row[]);
    for (const r of rows) {
      out[Math.min(buckets - 1, Math.max(0, Math.floor(r.total / width)))].push(
        r,
      );
    }
    return out;
  }, [rows, width]);
  const top = Math.max(1, ...counts);
  const myBucket =
    mine == null ? -1 : Math.min(buckets - 1, Math.floor(mine / width));
  const zoomed = domain < source.maxTotal;
  const c = subjectColor(source.subjectColor);
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">
          Распределение баллов
          {zoomed ? (
            <span className="font-normal text-muted-foreground">
              {" "}
              · 0–{fmtScore(domain)} из {fmtScore(source.maxTotal)}
            </span>
          ) : null}
        </h3>
        {mine != null ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={cn("size-2 rounded-full", c.dot)} aria-hidden />
            вы здесь
          </span>
        ) : null}
      </div>
      <div className="relative">
        <div className="flex h-28 items-end gap-0.5">
          {counts.map((n, i) => {
            const bar = (
              <span
                className={cn(
                  "block w-full rounded-t-sm transition-[height,opacity] duration-500",
                  i === myBucket ? c.dot : "bg-muted-foreground/25",
                )}
                style={{ height: n ? `${Math.max(4, (n / top) * 100)}%` : 0 }}
              />
            );
            if (!n) {
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: buckets are fixed positions.
                <div key={i} className="flex h-full flex-1 items-end">
                  {bar}
                </div>
              );
            }
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: buckets are fixed positions.
              <HoverCard key={i}>
                <HoverCardTrigger
                  delay={80}
                  closeDelay={80}
                  render={
                    <button
                      type="button"
                      aria-label={`${fmtScore(i * width)}–${fmtScore((i + 1) * width)}: ${n} ${plural(n, "студент", "студента", "студентов")}`}
                    />
                  }
                  className="flex h-full flex-1 cursor-default items-end rounded-t-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&>span]:hover:opacity-80 data-[popup-open]:[&>span]:opacity-80"
                >
                  {bar}
                </HoverCardTrigger>
                <HoverCardContent side="top" className="w-72">
                  <BucketCard
                    from={i * width}
                    to={(i + 1) * width}
                    members={members[i]}
                    total={rows.length}
                    mine={i === myBucket}
                    source={source}
                  />
                </HoverCardContent>
              </HoverCard>
            );
          })}
        </div>
        {/* У суммы нескольких предметов буквенной оценки нет. */}
        {(source.combined ? [] : thresholds(source.passFail))
          .filter((l) => (l.min / 100) * source.maxTotal < domain)
          .map((l) => (
            <div
              key={l.letter}
              className="pointer-events-none absolute inset-y-0 border-l border-dashed border-foreground/20"
              style={{
                left: `${((l.min / 100) * source.maxTotal * 100) / domain}%`,
              }}
            >
              <span className="absolute -top-1 left-1 text-[10px] font-semibold text-muted-foreground">
                {l.letter}
              </span>
            </div>
          ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums">
        <span>0</span>
        <span>{fmtScore(domain / 2)}</span>
        <span>{fmtScore(domain)}</span>
      </div>
      <p className="sr-only">
        {totals.length} студентов, медиана {fmtScore(median(totals))}
      </p>
    </div>
  );
}

/** «$» in a circle on the avatar's corner: the ISU number is a contract one. */
function PaidMark() {
  return (
    <span
      className="absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-card"
      title="Платное обучение (по номеру ИСУ)"
    >
      <DollarSignIcon className="size-2.5" strokeWidth={3} aria-hidden />
      <span className="sr-only">платное обучение</span>
    </span>
  );
}

/** A star on the avatar's top corner: an ITMO.Stars winner. */
function StarMark() {
  return (
    <span
      className="absolute -top-1 -right-1 flex size-3.5 items-center justify-center rounded-full bg-amber-400 text-amber-950 ring-2 ring-card"
      title="Победитель ITMO.Stars"
    >
      <StarIcon
        className="size-2.5 fill-current"
        strokeWidth={2.5}
        aria-hidden
      />
      <span className="sr-only">победитель ITMO.Stars</span>
    </span>
  );
}

function RatingList({
  rows,
  source,
  onCompare,
}: {
  rows: Row[];
  source: GradeSourceSummary;
  /** Opens the comparison with this row; absent without my own row. */
  onCompare?: (row: Row) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ol className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map((r) => {
        const expanded = open === r.key;
        return (
          <li
            key={r.key}
            id={r.me ? "my-row" : undefined}
            className={cn(
              "scroll-mt-24",
              r.me && cn(subjectColor(source.subjectColor).soft, "font-medium"),
            )}
          >
            <button
              type="button"
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 sm:px-4"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : r.key)}
            >
              <span className="w-8 shrink-0 text-center text-sm tabular-nums text-muted-foreground">
                {MEDALS[r.rank - 1] ?? r.rank}
              </span>
              <span className="relative shrink-0">
                <UserAvatar
                  name={r.name}
                  photoUrl={r.user?.photoUrl}
                  size="sm"
                  className={cn(!r.user && "opacity-60")}
                />
                {r.paid ? <PaidMark /> : null}
                {r.star ? <StarMark /> : null}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="truncate text-sm">{r.name}</span>
                <GroupBadge group={r.group} />
                {r.me ? (
                  <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                    вы
                  </span>
                ) : null}
                {r.bars ? (
                  <span
                    className="hidden shrink-0 rounded-full bg-violet-500/15 px-1.5 sm:inline text-[10px] font-semibold text-violet-700 dark:text-violet-300"
                    title={
                      source.combined
                        ? "Часть предметов — по БАРС"
                        : "Есть баллы из БАРС"
                    }
                  >
                    БАРС
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "hidden shrink-0 gap-1",
                  source.columns.length <= MAX_INLINE_PARTS && "md:flex",
                )}
              >
                {source.columns.map((col) =>
                  r.labs[col.key]?.status === "accepted" ? (
                    <span
                      key={col.key}
                      className="w-9 rounded bg-amber-500/15 text-center text-xs text-amber-700 dark:text-amber-300"
                      title={`${col.label}: принята, теормин не сдан`}
                    >
                      ⏳
                    </span>
                  ) : r.pending?.[col.key] != null ? (
                    <span
                      key={col.key}
                      className="w-9 rounded bg-amber-500/15 text-center text-xs text-amber-700 tabular-nums dark:text-amber-300"
                      title={`${col.label}: проверено на ${fmtScore(r.pending?.[col.key])}, ещё не засчитано (засчитано ${fmtScore(r.parts[col.key])})`}
                    >
                      {fmtScore(r.pending?.[col.key])}
                    </span>
                  ) : (
                    <span
                      key={col.key}
                      className={cn(
                        "w-9 rounded text-center text-xs tabular-nums",
                        r.parts[col.key]
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground/50",
                        r.bars?.[col.key] !== undefined &&
                          "bg-violet-500/15 text-violet-700 dark:text-violet-300",
                      )}
                      title={
                        r.bars?.[col.key] !== undefined
                          ? `${col.label}: из БАРС`
                          : col.label
                      }
                    >
                      {fmtScore(r.parts[col.key])}
                    </span>
                  ),
                )}
              </span>
              <span className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums">
                {fmtScore(r.total)}
              </span>
              {source.combined ? null : (
                <LetterChip
                  total={r.total}
                  max={source.maxTotal}
                  passFail={source.passFail}
                />
              )}
            </button>
            {expanded ? (
              <div className="space-y-3 px-4 pb-4 sm:pl-[4.75rem]">
                <LabStrip
                  columns={source.columns}
                  parts={r.parts}
                  labs={r.labs}
                  color={source.subjectColor}
                />
                <PartBars
                  columns={source.columns.filter((c) => !(c.key in r.labs))}
                  parts={r.parts}
                  pending={r.pending}
                  bars={source.combined ? undefined : r.bars}
                  color={source.subjectColor}
                />
                {r.bars ? (
                  <p className="text-xs text-muted-foreground text-pretty">
                    {source.combined
                      ? `Из БАРС: ${source.columns
                          .filter((c) => r.bars?.[c.key] !== undefined)
                          .map((c) => c.label)
                          .join(", ")}.`
                      : "За работы, оценённые в БАРС, считается балл оттуда, остальное — из таблицы."}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Баллы менялись {fmtRelative(r.changedAt)}
                    {r.user ? " · есть аккаунт на сайте" : ""}
                  </p>
                  {onCompare && !r.me ? (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onCompare(r)}
                    >
                      <GitCompareArrowsIcon data-icon="inline-start" />
                      Сравнить со мной
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function GroupsTable({
  stats,
  myGroup,
  max,
}: {
  stats: GroupStat[];
  myGroup: string;
  max: number;
}) {
  const top = Math.max(1e-9, ...stats.map((s) => s.mean));
  return (
    <ol className="grid grid-cols-[2rem_auto_minmax(0,1fr)_3.5rem] divide-y overflow-hidden rounded-xl border bg-card sm:grid-cols-[2rem_auto_minmax(0,1fr)_16rem_3.5rem]">
      {stats.map((s, i) => (
        <li
          key={s.group}
          className={cn(
            "col-span-full grid grid-cols-subgrid items-center gap-3 px-3 py-2.5 sm:px-4",
            s.group === myGroup && "bg-primary/5 font-medium",
          )}
        >
          <span className="w-8 shrink-0 text-center text-sm tabular-nums text-muted-foreground">
            {MEDALS[i] ?? i + 1}
          </span>
          <span className="flex items-center gap-1.5 text-sm whitespace-nowrap">
            <GroupBadge group={s.group} />
            {s.group}
          </span>
          <span className="hidden min-w-0 sm:block">
            <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-primary/70"
                style={{ width: `${(s.mean / top) * 100}%` }}
              />
            </span>
          </span>
          <span className="min-w-0 truncate text-right text-xs text-muted-foreground">
            медиана {fmtScore(s.median)} · лучший {fmtScore(s.best)} · {s.count}{" "}
            чел.
          </span>
          <span
            className="text-right text-sm font-semibold tabular-nums"
            title={`Средний балл из ${fmtScore(max)}`}
          >
            {fmtScore(s.mean)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Horizontal scroller without a scrollbar: six tabs do not fit on a phone.
 * Edges fade where there is more to scroll, so a cut tab reads as «there is
 * more», not as a glitch.
 */
function ScrollFade({ children }: { children: React.ReactNode }) {
  const [edges, setEdges] = useState({ left: false, right: false });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdges({
        left: el.scrollLeft > 1,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  const fade = 28;
  const mask = `linear-gradient(to right, ${edges.left ? "transparent" : "black"}, black ${fade}px, black calc(100% - ${fade}px), ${edges.right ? "transparent" : "black"})`;
  return (
    <div
      ref={ref}
      className="no-scrollbar min-w-0 overflow-x-auto"
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  );
}

/** My place card above the rating, computed from the loaded rows. */
function MyResult({
  me,
  ranked,
  groupRows,
  courseRank,
  siteRank,
  siteSize,
  source,
  grouped,
  courseWord,
  list,
  onCompare,
}: {
  me: RankedEntry;
  ranked: RankedEntry[];
  /** My study group, best first; empty without one. */
  groupRows: RankedEntry[];
  courseRank: number;
  siteRank: number;
  siteSize: number;
  source: GradeSourceSummary;
  /** False for one group's sheet: no study-group place, the course is the sheet. */
  grouped: boolean;
  /** Where the whole list is: «на курсе», «в потоке» or «в списке». */
  courseWord: string;
  /** What is left of the course after the filters. */
  list: ListKind;
  onCompare: () => void;
}) {
  const places = grouped
    ? [
        { label: "в группе", rank: me.rank, size: groupRows.length },
        { label: courseWord, rank: courseRank, size: ranked.length },
        { label: "на сайте", rank: siteRank, size: siteSize },
      ]
    : [
        { label: "в таблице", rank: courseRank, size: ranked.length },
        { label: "на сайте", rank: siteRank, size: siteSize },
      ];
  const next = toNextLetter(me.total, source.maxTotal, source.passFail);
  // Курс отсортирован по убыванию: с конца первый, кто выше, — ближайший.
  const nearestAhead = [...ranked].reverse().find((r) => r.total > me.total);
  const insight = buildInsight({
    me,
    course: ranked,
    group: groupRows,
    source,
    grouped,
    list,
  });
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-8">
        {/* На телефоне оценка сверху, на ПК — справа, рядом с разбором. */}
        <aside className="flex flex-col items-center gap-2.5 md:order-last md:w-44 md:pt-1">
          <ScoreRing
            total={me.total}
            max={source.maxTotal}
            color={source.subjectColor}
            size={136}
          />
          {source.combined ? null : (
            <LetterChip
              total={me.total}
              max={source.maxTotal}
              passFail={source.passFail}
            />
          )}
        </aside>
        <div className="min-w-0 flex-1 space-y-4">
          <h2 className="text-lg font-semibold">Ваш результат</h2>
          <dl
            className={cn(
              "grid gap-2 text-center",
              grouped ? "grid-cols-3" : "grid-cols-2",
            )}
          >
            {places.map((p) => (
              <div key={p.label} className="rounded-xl bg-muted/60 px-2 py-2">
                <dt className="text-[11px] text-muted-foreground">{p.label}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {MEDALS[p.rank - 1] ?? ""}
                  {p.rank || "—"}
                  <span className="text-xs font-normal text-muted-foreground">
                    {" "}
                    / {p.size}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          {insight ? (
            <Insight
              insight={insight}
              sourceId={source.id}
              color={source.subjectColor}
            />
          ) : (
            <>
              {/* Сравнивать не с кем: в таблице меньше пяти человек с баллами. */}
              <p className="text-sm text-muted-foreground text-pretty">
                {source.combined
                  ? ""
                  : next
                    ? `До ${next.letter} не хватает ${fmtScore(next.points)}. `
                    : source.passFail
                      ? "Зачёт уже набран. "
                      : "Это уже A — дальше только удержать. "}
                {nearestAhead
                  ? `Чтобы подняться ${grouped ? courseWord : "в таблице"}, нужно ещё ${fmtScore(nearestAhead.total - me.total)}.`
                  : ""}
              </p>
              <PendingTheory
                labs={me.labs}
                total={me.total}
                max={source.maxTotal}
                passFail={source.passFail}
              />
            </>
          )}
          <ExamForecast total={me.total} parts={me.parts} source={source} />
          {ranked.length > 1 ? (
            <Button variant="outline" size="sm" onClick={onCompare}>
              <GitCompareArrowsIcon data-icon="inline-start" />
              Сравнить с другими
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Rating of one score sheet: my result, distribution and the list by scope. */
export function GradesBoard({
  initial,
  initialQuery = "",
}: {
  initial: GradesResponse;
  /** Name from the site search: opens the course list filtered by it. */
  initialQuery?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { me: ctxMe } = useUser();
  const [raw, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  // Фильтр рейтинга курса: пока его не трогали — по умолчанию, выбор
  // запоминается между заходами.
  const [pickedFilter, setPickedFilter] = useState<CourseFilter | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY);
      if (saved) setPickedFilter(JSON.parse(saved) as CourseFilter);
    } catch {
      // Битая запись — остаётся фильтр по умолчанию.
    }
  }, []);
  const streams = useMemo(() => courseStreams(raw.rows), [raw.rows]);
  const hasPaid = useMemo(() => raw.rows.some((r) => r.paid), [raw.rows]);
  const fallback = defaultCourseFilter(raw);
  const filter: CourseFilter = pickedFilter
    ? {
        off: pickedFilter.off ?? [],
        // Потока из сохранённого фильтра больше нет — показываем все.
        stream: streams.includes(pickedFilter.stream) ? pickedFilter.stream : 0,
        // В записях до фильтра по платному поля ещё нет.
        tuition:
          hasPaid && TUITIONS.includes(pickedFilter.tuition)
            ? pickedFilter.tuition
            : "all",
      }
    : fallback;
  const filterChanged =
    filter.stream !== fallback.stream ||
    filter.tuition !== fallback.tuition ||
    [...filter.off].sort().join() !== [...fallback.off].sort().join();
  const pickFilter = (next: CourseFilter | null) => {
    setPickedFilter(next);
    try {
      if (next) localStorage.setItem(FILTER_KEY, JSON.stringify(next));
      else localStorage.removeItem(FILTER_KEY);
    } catch {
      // Без localStorage фильтр живёт до перезагрузки.
    }
  };
  // Рейтинг курса: столбцы — предметы, итог — сумма включённых в фильтре.
  const data = useMemo(() => applyCourseFilter(raw, filter), [raw, filter]);
  const source = data.source;
  const combined = !!source?.combined;
  const stream = combined && filter.stream ? filter.stream : undefined;
  const tuition = combined ? filter.tuition : "all";
  const list: ListKind =
    tuition !== "all" ? "picked" : stream ? "stream" : "course";
  const myGroup = data.myGroup;
  // Таблица одной группы (английский): учебные группы в ней не сравниваются.
  const grouped = !source?.membersOnly;
  const hasGroup = grouped && data.rows.some((r) => r.group === myGroup);
  const [pickedScope, setScope] = useState<Scope>(
    hasGroup && !initialQuery ? "group" : "course",
  );
  const labCols: GradeColumn[] = useMemo(
    () => (source ? labColumns(source.columns, data.rows) : []),
    [source, data.rows],
  );
  const hasPlus = data.rows.some((r) =>
    Object.values(r.labs).some((l) => (l.plus ?? 0) > 0),
  );
  const groupCount = new Set(data.rows.map((r) => r.group)).size;
  // Индекс честности сравнивает группы между собой: нужно хотя бы три.
  const canFair = grouped && !combined && groupCount >= 3;
  const scope: Scope =
    (!grouped && (pickedScope === "group" || pickedScope === "groups")) ||
    (pickedScope === "group" && !hasGroup) ||
    (pickedScope === "plus" && !hasPlus) ||
    (pickedScope === "fair" && !canFair)
      ? "course"
      : pickedScope;
  // Списки без своих строк (группы, плюсики) считают статистику по курсу.
  const listScope = scope === "groups" || scope === "plus" || scope === "fair";

  const rows = useMemo(
    () => data.rows.map((r, key) => ({ ...r, key })),
    [data.rows],
  );
  const course = useMemo(() => rank(rows), [rows]);
  const site = useMemo(() => rank(rows.filter((r) => r.user)), [rows]);
  const group = useMemo(
    () => rank(rows.filter((r) => r.group === myGroup)),
    [rows, myGroup],
  );
  const groups = useMemo(
    () => (source ? groupStats(data.rows, source.maxTotal) : []),
    [data.rows, source],
  );

  const scoped = scope === "group" ? group : scope === "site" ? site : course;
  const searchable = !listScope;
  const q = query.trim().toLowerCase();
  const visible = q
    ? scoped.filter(
        (r) =>
          r.name.toLowerCase().includes(q) || r.group.toLowerCase().includes(q),
      )
    : scoped;
  const totals = scoped.map((r) => r.total);
  const mine = (grouped ? group : course).find((r) => r.me);
  // Сравнение идёт по местам на курсе: в группе своя нумерация.
  const courseMe = course.find((r) => r.me);

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const opponents = useMemo(
    () =>
      source && courseMe
        ? buildOpponents({
            course,
            group: hasGroup ? group : [],
            myGroup,
            grouped,
            source,
          })
        : [],
    [source, courseMe, course, group, hasGroup, myGroup, grouped],
  );
  const picks = courseMe
    ? quickPicks({ me: courseMe, course, group, grouped })
    : [];
  // Другие предметы для сравнения грузятся при первом открытии и остаются.
  const [sheets, setSheets] = useState<Record<number, Sheet>>({});
  const loadSheets = () => {
    for (const s of data.sources) {
      const known = sheets[s.id];
      if (s.combined || s.id === source?.id || (known && known !== "error")) {
        continue;
      }
      setSheets((prev) => ({ ...prev, [s.id]: "loading" }));
      userApi.grades(s.id).then(
        (r) => setSheets((prev) => ({ ...prev, [s.id]: r })),
        () => setSheets((prev) => ({ ...prev, [s.id]: "error" })),
      );
    }
  };
  const openCompare = (id: string | null) => {
    setCompareId(id ?? picks[0]?.id ?? null);
    setCompareOpen(true);
    loadSheets();
  };

  const switchSource = async (id: number) => {
    if (id === source?.id) return;
    setLoading(true);
    try {
      const next = await userApi.grades(id);
      // Открытая таблица пригодится в сравнении, когда откроют другую.
      if (!source?.combined && source) {
        setSheets((prev) => ({ ...prev, [source.id]: raw }));
      }
      setData(next);
      setCompareOpen(false);
      setCompareId(null);
      setScope(
        !next.source?.membersOnly &&
          next.rows.some((r) => r.group === next.myGroup)
          ? "group"
          : "course",
      );
      router.replace(`${pathname}?source=${id}`, { scroll: false });
    } catch {
      toast.error("Не удалось загрузить баллы");
    } finally {
      setLoading(false);
    }
  };

  // Таблицы прошлых семестров подписаны, иначе матан-1 и матан-2 не отличить.
  const semester = Math.max(0, ...data.sources.map((s) => s.semester));

  if (!source) {
    return (
      <EmptyState
        icon={TrophyIcon}
        title="Баллов пока нет"
        description="Как только администратор подключит таблицу с баллами, здесь появится рейтинг."
      />
    );
  }

  return (
    <div className="space-y-5">
      {data.sources.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {data.sources.map((s) => (
            <Button
              key={s.id}
              variant={s.id === source.id ? "default" : "outline"}
              size="sm"
              onClick={() => switchSource(s.id)}
              disabled={loading}
            >
              <SubjectIcon
                icon={s.subjectIcon}
                color={s.subjectColor}
                size="sm"
              />
              {s.title}
              {s.semester && s.semester < semester ? (
                <span className="font-normal opacity-60">
                  {s.semester} сем.
                </span>
              ) : null}
            </Button>
          ))}
        </div>
      ) : null}

      {combined && raw.source ? (
        <CourseFilters
          source={raw.source}
          sources={raw.sources}
          streams={streams}
          hasPaid={hasPaid}
          filter={filter}
          onChange={pickFilter}
          onReset={() => pickFilter(null)}
          changed={filterChanged}
        />
      ) : null}

      {mine ? (
        <MyResult
          me={mine}
          ranked={course}
          groupRows={group}
          courseRank={course.find((r) => r.me)?.rank ?? 0}
          siteRank={site.find((r) => r.me)?.rank ?? 0}
          siteSize={site.length}
          source={source}
          grouped={grouped}
          courseWord={COURSE_WORD[list]}
          list={list}
          onCompare={() => openCompare(null)}
        />
      ) : combined && raw.rows.some((r) => r.me) ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-dashed p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground text-pretty">
            {tuition !== "all"
              ? "Под выбранный фильтр вы не попадаете: ваше место — в рейтинге всего курса."
              : stream
                ? `Вы не в ${stream} потоке: ваше место — в рейтинге своего потока или всего курса.`
                : "В выбранных предметах у вас нет баллов."}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => pickFilter(null)}
          >
            Сбросить фильтр
          </Button>
        </section>
      ) : ctxMe ? (
        <section className="space-y-3 rounded-2xl border border-dashed p-5">
          <h2 className="font-semibold">
            {data.linked ? "Вас нет в этой таблице" : "Где вы в рейтинге?"}
          </h2>
          <p className="text-sm text-muted-foreground text-pretty">
            {data.linked
              ? `Строки с номером ИСУ ${ctxMe.user.isu} в таблице «${source.title}» нет: вы, видимо, не записаны на этот предмет.`
              : ctxMe.user.approved
                ? "У аккаунта нет номера ИСУ. Напишите администратору: он привяжет вас к строке списка курса."
                : "Найдите себя в списке студентов в профиле: подсветим вашу строку, покажем место в группе и на курсе, а бот напишет, когда баллы изменятся."}
          </p>
          {data.linked || ctxMe.user.approved ? null : (
            <Button variant="outline" size="sm" render={<Link href="/me" />}>
              Выбрать себя
            </Button>
          )}
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl border border-dashed p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground text-pretty">
            Войдите через Telegram и найдите себя в списке: подсветим вашу
            строку, покажем место в группе и на курсе, а бот напишет, когда
            баллы изменятся.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            render={<Link href="/login?next=%2Fgrades" />}
          >
            <LogInIcon data-icon="inline-start" />
            Войти
          </Button>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={scope === "groups" || scope === "fair" ? "Групп" : "Студентов"}
          value={String(
            scope === "groups" || scope === "fair"
              ? groups.length
              : scoped.length,
          )}
        />
        <Stat label="Средний балл" value={fmtScore(mean(totals))} />
        <Stat label="Медиана" value={fmtScore(median(totals))} />
        <Stat
          label="Лучший"
          value={fmtScore(totals.length ? Math.max(...totals) : 0)}
        />
      </div>

      <Distribution rows={scoped} mine={mine?.total ?? null} source={source} />

      {labCols.length ? (
        <LabProgress rows={scoped} columns={labCols} source={source} />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ScrollFade>
          <Tabs
            value={scope}
            onValueChange={(v) => {
              setScope(v as Scope);
              // Поправке на уровень нужны таблицы других предметов.
              if (v === "fair") loadSheets();
            }}
          >
            <TabsList className="shrink-0">
              {hasGroup ? (
                <TabsTrigger value="group">{myGroup}</TabsTrigger>
              ) : null}
              <TabsTrigger value="course">
                {stream ? `${stream} поток` : grouped ? "Курс" : "Вся таблица"}
                {tuition === "all" ? "" : TUITION_TAB[tuition]}
              </TabsTrigger>
              <TabsTrigger value="site">На сайте</TabsTrigger>
              {grouped ? (
                <TabsTrigger value="groups">
                  <UsersIcon aria-hidden />
                  Группы
                </TabsTrigger>
              ) : null}
              {hasPlus ? (
                <TabsTrigger value="plus">
                  <SparklesIcon aria-hidden />
                  Плюсики
                </TabsTrigger>
              ) : null}
              {canFair ? (
                <TabsTrigger value="fair">
                  <ScaleIcon aria-hidden />
                  Честность
                </TabsTrigger>
              ) : null}
            </TabsList>
          </Tabs>
        </ScrollFade>
        <div className="flex items-center gap-2">
          {loading ? <Spinner /> : null}
          {mine && searchable && scoped.some((r) => r.me) ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                requestAnimationFrame(() =>
                  document
                    .getElementById("my-row")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" }),
                );
              }}
            >
              <CrosshairIcon data-icon="inline-start" />
              Найти меня
            </Button>
          ) : null}
          {searchable ? (
            <InputGroup className="sm:w-56">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Фамилия или группа"
                aria-label="Поиск по рейтингу"
              />
            </InputGroup>
          ) : null}
        </div>
      </div>

      {scope === "groups" ? (
        <GroupsTable stats={groups} myGroup={myGroup} max={source.maxTotal} />
      ) : scope === "fair" ? (
        <FairnessBoard data={data} sheets={sheets} myGroup={myGroup} />
      ) : scope === "plus" ? (
        <PlusBoard rows={rows} myGroup={myGroup} grouped={grouped} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={scope === "site" ? UsersIcon : SearchIcon}
          title={
            q
              ? "Никого не нашлось"
              : scope === "site"
                ? "Пока никто не привязал ИСУ"
                : "Пусто"
          }
          description={
            scope === "site" && !q
              ? "Здесь соревнуются те, кто зарегистрирован на сайте и указал номер ИСУ в профиле."
              : undefined
          }
          className="py-8"
        />
      ) : (
        <RatingList
          key={source.id}
          rows={visible}
          source={source}
          onCompare={courseMe ? (r) => openCompare(`row:${r.key}`) : undefined}
        />
      )}

      {courseMe ? (
        <CompareDialog
          // Сменилась таблица — выбор предмета в сравнении начинается заново.
          key={`compare:${source.id}`}
          open={compareOpen}
          onOpenChange={setCompareOpen}
          me={courseMe}
          opponentId={compareId}
          onOpponentChange={setCompareId}
          opponents={opponents}
          picks={picks}
          source={source}
          sources={data.sources}
          sheets={sheets}
          course={course}
          myGroup={myGroup}
        />
      ) : null}

      {ctxMe ? (
        <ConnectBot text="Бот пишет, когда баллы меняются, и напоминает о дедлайнах." />
      ) : null}

      <p className="text-xs text-muted-foreground">
        {combined
          ? `Сумма итогов по ${source.columns.map((c) => c.label).join(", ")} из таблиц преподавателей${stream ? `, только студенты ${stream} потока` : tuition === "all" ? ", все студенты курса" : ""}${TUITION_NOTE[tuition]}`
          : "Данные из таблицы преподавателя"}
        {source.syncedAt ? `, сверены ${fmtRelative(source.syncedAt)}` : ""}.
        Места делят студенты с одинаковым баллом. Аватар — у тех, кто есть на
        сайте; в рейтинге «На сайте» — {site.length}{" "}
        {plural(site.length, "человек", "человека", "человек")}.
      </p>
    </div>
  );
}
