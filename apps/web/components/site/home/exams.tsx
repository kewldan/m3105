"use client";

import {
  BookOpenTextIcon,
  CalendarIcon,
  DumbbellIcon,
  MapPinIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { ConnectBot } from "@/components/site/connect-bot";
import { Section } from "@/components/site/section";
import { SubjectBadge } from "@/components/site/subject-badge";
import { useUser } from "@/components/site/user-provider";
import { Button } from "@/components/ui/button";
import type { ExamItem, MyGrade } from "@/lib/api/types";
import { examPlan } from "@/lib/exam";
import {
  daysWord,
  fmtDateTime,
  fmtTime,
  fmtWeekdayDate,
  toYmd,
} from "@/lib/format";
import { fmtScore } from "@/lib/grades";
import { cn } from "@/lib/utils";

const HOUR = 3_600_000;

type Left = { text: string; tone: "now" | "soon" | "later" };

/** «Через 3 дня», «Завтра», «Через 2 ч 15 мин», «Идёт сейчас». */
function timeLeft(exam: ExamItem, now: number, tz: string): Left {
  const at = new Date(exam.startsAt).getTime();
  const days = Math.round(
    (Date.parse(toYmd(exam.startsAt, tz)) -
      Date.parse(toYmd(new Date(now), tz))) /
      (24 * HOUR),
  );
  if (exam.allDay) {
    if (days <= 0) return { text: "Сегодня", tone: "now" };
  } else {
    if (now >= at) return { text: "Идёт сейчас", tone: "now" };
    const minutes = Math.ceil((at - now) / 60_000);
    if (days === 0) {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return {
        text: `Через ${[h ? `${h} ч` : "", m ? `${m} мин` : ""].filter(Boolean).join(" ")}`,
        tone: "now",
      };
    }
  }
  if (days === 1) return { text: "Завтра", tone: "soon" };
  return {
    text: `Через ${daysWord(days)}`,
    tone: days <= 3 ? "soon" : "later",
  };
}

const TONE: Record<Left["tone"], string> = {
  now: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  soon: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  later: "bg-muted text-muted-foreground",
};

/** Одна строка про свои баллы: допуск или сколько добрать до оценок. */
function MyPlan({ grade }: { grade: MyGrade }) {
  const plan = examPlan(grade.total, grade.parts, grade.source);
  if (!plan) return null;
  const { admission } = plan;
  const ahead = plan.targets.filter((t) => t.need > 0 && t.possible);
  const best = plan.targets.filter((t) => t.need === 0).at(-1);
  return (
    <p className="text-sm text-muted-foreground text-pretty">
      У вас{" "}
      <span className="font-medium text-foreground tabular-nums">
        {fmtScore(grade.total)}
      </span>
      {best ? ` — это уже ${best.mark}` : ""}.{" "}
      {admission && admission.left > 0 ? (
        <span className="text-amber-700 dark:text-amber-300">
          До допуска не хватает {fmtScore(admission.left)}.{" "}
        </span>
      ) : null}
      {ahead.length > 0
        ? `На экзамене нужно ${ahead
            .map((t) =>
              t.mark === "зачёт"
                ? `${fmtScore(t.need)} до зачёта`
                : `${fmtScore(t.need)} на ${t.mark}`,
            )
            .join(", ")} (из ${fmtScore(plan.max)}).`
        : ""}
    </p>
  );
}

/** Блок «Сессия» на главной: ближайшие экзамены, отсчёт, подготовка, баллы. */
export function Exams({
  exams,
  now,
  tz,
}: {
  exams: ExamItem[];
  now: string;
  tz: string;
}) {
  const { me } = useUser();
  // Первый рендер — по времени сервера, чтобы совпала гидратация.
  const [time, setTime] = useState(() => new Date(now).getTime());
  useEffect(() => {
    const tick = () => setTime(Date.now());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <Section title="Сессия" description="Ближайшие экзамены">
      <ul className="grid gap-3 lg:grid-cols-2">
        {exams.map((e) => {
          const left = timeLeft(e, time, tz);
          const grade = me?.grades.find(
            (g) => g.source.exam && g.source.subjectSlug === e.subject?.slug,
          );
          return (
            <li
              key={e.id}
              className="flex flex-col gap-3 rounded-2xl border bg-card p-4 only:lg:col-span-2 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  {e.subject ? (
                    <SubjectBadge
                      name={e.subject.name}
                      color={e.subject.color}
                      slug={e.subject.slug}
                    />
                  ) : null}
                  <h3 className="font-heading text-lg font-semibold leading-snug text-pretty">
                    {e.title}
                  </h3>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums",
                    TONE[left.tone],
                  )}
                >
                  {left.text}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden
                  />
                  {e.allDay ? (
                    <>
                      {fmtWeekdayDate(e.startsAt, tz)}
                      <span className="text-muted-foreground">
                        · время уточняется
                      </span>
                    </>
                  ) : (
                    `${fmtDateTime(e.startsAt, tz)}${e.endsAt ? `–${fmtTime(e.endsAt, tz)}` : ""}`
                  )}
                </span>
                {e.location ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPinIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    {e.location}
                  </span>
                ) : null}
              </div>
              {grade ? <MyPlan grade={grade} /> : null}
              {e.prep ? (
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button size="sm" render={<Link href={e.prep.path} />}>
                    <BookOpenTextIcon data-icon="inline-start" />
                    Подготовка
                  </Button>
                  {e.prep.trainer ? (
                    <Button
                      size="sm"
                      variant="outline"
                      render={<Link href={`${e.prep.path}/trainer`} />}
                    >
                      <DumbbellIcon data-icon="inline-start" />
                      Тренажёр теормина
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ConnectBot text="Бот напомнит об экзамене накануне вечером и пришлёт баллы, когда их выставят." />
    </Section>
  );
}
