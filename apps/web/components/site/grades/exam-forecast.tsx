import { GraduationCapIcon } from "lucide-react";

import type { GradeParts, GradeSourceSummary } from "@/lib/api/types";
import { type ExamTarget, examPlan } from "@/lib/exam";
import { plural } from "@/lib/format";
import { fmtScore } from "@/lib/grades";
import { cn } from "@/lib/utils";

function Target({ target, max }: { target: ExamTarget; max: number }) {
  const done = target.need === 0;
  const state = done ? "уже есть" : target.possible ? "" : "не хватит";
  const passFail = target.mark === "зачёт";
  return (
    <div
      className={cn(
        "rounded-lg px-2 py-1.5 text-center",
        done ? "bg-emerald-500/12" : "bg-muted/60",
        !target.possible && "opacity-60",
      )}
    >
      <dt className="text-[11px] text-muted-foreground">
        {passFail ? "зачёт" : `на ${target.mark}`}
      </dt>
      <dd className="text-base font-semibold tabular-nums">
        {state ? (
          <span
            className={cn(
              "text-xs font-medium",
              done
                ? "text-emerald-700 dark:text-emerald-300"
                : "text-muted-foreground",
            )}
            title={
              done
                ? undefined
                : `Нужно ${fmtScore(target.need)}, а экзамен даёт ${fmtScore(max)}`
            }
          >
            {state}
          </span>
        ) : (
          fmtScore(target.need)
        )}
      </dd>
    </div>
  );
}

/**
 * «Сколько нужно на экзамене»: допуск и баллы до 3, 4 и 5. Рисует пустоту,
 * когда экзамен у предмета не настроен или уже оценён.
 */
export function ExamForecast({
  total,
  parts,
  source,
  className,
}: {
  total: number;
  parts: GradeParts;
  source: GradeSourceSummary;
  className?: string;
}) {
  const plan = examPlan(total, parts, source);
  if (!plan) return null;
  const { admission } = plan;
  return (
    <section className={cn("space-y-2 rounded-xl border p-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <GraduationCapIcon className="size-4" aria-hidden />
          Сколько нужно на экзамене
        </h3>
        <span className="text-xs text-muted-foreground">
          экзамен — до {fmtScore(plan.max)}
        </span>
      </div>
      <dl
        className={cn(
          "grid gap-2",
          plan.targets.length > 1 ? "grid-cols-3" : "grid-cols-1",
        )}
      >
        {plan.targets.map((t) => (
          <Target key={t.mark} target={t} max={plan.max} />
        ))}
      </dl>
      {admission ? (
        <p
          className={cn(
            "text-xs",
            admission.left > 0
              ? "text-amber-700 dark:text-amber-300"
              : "text-muted-foreground",
          )}
        >
          {admission.left > 0
            ? `До допуска не хватает ${fmtScore(admission.left)}: нужно ${fmtScore(admission.min)} ${plural(Math.trunc(admission.min), "балл", "балла", "баллов")} до экзамена.`
            : `Допуск есть: нужные ${fmtScore(admission.min)} набраны.`}
        </p>
      ) : null}
    </section>
  );
}
