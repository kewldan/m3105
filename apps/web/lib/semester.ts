import type { SubjectWithCounts } from "@/lib/api/types";

export type SemesterGroup = { semester: number; subjects: SubjectWithCounts[] };

/**
 * Предметы текущего семестра отдельно, остальные — группами по семестрам,
 * свежие первыми. Порядок внутри — как пришёл из API.
 */
export function splitBySemester(
  subjects: SubjectWithCounts[],
  current: number,
): { current: SubjectWithCounts[]; archive: SemesterGroup[] } {
  const groups = new Map<number, SubjectWithCounts[]>();
  for (const s of subjects) {
    if (s.semester === current) continue;
    groups.set(s.semester, [...(groups.get(s.semester) ?? []), s]);
  }
  return {
    current: subjects.filter((s) => s.semester === current),
    archive: [...groups]
      .map(([semester, list]) => ({ semester, subjects: list }))
      .sort((a, b) => b.semester - a.semester),
  };
}
