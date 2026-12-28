import type { GradeParts, GradeSourceSummary } from "@/lib/api/types";
import { PASS_MIN } from "@/lib/grades";

/** Что нужно набрать на экзамене до одной оценки. */
export type ExamTarget = {
  /** «3», «4», «5» или «зачёт». */
  mark: string;
  /** Баллов на экзамене; 0 — оценка уже набрана. */
  need: number;
  /** Хватит ли на это экзамена. */
  possible: boolean;
};

export type ExamPlan = {
  /** Сколько даёт экзамен. */
  max: number;
  /** Допуск: сколько нужно и сколько ещё не хватает; null — допуска нет. */
  admission: { min: number; left: number } | null;
  targets: ExamTarget[];
};

/** Границы пятибалльных оценок: 4 и 5 — строго больше, 3 — включительно. */
const MARKS = [
  { mark: "3", min: 60, strict: false },
  { mark: "4", min: 74, strict: true },
  { mark: "5", min: 90, strict: true },
];

/** Вверх до сотых: баллы идут с двумя знаками, округление вниз не даст оценку. */
const ceil2 = (v: number) => Math.ceil(v * 100 - 1e-6) / 100;

/**
 * Сколько добрать на экзамене. Null, когда считать нечего: экзамен не
 * настроен или балл за него уже стоит (ноль в таблице — «ещё не сдавал»).
 */
export function examPlan(
  total: number,
  parts: GradeParts,
  source: Pick<
    GradeSourceSummary,
    "exam" | "maxTotal" | "passFail" | "combined"
  >,
): ExamPlan | null {
  const exam = source.exam;
  if (!exam || source.combined || source.maxTotal <= 0) return null;
  if (exam.column && parts[exam.column]) return null;
  const marks = source.passFail
    ? [{ mark: "зачёт", min: PASS_MIN, strict: false }]
    : MARKS;
  return {
    max: exam.max,
    admission:
      exam.admission > 0
        ? {
            min: exam.admission,
            left: Math.max(0, ceil2(exam.admission - total)),
          }
        : null,
    targets: marks.map((m) => {
      const bound = (m.min / 100) * source.maxTotal;
      const reached = m.strict ? total > bound + 1e-6 : total >= bound - 1e-6;
      const need = reached
        ? 0
        : Math.max(0.01, ceil2(bound - total) + (m.strict ? 0.01 : 0));
      return { mark: m.mark, need, possible: need <= exam.max + 1e-6 };
    }),
  };
}
