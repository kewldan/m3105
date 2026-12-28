"use client";

import {
  CheckIcon,
  EyeIcon,
  FileTextIcon,
  LayersIcon,
  RotateCcwIcon,
  TimerIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Progress as ProgressBar } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plural } from "@/lib/format";
import {
  KNOWN,
  type Progress,
  pickCards,
  readProgress,
  writeProgress,
} from "@/lib/teormin-progress";
import { cn } from "@/lib/utils";

type Card = {
  id: string;
  number: string;
  title: string;
  topic: string;
  answer: ReactNode;
};

/**
 * `ticket` — как на экзамене: все вопросы сразу, время идёт, ответы на бумаге;
 * `check` — сверка билета с ответами; `cards` — по одному вопросу без времени.
 */
type Phase = "setup" | "ticket" | "check" | "cards" | "result";

/** На экзамене по линалу 7 вопросов за 35 минут — пять на вопрос. */
const MINUTES_EACH = 5;
const COUNTS = [5, 7, 10, 15];
const DEFAULT_COUNT = 7;

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function CardTitle({ card }: { card: Card }) {
  return (
    <>
      {card.number ? (
        <span className="mr-1.5 text-muted-foreground tabular-nums">
          {card.number}.
        </span>
      ) : null}
      {card.title}
    </>
  );
}

