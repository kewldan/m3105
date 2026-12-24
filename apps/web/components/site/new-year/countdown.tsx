"use client";

import { PartyPopperIcon, TreePineIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useUser } from "@/components/site/user-provider";
import type { CalendarItem } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { fmtLeft, newYearMoment } from "@/lib/new-year/time";

/** API отдаёт на главную дедлайны на столько вперёд. */
const DEADLINES_WINDOW = 21 * 86_400_000;

/**
 * Чип «До Нового года»: сколько осталось и сколько несданных лаб с дедлайном в
 * этом году. В полночь сам превращается в поздравление, с 15 января пропадает.
 */
export function NewYearCountdown({
  now,
  tz,
  deadlines,
}: {
  now: string;
  tz: string;
  deadlines: CalendarItem[];
}) {
  const { isDone } = useUser();
  // Первый рендер — по времени сервера, чтобы совпала гидратация.
  const [time, setTime] = useState(() => new Date(now).getTime());
  useEffect(() => {
    const tick = () => setTime(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const moment = newYearMoment(time, tz);
  if (!moment) return null;
  const cls =
    "inline-flex flex-wrap items-center gap-x-1.5 rounded-2xl border border-emerald-600/30 sm:rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm text-emerald-800 dark:text-emerald-200";

  if (moment.kind === "after") {
    return (
      <span className={cls}>
        <PartyPopperIcon className="size-4" aria-hidden />С Новым {moment.year}{" "}
        годом!
      </span>
    );
  }
  const todo = deadlines.filter((d) => {
    const at = new Date(d.startsAt).getTime();
    return d.labId != null && !isDone(d.labId) && at >= time && at < moment.at;
  }).length;
  return (
    <span className={cls}>
      <TreePineIcon className="size-4" aria-hidden />
      <span>
        До Нового года{" "}
        <span className="font-semibold tabular-nums">
          {fmtLeft(moment.left)}
        </span>
      </span>
      {moment.left <= DEADLINES_WINDOW ? (
        <span className="max-sm:basis-full max-sm:pl-5.5">
          <span className="max-sm:hidden">· </span>
          {todo > 0
            ? `${todo} ${plural(todo, "дедлайн", "дедлайна", "дедлайнов")} в этом году`
            : "дедлайнов в этом году больше нет"}
        </span>
      ) : null}
    </span>
  );
}
