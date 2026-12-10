"use client";

import {
  CircleDashedIcon,
  FlagIcon,
  GraduationCapIcon,
  type LucideIcon,
  ShieldCheckIcon,
  TargetIcon,
} from "lucide-react";
import { Fragment, useEffect, useId, useState } from "react";

import type { GradeSourceSummary } from "@/lib/api/types";
import { fmtScore, type StandingTier } from "@/lib/grades";
import type { Insight as InsightData, TipKind } from "@/lib/grades-insight";
import { subjectColor } from "@/lib/subject-colors";
import { cn } from "@/lib/utils";

import "./insight.css";

const TONE: Record<StandingTier, string> = {
  top: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  ahead: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  middle: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  behind: "bg-orange-500/12 text-orange-700 dark:text-orange-300",
  far: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
};

const TIP_ICON: Record<TipKind, LucideIcon> = {
  theory: GraduationCapIcon,
  pending: ShieldCheckIcon,
  missing: CircleDashedIcon,
  next: FlagIcon,
  weak: TargetIcon,
};

type Token = { text: string; strong: boolean };

/** Words of a paragraph, keeping **bold** and the spaces after each word. */
function tokenize(text: string): Token[] {
  return text.split("**").flatMap((chunk, i) =>
    (chunk.match(/\S+\s*|\s+/g) ?? []).map((w) => ({
      text: w,
      strong: i % 2 === 1,
    })),
  );
}

/** A pause that reads like typing: longer words and sentence ends wait more. */
function delayAfter(t: Token): number {
  const word = t.text.trim();
  if (/[.!?…:]$/.test(word)) return 150;
  if (/[,—]$/.test(word)) return 70;
  return 22 + Math.min(word.length, 12) * 4;
}

function Marked({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {text.split("**").map((chunk, i) =>
        i % 2 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: chunks are positional.
          <strong key={i} className="font-semibold text-foreground">
            {chunk}
          </strong>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: chunks are positional.
          <Fragment key={i}>{chunk}</Fragment>
        ),
      )}
    </span>
  );
}

/**
 * The «ИИ» mark: a soft four-point spark with a small one beside it, both
 * in the violet → blue → green gradient of the frame. While the note is
 * being «written» the big spark turns and breathes, the small one twinkles.
 */
function AiMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("insight-mark", className)}
      aria-hidden
    >
      <defs>
        <linearGradient
          id={`${id}-g`}
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="oklch(0.7 0.21 295)" />
          <stop offset="0.55" stopColor="oklch(0.72 0.16 235)" />
          <stop offset="1" stopColor="oklch(0.8 0.16 165)" />
        </linearGradient>
        <radialGradient
          id={`${id}-h`}
          cx="9"
          cy="9"
          r="8"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="white" stopOpacity="0.55" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="insight-mark-main">
        <path
          d="M10 2.5c.55 4.3 3.2 6.95 7.5 7.5-4.3.55-6.95 3.2-7.5 7.5-.55-4.3-3.2-6.95-7.5-7.5 4.3-.55 6.95-3.2 7.5-7.5Z"
          fill={`url(#${id}-g)`}
        />
        <path
          d="M10 2.5c.55 4.3 3.2 6.95 7.5 7.5-4.3.55-6.95 3.2-7.5 7.5-.55-4.3-3.2-6.95-7.5-7.5 4.3-.55 6.95-3.2 7.5-7.5Z"
          fill={`url(#${id}-h)`}
        />
      </g>
      <path
        className="insight-mark-small"
        d="M18.5 14.5c.25 1.9 1.1 2.75 3 3-1.9.25-2.75 1.1-3 3-.25-1.9-1.1-2.75-3-3 1.9-.25 2.75-1.1 3-3Z"
        fill={`url(#${id}-g)`}
      />
    </svg>
  );
}

type Phase = "pending" | "thinking" | "writing" | "done";

const THINK_STEP = 600;
const storageKey = (sourceId: number) => `grades-insight:${sourceId}`;

/**
 * «Разбор»: the verdict on the student's place written out like a generated
 * note. It is «generated» only when the student's own scores change (the
 * signature differs from the one seen last time); otherwise, and with
 * reduced motion, it is shown at once.
 */
