import type { Quiz, QuizQuestion } from "@/lib/api/types";

/** Question of a subject-wide test: its id carries the quiz it came from. */
export type SampledQuestion = {
  question: QuizQuestion;
  origin: { quiz: string; id: string };
};

/** Small seeded generator (mulberry32): the same seed gives the same test. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWith<T>(items: T[], next: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Address of a question in the test's URL: "12.q3". */
export const questionRef = (quizId: number, id: string) => `${quizId}.${id}`;

/**
 * Picks `count` questions from all the quizzes. Seeded, so a refresh of the
 * page in the middle of the test keeps the questions; `only` limits the pool
 * to the given references (the student's mistakes).
 */
export function sampleQuestions(
  quizzes: Quiz[],
  {
    seed,
    count,
    only,
  }: { seed: number; count: number; only?: ReadonlySet<string> },
): SampledQuestion[] {
  const next = random(seed);
  const pool = quizzes.flatMap((quiz) =>
    quiz.questions.map((q) => ({
      quiz,
      q,
      ref: questionRef(quiz.id, q.id),
    })),
  );
  const picked = shuffleWith(
    only ? pool.filter((p) => only.has(p.ref)) : pool,
    next,
  ).slice(0, count);
  return picked.map(({ quiz, q, ref }) => ({
    question: {
      ...q,
      id: ref,
      ...(q.options && quiz.shuffleOptions
        ? { options: shuffleWith(q.options, next) }
        : {}),
    },
    origin: { quiz: quiz.slug, id: q.id },
  }));
}
