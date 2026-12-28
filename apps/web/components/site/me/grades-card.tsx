"use client";

import { TrophyIcon } from "lucide-react";
import Link from "next/link";

import { ExamForecast } from "@/components/site/grades/exam-forecast";
import { PendingTheory } from "@/components/site/grades/lab-stats";
import { LabStrip } from "@/components/site/grades/lab-strip";
import { LetterChip } from "@/components/site/grades/letter-chip";
import { PartBars } from "@/components/site/grades/part-bars";
import { ScoreRing } from "@/components/site/grades/score-ring";
import { ProfileCard as Card } from "@/components/site/me/card";
import { SubjectBadge } from "@/components/site/subject-badge";
import { Button } from "@/components/ui/button";
import type { MeResponse, MyGrade, Place } from "@/lib/api/types";
import { fmtRelative } from "@/lib/format";
import { fmtScore, toNextLetter } from "@/lib/grades";

function PlaceChip({ place, label }: { place: Place; label: string }) {
  if (place.size === 0) return null;
  return (
    <span className="inline-flex items-baseline gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
      <span className="font-semibold tabular-nums">
        {place.rank === 1 ? "🥇 " : ""}
        {place.rank}
      </span>
      <span className="text-muted-foreground">
        из {place.size} {label}
      </span>
    </span>
  );
}

function GradeRow({ g }: { g: MyGrade }) {
  const next = toNextLetter(g.total, g.source.maxTotal, g.source.passFail);
  return (
    <li className="flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-start">
      <ScoreRing
        total={g.total}
        max={g.source.maxTotal}
        color={g.source.subjectColor}
        size={88}
        className="self-center sm:self-start"
      />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <SubjectBadge
            name={g.source.title}
            color={g.source.subjectColor}
            icon={g.source.subjectIcon}
            size="md"
          />
          <LetterChip
            total={g.total}
            max={g.source.maxTotal}
            passFail={g.source.passFail}
          />
          {next ? (
            <span className="text-xs text-muted-foreground">
              до {next.letter} — {fmtScore(next.points)}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {g.source.membersOnly ? (
            <PlaceChip place={g.course} label="в таблице" />
          ) : (
            <>
              <PlaceChip place={g.inGroup} label="в группе" />
              <PlaceChip place={g.course} label="на курсе" />
            </>
          )}
          <PlaceChip place={g.site} label="на сайте" />
        </div>
        <PendingTheory
          labs={g.labs}
          total={g.total}
          max={g.source.maxTotal}
          passFail={g.source.passFail}
        />
        <LabStrip
          columns={g.source.columns}
          parts={g.parts}
          labs={g.labs}
          color={g.source.subjectColor}
          className="lg:grid-cols-3"
        />
        <PartBars
          columns={g.source.columns.filter((c) => !(c.key in g.labs))}
          parts={g.parts}
          pending={g.pending}
          bars={g.bars}
          color={g.source.subjectColor}
        />
        <ExamForecast total={g.total} parts={g.parts} source={g.source} />
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>Менялись {fmtRelative(g.changedAt)}</span>
          {g.bars ? (
            <span>с баллами из БАРС</span>
          ) : g.source.syncedAt ? (
            <span>сверено с таблицей {fmtRelative(g.source.syncedAt)}</span>
          ) : null}
          <Link
            href={`/grades?source=${g.source.id}`}
            className="font-medium text-foreground underline-offset-2 hover:underline"
          >
            Рейтинг
          </Link>
        </div>
      </div>
    </li>
  );
}

/** Scores from the sheets linked by ISU number, with places in the rating. */
export function GradesCard({ me }: { me: MeResponse }) {
  const linked = me.user.isu !== "";

  return (
    <Card
      title="Баллы"
      icon={TrophyIcon}
      action={
        <div className="flex gap-1">
          {linked && me.user.approved ? (
            <Button
              variant="ghost"
              size="sm"
              render={<Link href="/grades/badges" />}
            >
              Для GitHub
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" render={<Link href="/grades" />}>
            Рейтинг
          </Button>
        </div>
      }
    >
      {!linked ? (
        <p className="text-sm text-muted-foreground text-pretty">
          У аккаунта нет номера ИСУ, поэтому баллы не найти. Напишите
          администратору: он привяжет вас к строке списка курса.
        </p>
      ) : me.grades.length === 0 ? (
        <p className="text-sm text-muted-foreground text-pretty">
          В таблицах пока нет строки с номером {me.user.isu}. Баллы появятся
          после ближайшей синхронизации, если вы есть в таблице предмета.
        </p>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3">
            {me.grades.map((g) => (
              <GradeRow key={g.source.id} g={g} />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">ИСУ {me.user.isu}</p>
        </div>
      )}
    </Card>
  );
}