export function Insight({
  insight,
  sourceId,
  color,
}: {
  insight: InsightData;
  sourceId: number;
  color: GradeSourceSummary["subjectColor"];
}) {
  const [phase, setPhase] = useState<Phase>("pending");
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(0);
  const [animated, setAnimated] = useState(false);
  const paragraphs = insight.paragraphs.map(tokenize);
  const tokens = paragraphs.flat();
  const signature = insight.signature;

  useEffect(() => {
    const key = storageKey(sourceId);
    let seen = false;
    try {
      seen = localStorage.getItem(key) === signature;
    } catch {}
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (seen || reduce) {
      setPhase("done");
      setAnimated(false);
      return;
    }
    setAnimated(true);
    setShown(0);
    setStep(0);
    setPhase("thinking");
    const timers = [1, 2].map((i) =>
      window.setTimeout(() => setStep(i), THINK_STEP * i),
    );
    timers.push(window.setTimeout(() => setPhase("writing"), THINK_STEP * 3));
    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [signature, sourceId]);

  useEffect(() => {
    if (phase !== "writing") return;
    if (shown >= tokens.length) {
      setPhase("done");
      return;
    }
    const t = window.setTimeout(
      () => setShown((n) => n + 1),
      shown === 0 ? 260 : delayAfter(tokens[shown - 1]),
    );
    return () => window.clearTimeout(t);
  }, [phase, shown, tokens]);

  useEffect(() => {
    if (phase !== "done") return;
    try {
      localStorage.setItem(storageKey(sourceId), signature);
    } catch {}
  }, [phase, signature, sourceId]);

  const live = phase === "thinking" || phase === "writing";
  const done = phase === "done";
  const c = subjectColor(color);
  const s = insight.course;
  const parts = [
    { key: "below", n: s.below, cls: c.dot, label: "вы обогнали" },
    {
      key: "level",
      n: s.level,
      cls: cn(c.dot, "opacity-40"),
      label: "на вашем уровне",
    },
    {
      key: "above",
      n: s.above,
      cls: "bg-muted-foreground/25",
      label: "впереди",
    },
  ];
  // Слова до этого номера уже «напечатаны»; в покое — все сразу.
  const limit = phase === "writing" ? shown : tokens.length;
  let index = 0;

  return (
    <div
      className={cn(
        "insight-root relative rounded-2xl p-px",
        phase === "pending" && "invisible",
      )}
      data-live={live}
    >
      <div className="insight-glow" aria-hidden />
      <div className="insight-frame absolute inset-0 rounded-2xl" aria-hidden />
      <div className="relative space-y-3 rounded-[calc(var(--radius-2xl)-1px)] bg-card p-4">
        <div className="flex items-center gap-2">
          <AiMark className="size-6 shrink-0" />
          <span className="insight-label text-sm font-semibold tracking-tight">
            ИИ-разбор
          </span>
          {live ? (
            <button
              type="button"
              onClick={() => setPhase("done")}
              className="ml-auto rounded-full px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Показать сразу
            </button>
          ) : (
            <span
              className={cn(
                "ml-auto rounded-full px-2 py-0.5 text-xs font-medium",
                TONE[insight.tier],
                animated && "insight-rise",
              )}
            >
              {insight.advice}
            </span>
          )}
        </div>

        {phase === "thinking" ? (
          <div className="space-y-2 py-1" aria-live="polite">
            <p className="insight-shimmer text-sm">{insight.thinking[step]}</p>
            <div className="space-y-1.5" aria-hidden>
              {[92, 78, 54].map((w, i) => (
                <div
                  key={w}
                  className="insight-skeleton h-2.5 rounded-full"
                  style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }}
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            <h3
              className={cn(
                "text-lg leading-tight font-semibold text-balance",
                animated && "insight-rise",
              )}
            >
              {insight.title}
            </h3>
            <div
              className="space-y-2 text-sm leading-relaxed text-pretty text-muted-foreground"
              aria-live={live ? "polite" : undefined}
            >
              {paragraphs.map((words, p) => {
                const start = index;
                index += words.length;
                if (start >= limit && p > 0) return null;
                const visible = words.slice(0, Math.max(0, limit - start));
                const last = start + visible.length === limit && !done;
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs are positional.
                  <p key={p}>
                    {visible.map((t, i) => (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: words are positional.
                        key={i}
                        className={cn(
                          t.strong && "font-semibold text-foreground",
                          phase === "writing" && "insight-word",
                        )}
                      >
                        {t.text}
                      </span>
                    ))}
                    {last ? (
                      <span className="insight-caret" aria-hidden />
                    ) : null}
                  </p>
                );
              })}
            </div>

            {done ? (
              <>
                {insight.tips.length ? (
                  <div className="space-y-2">
                    <p
                      className={cn(
                        "text-xs font-medium text-muted-foreground",
                        animated && "insight-rise",
                      )}
                    >
                      {insight.tipsIntro}
                    </p>
                    <ul className="space-y-1.5">
                      {insight.tips.map((tip, i) => {
                        const Icon = TIP_ICON[tip.kind];
                        return (
                          <li
                            key={`${tip.kind}:${tip.label}`}
                            className={cn(
                              "flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2",
                              animated && "insight-rise",
                            )}
                            style={
                              animated
                                ? { animationDelay: `${120 + i * 110}ms` }
                                : undefined
                            }
                          >
                            <span
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-lg",
                                c.badge,
                              )}
                              aria-hidden
                            >
                              <Icon className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium">
                                {tip.label}
                              </span>
                              <Marked
                                text={tip.note}
                                className="block text-xs text-muted-foreground text-pretty"
                              />
                            </span>
                            <span
                              className="shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300"
                              title="Примерно столько баллов это даст"
                            >
                              +{fmtScore(tip.gain)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : insight.closing ? (
                  <p
                    className={cn(
                      "text-sm text-muted-foreground",
                      animated && "insight-rise",
                    )}
                  >
                    {insight.closing}
                  </p>
                ) : null}

                <div
                  className={cn(animated && "insight-rise")}
                  style={animated ? { animationDelay: "350ms" } : undefined}
                >
                  <div
                    className={cn(
                      "flex h-2 gap-0.5 overflow-hidden rounded-full",
                      animated && "insight-grow",
                    )}
                    style={animated ? { animationDelay: "400ms" } : undefined}
                    role="img"
                    aria-label={parts
                      .map((p) => `${p.label}: ${p.n}`)
                      .join(", ")}
                  >
                    {parts.map((p) =>
                      p.n ? (
                        <span
                          key={p.key}
                          className={cn("h-full", p.cls)}
                          style={{ flexGrow: p.n }}
                        />
                      ) : null,
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {parts.map((p) => (
                      <span key={p.key} className="flex items-center gap-1.5">
                        <span
                          className={cn("size-2 rounded-full", p.cls)}
                          aria-hidden
                        />
                        {p.label} {p.n}
                      </span>
                    ))}
                    {s.idle ? (
                      <span title="Пока без баллов — в сравнении не участвуют">
                        {s.idle} с нулём не в счёт
                      </span>
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
