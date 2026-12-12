import type { MyGrade } from "@/lib/api/types";

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Shorter names are too common to be found inside a longer one. */
const MIN_PART = 6;

/**
 * The student's row in a teacher's sheet for a BARS subject. The two systems
 * share no ids, so the names decide: equal, or one inside the other.
 */
export function sheetGrade(
  barsName: string,
  grades: MyGrade[],
): MyGrade | undefined {
  const names = barsName.split("/").map(normalize).filter(Boolean);
  const own = (g: MyGrade) =>
    [g.source.subjectName, g.source.title].map(normalize).filter(Boolean);
  return (
    grades.find((g) => own(g).some((o) => names.includes(o))) ??
    grades.find((g) =>
      own(g).some((o) =>
        names.some(
          (n) =>
            (o.length >= MIN_PART && n.includes(o)) ||
            (n.length >= MIN_PART && o.includes(n)),
        ),
      ),
    )
  );
}
