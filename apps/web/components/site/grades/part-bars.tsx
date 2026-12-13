import type {
  GradeColumn,
  GradeEntry,
  GradeParts,
  GradePendingParts,
  SubjectColor,
} from "@/lib/api/types";
import { fmtScore } from "@/lib/grades";
import { subjectColor } from "@/lib/subject-colors";
import { cn } from "@/lib/utils";

/**
 * Score breakdown: one thin bar per sheet column. Columns missing from the
 * student's tab (another stream with other labs) have no key in `parts` and
 * are left out; an empty cell is null and shows as «—». A score graded but
 * not yet counted (`pending`, e.g. homework before its defence) shows next to
 * the counted one and as a pale stretch of the bar. `bars` are the works scored
 * by BARS: the maximum there may differ from the sheet's.
 */
export function PartBars({
  columns,
  parts,
  pending = {},
  bars,
  color,
  className,
}: {
  columns: GradeColumn[];
  parts: GradeParts;
  pending?: GradePendingParts;
  bars?: GradeEntry["bars"];
  color: SubjectColor | "";
  className?: string;
}) {
  const present = columns
    .filter((col) => col.key in parts)
    .map((col) => ({ ...col, max: bars?.[col.key] ?? col.max }));
  if (present.length === 0) return null;
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2",
        className,
      )}
    >
      {present.map((col) => {
        const v = parts[col.key] ?? null;
        const p =
          col.max > 0 && v != null ? Math.min(100, (v / col.max) * 100) : 0;
        // Сверх максимума — бонус («плюсики» за то, что сверх задания).
        const bonus = col.max > 0 && v != null && v > col.max ? v - col.max : 0;
        const wait = pending[col.key];
        const waitP =
          col.max > 0 && wait != null
            ? Math.min(100, (wait / col.max) * 100)
            : 0;
        return (
          <li key={col.key} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-muted-foreground">
                {col.label}
                {bars?.[col.key] !== undefined ? (
                  <span className="text-violet-700 dark:text-violet-300">
                    {" "}
                    · БАРС
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-baseline gap-1.5 font-medium tabular-nums">
                {wait != null ? (
                  <span
                    className="rounded bg-amber-500/15 px-1 font-normal text-amber-700 dark:text-amber-300"
                    title="Работа проверена, но балл ещё не засчитан в таблицу (например, до защиты) и в итог не входит"
                  >
                    {fmtScore(wait)} не засчитано
                  </span>
                ) : null}
                <span>
                  {bonus ? (
                    <>
                      {fmtScore(col.max)}
                      <span
                        className="ml-1 rounded bg-emerald-500/15 px-1 text-emerald-700 dark:text-emerald-300"
                        title="Бонус сверх максимума за лабу"
                      >
                        +{fmtScore(bonus)}
                      </span>
                    </>
                  ) : (
                    fmtScore(v)
                  )}
                  {col.max > 0 ? (
                    <span className="text-muted-foreground">
                      {" "}
                      / {fmtScore(col.max)}
                    </span>
                  ) : null}
                </span>
              </span>
            </div>
            <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
              {waitP > p ? (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-amber-500/40 transition-[width] duration-700 ease-out"
                  style={{ width: `${waitP}%` }}
                />
              ) : null}
              <div
                className={cn(
                  "relative h-full rounded-full transition-[width] duration-700 ease-out",
                  subjectColor(color).dot,
                )}
                style={{ width: `${p}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
