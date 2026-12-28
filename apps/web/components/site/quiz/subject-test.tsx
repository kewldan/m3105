"use client";

import { ChevronRightIcon, RotateCcwIcon, ShuffleIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { plural } from "@/lib/format";
import { readMistakes } from "@/lib/quiz";
import { questionRef } from "@/lib/quiz/sample";

type TestQuiz = {
  id: number;
  slug: string;
  title: string;
  questions: number;
  href: string | null;
};

const newSeed = () => Math.floor(Math.random() * 2 ** 31).toString(36);

/** Start screen of the subject-wide test: a random set or own mistakes. */
export function SubjectTest({
  path,
  quizzes,
  count,
  max,
}: {
  path: string;
  quizzes: TestQuiz[];
  /** Questions in a random set. */
  count: number;
  /** Most questions a set may have. */
  max: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mistakes, setMistakes] = useState<Record<string, string[]>>({});
  useEffect(() => setMistakes(readMistakes()), []);

  const total = quizzes.reduce((n, q) => n + q.questions, 0);
  const wrong = quizzes.flatMap((q) =>
    (mistakes[q.slug] ?? []).map((id) => questionRef(q.id, id)),
  );
  const go = (params: Record<string, string>) =>
    startTransition(() =>
      router.push(
        `${path}?${new URLSearchParams({ seed: newSeed(), ...params })}`,
      ),
    );

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
        <p className="text-sm text-muted-foreground text-pretty">
          В базе {total} {plural(total, "вопрос", "вопроса", "вопросов")} из{" "}
          {quizzes.length} {plural(quizzes.length, "квиза", "квизов", "квизов")}
          . Неверные ответы запоминаются в этом браузере и уходят из списка,
          когда вы ответите правильно.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            size="lg"
            disabled={pending}
            onClick={() => go({ n: String(count) })}
          >
            {pending ? <Spinner /> : <ShuffleIcon data-icon="inline-start" />}
            {Math.min(count, total)}{" "}
            {plural(
              Math.min(count, total),
              "случайный вопрос",
              "случайных вопроса",
              "случайных вопросов",
            )}
          </Button>
          {wrong.length > 0 ? (
            <Button
              size="lg"
              variant="outline"
              disabled={pending}
              onClick={() =>
                go({
                  n: String(max),
                  // Старые ошибки первыми: до них руки не доходили дольше.
                  only: wrong.slice(0, max).join(","),
                })
              }
            >
              <RotateCcwIcon data-icon="inline-start" />
              Мои ошибки ({wrong.length})
            </Button>
          ) : null}
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">По темам</h2>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {quizzes.map((q) => {
            const bad = mistakes[q.slug]?.length ?? 0;
            const body = (
              <>
                <span className="min-w-0 flex-1">{q.title}</span>
                {bad > 0 ? (
                  <span className="shrink-0 rounded-full bg-rose-500/12 px-2 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                    {bad} {plural(bad, "ошибка", "ошибки", "ошибок")}
                  </span>
                ) : null}
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {q.questions}
                </span>
              </>
            );
            return (
              <li key={q.id}>
                {q.href ? (
                  <Link
                    href={q.href}
                    className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/40"
                  >
                    {body}
                    <ChevronRightIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </Link>
                ) : (
                  <span className="flex items-center gap-3 px-4 py-2.5">
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
