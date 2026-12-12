"use client";

import { RotateCcwIcon } from "lucide-react";

import { SubjectIcon } from "@/components/site/subject-icon";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { GradeSourceSummary } from "@/lib/api/types";
import {
  type CourseFilter,
  fmtScore,
  TUITION_LABEL,
  TUITIONS,
  type Tuition,
} from "@/lib/grades";

// Выбранный поток — как открытая таблица в ряду предметов над фильтром.
const PICKED =
  "aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

/**
 * Filters of the course rating: which subjects add up to the total, whose
 * stream is ranked and whether contract students are in. The list below is recounted on the site.
 */
export function CourseFilters({
  source,
  sources,
  streams,
  hasPaid,
  filter,
  onChange,
  onReset,
  changed,
}: {
  /** The course rating as it came from the API: every subject. */
  source: GradeSourceSummary;
  sources: GradeSourceSummary[];
  streams: number[];
  /** Some rows are marked as contract ones: otherwise there is nothing to pick. */
  hasPaid: boolean;
  filter: CourseFilter;
  onChange: (next: CourseFilter) => void;
  onReset: () => void;
  /** The filter differs from the default one. */
  changed: boolean;
}) {
  const on = source.columns
    .map((c) => c.key)
    .filter((k) => !filter.off.includes(k));
  const max = source.columns
    .filter((c) => on.includes(c.key))
    .reduce((sum, c) => sum + c.max, 0);
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="w-20 shrink-0 text-xs text-muted-foreground">
          Предметы
        </span>
        <ToggleGroup
          multiple
          variant="outline"
          size="sm"
          className="flex-wrap"
          value={on}
          onValueChange={(value: string[]) => {
            // Последний предмет не выключается: без него считать нечего.
            if (!value.length) return;
            onChange({
              ...filter,
              off: source.columns
                .map((c) => c.key)
                .filter((k) => !value.includes(k)),
            });
          }}
          aria-label="Предметы в сумме"
        >
          {source.columns.map((c) => {
            const s = sources.find((x) => x.id === c.sourceId);
            return (
              <ToggleGroupItem
                key={c.key}
                value={c.key}
                title={s ? `${s.subjectName}, до ${fmtScore(c.max)}` : c.label}
                className="aria-[pressed=false]:text-muted-foreground aria-[pressed=false]:opacity-60"
              >
                {s ? (
                  <SubjectIcon
                    icon={s.subjectIcon}
                    color={s.subjectColor}
                    size="sm"
                  />
                ) : null}
                {c.label}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </div>
      {streams.length > 1 ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="w-20 shrink-0 text-xs text-muted-foreground">
            Поток
          </span>
          <ToggleGroup
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[String(filter.stream)]}
            onValueChange={(value: string[]) => {
              if (!value.length) return;
              onChange({ ...filter, stream: Number(value[0]) });
            }}
            aria-label="Поток"
          >
            <ToggleGroupItem value="0" className={PICKED}>
              Все
            </ToggleGroupItem>
            {streams.map((s) => (
              <ToggleGroupItem key={s} value={String(s)} className={PICKED}>
                {s} поток
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      {hasPaid ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="w-20 shrink-0 text-xs text-muted-foreground">
            Обучение
          </span>
          <ToggleGroup
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[filter.tuition]}
            onValueChange={(value: string[]) => {
              if (!value.length) return;
              onChange({ ...filter, tuition: value[0] as Tuition });
            }}
            aria-label="Платное обучение"
          >
            {TUITIONS.map((t) => (
              <ToggleGroupItem
                key={t}
                value={t}
                className={PICKED}
                title={
                  t === "all"
                    ? undefined
                    : "Платное определяется по номеру ИСУ, возможны ошибки"
                }
              >
                {TUITION_LABEL[t]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Сумма {on.length === source.columns.length ? "всех " : ""}
          {on.length === 1 ? "одного предмета" : `${on.length} предметов`},
          максимум {fmtScore(max)}
        </span>
        {changed ? (
          <Button variant="ghost" size="xs" onClick={onReset}>
            <RotateCcwIcon data-icon="inline-start" />
            Сбросить
          </Button>
        ) : null}
      </div>
    </section>
  );
}
