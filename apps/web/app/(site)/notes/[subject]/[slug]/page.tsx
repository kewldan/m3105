import {
  CalendarIcon,
  ChevronRightIcon,
  DumbbellIcon,
  PenLineIcon,
  SparklesIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AudienceBadge } from "@/components/site/audience/audience-badge";
import {
  breadcrumbs,
  JsonLd,
  learningResource,
} from "@/components/site/json-ld";
import { MdxBody } from "@/components/site/mdx-content";
import { CourseOutline } from "@/components/site/notes/course-outline";
import { ExportPdfButton } from "@/components/site/notes/export-pdf";
import { NoteNav } from "@/components/site/notes/note-nav";
import { ReadingProgress } from "@/components/site/notes/reading-progress";
import { RememberNote } from "@/components/site/notes/remember-note";
import { NoteQuizzes } from "@/components/site/quiz/note-quizzes";
import { CommentsSection } from "@/components/site/social/comments-section";
import { SubjectBadge } from "@/components/site/subject-badge";
import { Toc } from "@/components/site/toc";
import { Button } from "@/components/ui/button";
import { isNotFound } from "@/lib/api/client";
import { cookieHeader } from "@/lib/api/cookies";
import { getComments, getNote, getNotes } from "@/lib/api/public";
import type { NoteResponse } from "@/lib/api/types";
import { getViewerScope } from "@/lib/api/viewer";
import { fmtDateOnly, plural } from "@/lib/format";
import { renderMdx } from "@/lib/mdx/render";
import { noteKind } from "@/lib/notes";
import { absoluteUrl, metaText, pageMetadata, SITE_NAME } from "@/lib/seo";
import { parseTeormin } from "@/lib/teormin";

type Params = Promise<{ subject: string; slug: string }>;

const load = cache(
  async (
    subject: string,
    slug: string,
    forGroup = "",
  ): Promise<NoteResponse | null> => {
    try {
      return await getNote(subject, slug, forGroup);
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  },
);

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { subject, slug } = await params;
  const note = await load(subject, slug);
  if (!note) notFound();
  return pageMetadata({
    title: `${note.title} — ${note.subjectName}`,
    description:
      metaText(note.summary) || `Конспект по предмету «${note.subjectName}».`,
    path: `/notes/${note.subjectSlug}/${note.slug}`,
    markdown: true,
    type: "article",
    publishedTime: note.lectureDate ?? note.createdAt,
    modifiedTime: note.updatedAt,
    section: note.subjectName,
    tags: [note.subjectName, "конспект"],
    image: `/og/note/${note.subjectSlug}/${note.slug}`,
  });
}

