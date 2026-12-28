import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { MdxBody } from "@/components/site/mdx-content";
import { PageHeader } from "@/components/site/page-header";
import { TeorminTrainer } from "@/components/site/teormin/trainer";
import { isNotFound } from "@/lib/api/client";
import { getNote } from "@/lib/api/public";
import type { NoteResponse } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { renderMdx } from "@/lib/mdx/render";
import { pageMetadata } from "@/lib/seo";
import { parseTeormin } from "@/lib/teormin";

type Props = { params: Promise<{ subject: string; slug: string }> };

const load = cache(
  async (subject: string, slug: string): Promise<NoteResponse> => {
    try {
      return await getNote(subject, slug);
    } catch (err) {
      if (isNotFound(err)) notFound();
      throw err;
    }
  },
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { subject, slug } = await params;
  const note = await load(subject, slug);
  return pageMetadata({
    title: `Тренажёр теормина — ${note.subjectName}`,
    description: `Случайные вопросы теормина по предмету «${note.subjectName}»: билет на время и карточки с ответами.`,
    path: `/notes/${note.subjectSlug}/${note.slug}/trainer`,
    // Те же вопросы, что в конспекте: в поиске нужен он.
    noindex: true,
  });
}

export default async function TrainerPage({ params }: Props) {
  const { subject, slug } = await params;
  const note = await load(subject, slug);
  const cards = parseTeormin(note.content);
  if (cards.length === 0) notFound();
  const rendered = await Promise.all(cards.map((c) => renderMdx(c.body)));
  const notePath = `/notes/${note.subjectSlug}/${note.slug}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-1">
            <span>{note.subjectName}</span>
            <ChevronRightIcon className="size-3.5" aria-hidden />
            <Link href={notePath} className="hover:underline">
              {note.title}
            </Link>
          </span>
        }
        title="Тренажёр теормина"
        description={`${cards.length} ${plural(cards.length, "вопрос", "вопроса", "вопросов")} из конспекта. Чаще попадаются те, которые вы ещё не знаете.`}
      />
      <TeorminTrainer
        storageKey={`${note.subjectSlug}/${note.slug}`}
        cards={cards.map((c, i) => ({
          id: c.id,
          number: c.number,
          title: c.title,
          topic: c.topic,
          answer: <MdxBody rendered={rendered[i]} />,
        }))}
      />
    </div>
  );
}
