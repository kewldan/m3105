import type { Metadata } from "next";
import { ScopeSwitch } from "@/components/site/audience/scope-switch";
import { EmptyState } from "@/components/site/empty-state";
import { Stagger, StaggerItem } from "@/components/site/motion";
import { PageHeader } from "@/components/site/page-header";
import { Section } from "@/components/site/section";
import { SubjectCard } from "@/components/site/subjects/subject-card";
import { getSettings, getSubjects } from "@/lib/api/public";
import type { SubjectWithCounts } from "@/lib/api/types";
import { getViewerScope } from "@/lib/api/viewer";
import { splitBySemester } from "@/lib/semester";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Предметы",
  description:
    "Все предметы семестра: преподаватели, лабораторные, конспекты и квизы по каждому курсу.",
  path: "/subjects",
  markdown: true,
});

function SubjectGrid({ subjects }: { subjects: SubjectWithCounts[] }) {
  return (
    <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {subjects.map((s) => (
        <StaggerItem key={s.id} className="h-full">
          <SubjectCard subject={s} />
        </StaggerItem>
      ))}
    </Stagger>
  );
}

export default async function SubjectsPage() {
  const scope = await getViewerScope();
  const [subjects, site] = await Promise.all([
    getSubjects(scope.forGroup),
    getSettings(),
  ]);
  const { current, archive } = splitBySemester(
    subjects,
    site.settings.semester,
  );
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${site.settings.semester} семестр`}
        title="Предметы"
        description="Выберите предмет, чтобы увидеть его лабы, конспекты и квизы."
        actions={<ScopeSwitch group={scope.group} all={scope.all} />}
      />
      {current.length === 0 ? (
        <EmptyState
          title="Предметов пока нет"
          description="Список появится, как только его заполнят в админке."
        />
      ) : (
        <SubjectGrid subjects={current} />
      )}
      {archive.map((g) => (
        <Section
          key={g.semester}
          title={`${g.semester} семестр`}
          className="pt-4"
        >
          <SubjectGrid subjects={g.subjects} />
        </Section>
      ))}
    </div>
  );
}