export default async function NotePage({ params }: { params: Params }) {
  const { subject, slug } = await params;
  const scope = await getViewerScope();
  const [note, siblings] = await Promise.all([
    load(subject, slug, scope.forGroup),
    getNotes(subject, scope.forGroup).catch(() => []),
  ]);
  if (!note) notFound();
  const [rendered, comments] = await Promise.all([
    renderMdx(note.content),
    getComments("note", note.id, await cookieHeader()),
  ]);
  const outlineSubject = {
    slug: note.subjectSlug,
    name: note.subjectName,
    color: note.subjectColor,
    icon: note.subjectIcon,
  };
  const hasOutline = siblings.length > 1;
  const kind = noteKind(note.title);
  const questions = parseTeormin(note.content).length;

  const noteUrl = absoluteUrl(`/notes/${note.subjectSlug}/${note.slug}`);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          ...learningResource({
            path: `/notes/${note.subjectSlug}/${note.slug}`,
            kind: "Конспект",
            image: `/og/note/${note.subjectSlug}/${note.slug}`,
          }),
          headline: note.title,
          description: metaText(note.summary) || undefined,
          url: noteUrl,
          inLanguage: "ru",
          datePublished: note.lectureDate ?? note.createdAt,
          dateModified: note.updatedAt,
          articleSection: note.subjectName,
          author: { "@type": "Organization", name: SITE_NAME },
          publisher: { "@type": "Organization", name: SITE_NAME },
          isPartOf: {
            "@type": "Course",
            name: note.subjectName,
            url: absoluteUrl(`/subjects/${note.subjectSlug}`),
          },
        }}
      />
      <JsonLd
        data={breadcrumbs([
          { name: "Конспекты", url: absoluteUrl("/notes") },
          {
            name: note.subjectName,
            url: absoluteUrl(`/subjects/${note.subjectSlug}`),
          },
          { name: note.title, url: noteUrl },
        ])}
      />
      <ReadingProgress />
      <RememberNote note={note} />
      <article className="space-y-8">
        <header className="animate-rise space-y-4">
          <nav
            aria-label="Хлебные крошки"
            className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground print:hidden"
          >
            <Link
              href="/notes"
              className="transition-colors hover:text-foreground"
            >
              Конспекты
            </Link>
            <ChevronRightIcon className="size-3.5" />
            <Link
              href={`/notes?subject=${encodeURIComponent(note.subjectSlug)}`}
              className="truncate transition-colors hover:text-foreground"
            >
              {note.subjectName}
            </Link>
          </nav>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <SubjectBadge
              name={note.subjectName}
              color={note.subjectColor}
              icon={note.subjectIcon}
              slug={note.subjectSlug}
            />
            {kind ? (
              <span className="font-medium text-primary">{kind}</span>
            ) : null}
            <AudienceBadge audience={note.audience} />
            {note.lectureDate ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <CalendarIcon className="size-3.5" />
                {fmtDateOnly(note.lectureDate)}
              </span>
            ) : null}
            <ExportPdfButton
              fileName={`${note.subjectName} — ${note.title}`}
              className="ml-auto"
            />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-balance break-words sm:text-4xl">
            {note.title}
          </h1>
          {note.summary ? (
            <p className="max-w-2xl text-lg text-muted-foreground text-pretty">
              {note.summary}
            </p>
          ) : null}
          {note.authorName ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <PenLineIcon className="size-4" aria-hidden />
              Автор конспекта: {note.authorName}
            </p>
          ) : null}
        </header>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-10">
          <div className="min-w-0 space-y-8">
            {questions > 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center print:hidden">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">Тренажёр теормина</div>
                  <p className="text-sm text-muted-foreground">
                    {questions}{" "}
                    {plural(questions, "вопрос", "вопроса", "вопросов")} из
                    этого конспекта: билет на время или карточки.
                  </p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 self-start sm:self-center"
                  render={
                    <Link
                      href={`/notes/${note.subjectSlug}/${note.slug}/trainer`}
                    />
                  }
                >
                  <DumbbellIcon data-icon="inline-start" />
                  Проверить себя
                </Button>
              </div>
            ) : null}
            {hasOutline ? (
              <CourseOutline
                notes={siblings}
                currentId={note.id}
                subject={outlineSubject}
                variant="inline"
                className="lg:hidden print:hidden"
              />
            ) : null}
            <Toc
              items={rendered.toc}
              variant="inline"
              className="lg:hidden print:hidden"
            />
            <div className="animate-fade-in" data-note-body>
              <MdxBody rendered={rendered} />
            </div>
            <p className="hidden border-t pt-3 text-xs text-muted-foreground print:block">
              Актуальная версия: {noteUrl}
            </p>
            <div className="space-y-8 print:hidden">
              <NoteQuizzes quizzes={note.quizzes} />
              <NoteNav prev={note.prev} next={note.next} />
              <CommentsSection
                target="note"
                targetId={note.id}
                initial={comments}
                className="border-t pt-8"
              />
            </div>
          </div>
          <aside className="hidden lg:block print:hidden">
            <div className="thin-scrollbar sticky top-24 max-h-[calc(100vh-7rem)] space-y-6 overflow-y-auto pr-2">
              {hasOutline ? (
                <CourseOutline
                  notes={siblings}
                  currentId={note.id}
                  subject={outlineSubject}
                />
              ) : null}
              <Toc items={rendered.toc} />
              {note.quizzes.length > 0 ? (
                <div className="border-t pt-4">
                  <a
                    href="#quiz"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <SparklesIcon className="size-3.5" />
                    Проверь себя
                  </a>
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </article>
    </>
  );
}
