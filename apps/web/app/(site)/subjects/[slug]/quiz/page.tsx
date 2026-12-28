import { ChevronRightIcon, ShuffleIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/site/empty-state";
import { PageHeader } from "@/components/site/page-header";
import { renderQuestions } from "@/components/site/quiz/note-quizzes";
import { QuizPlayer } from "@/components/site/quiz/quiz-player";
import { SubjectTest } from "@/components/site/quiz/subject-test";
import { Button } from "@/components/ui/button";
import { isNotFound } from "@/lib/api/client";
import { getQuiz, getSubject } from "@/lib/api/public";
import type { SubjectResponse } from "@/lib/api/types";
import { getViewerScope } from "@/lib/api/viewer";
import { sampleQuestions } from "@/lib/quiz/sample";
import { pageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Больше за раз не проходят, а каждый вопрос — это формулы в странице. */
const MAX_QUESTIONS = 40;
const DEFAULT_QUESTIONS = 20;

async function load(slug: string, forGroup = ""): Promise<SubjectResponse> {
  try {
    return await getSubject(slug, forGroup);
  } catch (err) {
    if (isNotFound(err)) notFound();
    throw err;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { subject } = await load(slug);
  return pageMetadata({
    title: `Тест по предмету «${subject.name}»`,
    description: `Случайные вопросы из всех квизов по предмету «${subject.name}» и повтор своих ошибок.`,
    path: `/subjects/${subject.slug}/quiz`,
  });
}

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

export default async function SubjectQuizPage({ params, searchParams }: Props) {
  const [{ slug }, query, scope] = await Promise.all([
    params,
    searchParams,
    getViewerScope(),
  ]);
  const { subject, quizzes } = await load(slug, scope.forGroup);
  const path = `/subjects/${subject.slug}/quiz`;
  const filled = quizzes.filter((q) => q.questionsCount > 0);
  const seed = Number.parseInt(first(query.seed), 36);
  const running = Number.isFinite(seed) && filled.length > 0;

  const header = (
    <PageHeader
      eyebrow={
        <span className="inline-flex flex-wrap items-center gap-1">
          <Link href={`/subjects/${subject.slug}`} className="hover:underline">
            {subject.name}
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          Квизы
        </span>
      }
      title="Тест по предмету"
      description={
        running
          ? undefined
          : "Случайные вопросы из всех квизов сразу — проверить, что осталось в голове перед экзаменом."
      }
    />
  );

  if (!running) {
    return (
      <div className="space-y-6">
        {header}
        {filled.length === 0 ? (
          <EmptyState
            title="Квизов по предмету пока нет"
            description="Тест собирается из квизов под конспектами."
          />
        ) : (
          <SubjectTest
            path={path}
            count={DEFAULT_QUESTIONS}
            max={MAX_QUESTIONS}
            quizzes={filled.map((q) => ({
              id: q.id,
              slug: q.slug,
              title: q.title,
              questions: q.questionsCount,
              href: q.noteSlug
                ? `/notes/${q.subjectSlug}/${q.noteSlug}#quiz-${q.slug}`
                : null,
            }))}
          />
        )}
      </div>
    );
  }

  const refs = first(query.only).split(",").filter(Boolean);
  const wanted = Number.parseInt(first(query.n), 10) || DEFAULT_QUESTIONS;
  // Для повтора ошибок нужны только те квизы, где они есть.
  const ids = new Set(refs.map((r) => Number(r.split(".", 1)[0])));
  const full = (
    await Promise.all(
      filled
        .filter((q) => refs.length === 0 || ids.has(q.id))
        .map((q) => getQuiz(q.slug).catch(() => null)),
    )
  ).filter((q) => q !== null);
  const sample = sampleQuestions(full, {
    seed,
    count: Math.min(MAX_QUESTIONS, Math.max(1, wanted)),
    only: refs.length > 0 ? new Set(refs) : undefined,
  });
  const questions = sample.map((s) => s.question);

  return (
    <div className="space-y-6">
      {header}
      {questions.length === 0 ? (
        <EmptyState
          title="Этих вопросов больше нет"
          description="Квизы с тех пор поменялись — соберите новый набор."
          action={
            <Button size="sm" render={<Link href={path} />}>
              К тесту
            </Button>
          }
        />
      ) : (
        <QuizPlayer
          // Новый набор — новое прохождение с первого вопроса.
          key={`${seed}:${first(query.only)}`}
          quiz={{
            slug: `subject:${subject.slug}`,
            title: subject.name,
            description: "",
            shuffleQuestions: true,
            shuffleOptions: true,
            questions,
            noteSlug: "",
            noteTitle: "",
            subjectSlug: subject.slug,
          }}
          rendered={await renderQuestions(questions)}
          origin={Object.fromEntries(
            sample.map((s) => [s.question.id, s.origin]),
          )}
          resultAction={
            <Button
              variant="outline"
              render={<Link href={path} prefetch={false} />}
            >
              <ShuffleIcon data-icon="inline-start" />
              Новый набор
            </Button>
          }
        />
      )}
    </div>
  );
}