/** Two self-assessment buttons under an answer. */
function Verdict({
  value,
  onPick,
  hints = false,
}: {
  value?: boolean;
  onPick: (known: boolean) => void;
  hints?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        aria-pressed={value === false}
        className={cn(
          value === false &&
            "border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300",
        )}
        onClick={() => onPick(false)}
      >
        <XIcon data-icon="inline-start" />
        Не знаю
        {hints ? <Kbd className="ml-1 hidden sm:inline-flex">1</Kbd> : null}
      </Button>
      <Button
        variant="outline"
        aria-pressed={value === true}
        className={cn(
          value === true &&
            "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        )}
        onClick={() => onPick(true)}
      >
        <CheckIcon data-icon="inline-start" />
        Знаю
        {hints ? <Kbd className="ml-1 hidden sm:inline-flex">2</Kbd> : null}
      </Button>
    </div>
  );
}

export function TeorminTrainer({
  cards,
  storageKey,
}: {
  cards: Card[];
  storageKey: string;
}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [count, setCount] = useState(Math.min(DEFAULT_COUNT, cards.length));
  const [progress, setProgress] = useState<Progress>({});
  const [set, setSet] = useState<Card[]>([]);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => setProgress(readProgress(storageKey)), [storageKey]);

  // Время билета вышло — сразу к ответам, как на экзамене сдают листы.
  useEffect(() => {
    if (phase !== "ticket") return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) setPhase("check");
    }, 250);
    return () => clearInterval(id);
  }, [phase, endsAt]);

  const known = cards.filter((c) => (progress[c.id] ?? 0) >= KNOWN).length;
  const missed = cards.filter((c) => progress[c.id] === 0);
  const counts = [...COUNTS.filter((n) => n < cards.length), cards.length];

  const scrollTop = () =>
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const begin = (mode: "ticket" | "cards", picked: Card[]) => {
    const t = Date.now();
    setSet(picked);
    setMarks({});
    setIndex(0);
    setOpen(false);
    setNow(t);
    setEndsAt(t + picked.length * MINUTES_EACH * 60_000);
    setPhase(mode);
    scrollTop();
  };

  /** Saves the marks of a finished set: one step of progress per card. */
  const finish = (final: Record<string, boolean>) => {
    const next = { ...progress };
    for (const [id, ok] of Object.entries(final)) {
      next[id] = ok ? (next[id] ?? 0) + 1 : 0;
    }
    setProgress(next);
    writeProgress(storageKey, next);
    setMarks(final);
    setPhase("result");
    scrollTop();
  };

  const card = set[index];
  const answerCard = (ok: boolean) => {
    if (!card) return;
    const next = { ...marks, [card.id]: ok };
    if (index + 1 >= set.length) {
      finish(next);
      return;
    }
    setMarks(next);
    setIndex(index + 1);
    setOpen(false);
    scrollTop();
  };

  // Пробел открывает ответ, 1 и 2 — оценка себе.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e) => {
      if (phase !== "cards" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " && !open) {
        e.preventDefault();
        setOpen(true);
      } else if (open && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        answerCard(e.key === "2");
      }
    };
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const wrong = set.filter((c) => marks[c.id] === false);
  const checked = set.filter((c) => c.id in marks).length;

  return (
    <div ref={top} className="max-w-3xl scroll-mt-24 space-y-6">
      {phase === "setup" ? (
        <>
          <section className="space-y-3 rounded-2xl border bg-card p-5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <h2 className="font-medium">Выучено</h2>
              <span className="text-muted-foreground tabular-nums">
                {known} из {cards.length}
              </span>
            </div>
            <ProgressBar
              value={(known / cards.length) * 100}
              aria-label="Выученные вопросы"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Вопрос выучен после двух «знаю» подряд. Прогресс хранится в этом
                браузере.
              </span>
              {Object.keys(progress).length > 0 ? (
                <button
                  type="button"
                  className="underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => {
                    setProgress({});
                    writeProgress(storageKey, {});
                  }}
                >
                  Начать заново
                </button>
              ) : null}
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-medium">Сколько вопросов</h2>
            <ToggleGroup
              value={[String(count)]}
              onValueChange={(v) => {
                if (v[0]) setCount(Number(v[0]));
              }}
              variant="outline"
              spacing={0}
              aria-label="Сколько вопросов"
            >
              {counts.map((n) => (
                <ToggleGroupItem
                  key={n}
                  value={String(n)}
                  className="px-4 aria-pressed:bg-muted data-pressed:bg-muted"
                >
                  {n === cards.length ? `Все ${n}` : n}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                <FileTextIcon className="size-4 text-primary" aria-hidden />
                Билет на время
              </h2>
              <p className="flex-1 text-sm text-muted-foreground text-pretty">
                Все вопросы сразу и {count * MINUTES_EACH}{" "}
                {plural(count * MINUTES_EACH, "минута", "минуты", "минут")} — по{" "}
                {MINUTES_EACH} на вопрос. Пишите на бумаге, потом сверьтесь.
              </p>
              <Button
                onClick={() =>
                  begin("ticket", pickCards(cards, count, progress))
                }
              >
                <TimerIcon data-icon="inline-start" />
                Начать билет
              </Button>
            </section>
            <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                <LayersIcon className="size-4 text-primary" aria-hidden />
                Карточки
              </h2>
              <p className="flex-1 text-sm text-muted-foreground text-pretty">
                По одному вопросу без времени: вспомнили, открыли ответ,
                отметили, знаете ли.
              </p>
              <Button
                variant="outline"
                onClick={() =>
                  begin("cards", pickCards(cards, count, progress))
                }
              >
                <LayersIcon data-icon="inline-start" />
                Начать карточки
              </Button>
            </section>
          </div>
          {missed.length > 0 ? (
            <Button variant="outline" onClick={() => begin("cards", missed)}>
              <RotateCcwIcon data-icon="inline-start" />
              Повторить незнакомые ({missed.length})
            </Button>
          ) : null}
        </>
      ) : null}

      {phase === "ticket" ? (
        <section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Билет</h2>
            <span
              role="timer"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold tabular-nums",
                endsAt - now < MINUTES_EACH * 60_000
                  ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                  : "bg-muted",
              )}
            >
              <TimerIcon className="size-4" aria-hidden />
              {fmtClock(endsAt - now)}
            </span>
          </div>
          <ol className="space-y-3">
            {set.map((c) => (
              <li key={c.id} className="font-medium text-pretty">
                <CardTitle card={c} />
                {c.topic ? (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {c.topic}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button
              onClick={() => {
                setPhase("check");
                scrollTop();
              }}
            >
              <EyeIcon data-icon="inline-start" />
              Проверить себя
            </Button>
            <Button variant="ghost" onClick={() => setPhase("setup")}>
              Выйти
            </Button>
          </div>
        </section>
      ) : null}

      {phase === "check" ? (
        <>
          <p className="text-sm text-muted-foreground text-pretty">
            Сверьте каждое условие с тем, что написали: пропущенная оговорка —
            это «не знаю».
          </p>
          {set.map((c) => (
            <section
              key={c.id}
              className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6"
            >
              <h2 className="text-lg font-semibold text-pretty">
                <CardTitle card={c} />
              </h2>
              {c.answer}
              <Verdict
                value={marks[c.id]}
                onPick={(ok) => setMarks({ ...marks, [c.id]: ok })}
              />
            </section>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              disabled={checked < set.length}
              onClick={() => finish(marks)}
            >
              К результату
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">
              Отмечено {checked} из {set.length}
            </span>
          </div>
        </>
      ) : null}

      {phase === "cards" && card ? (
        <section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="tabular-nums">
              {index + 1} из {set.length}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => (checked > 0 ? finish(marks) : setPhase("setup"))}
            >
              Закончить
            </Button>
          </div>
          <div className="space-y-1">
            {card.topic ? (
              <div className="text-xs font-medium text-primary">
                {card.topic}
              </div>
            ) : null}
            <h2 className="text-xl font-semibold text-pretty">
              <CardTitle card={card} />
            </h2>
          </div>
          {open ? (
            <>
              <div className="border-t pt-4">{card.answer}</div>
              <Verdict onPick={answerCard} hints />
            </>
          ) : (
            <Button size="lg" onClick={() => setOpen(true)}>
              <EyeIcon data-icon="inline-start" />
              Показать ответ
              <Kbd className="ml-1 hidden sm:inline-flex">пробел</Kbd>
            </Button>
          )}
        </section>
      ) : null}

      {phase === "result" ? (
        <section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-7">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold tabular-nums">
              {checked - wrong.length} из {checked}
            </h2>
            <p className="text-sm text-muted-foreground">
              {wrong.length === 0
                ? "Без ошибок."
                : "Незнакомые вопросы будут попадаться чаще."}{" "}
              Всего выучено {known} из {cards.length}.
            </p>
          </div>
          {wrong.length > 0 ? (
            <ul className="space-y-1.5 text-sm">
              {wrong.map((c) => (
                <li key={c.id} className="flex gap-2">
                  <XIcon
                    className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden
                  />
                  <span>
                    <CardTitle card={c} />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {wrong.length > 0 ? (
              <Button onClick={() => begin("cards", wrong)}>
                <RotateCcwIcon data-icon="inline-start" />
                Повторить незнакомые
              </Button>
            ) : null}
            <Button
              variant={wrong.length > 0 ? "outline" : "default"}
              onClick={() => {
                setPhase("setup");
                scrollTop();
              }}
            >
              Ещё набор
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
