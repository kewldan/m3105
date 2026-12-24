import { render } from "takumi-js";

import type { GradeColumn, GradeParts, SubjectColor } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { fmtScore, groupColumns, PASS_MIN, percent } from "@/lib/grades";
import {
  ACCENT,
  Avatar,
  C,
  ellipsis,
  heading,
  renderer,
  rgba,
  Svg,
  subjectIconNode,
} from "@/lib/report/kit";

/**
 * Карточка «Мои баллы», которой студент делится с друзьями: бот шлёт её на
 * «баллы». Вертикальная, под экран телефона, высота по содержимому.
 */

/** Ширина в CSS-пикселях; PNG в `scaleFor` раз больше. */
export const CARD_WIDTH = 1000;

/** Данные от Go (`gradesCard` в `internal/bot/card.go`). */
export type GradesCard = {
  userId: number;
  name: string;
  group: string;
  photoUrl: string;
  /** «25 декабря 2026». */
  date: string;
  /** Адрес сайта без протокола, в подвал. */
  site: string;
  subjects: CardSubject[];
};

export type CardSubject = {
  name: string;
  color: SubjectColor | "";
  icon: string;
  total: number;
  max: number;
  /** «A5», «зачёт», «пока ниже E3» — `models.Mark`. */
  mark: string;
  /** Места готовой строкой: «3-е из 28 в группе», … */
  places: string[];
  columns: GradeColumn[];
  parts: GradeParts;
};

/** «Лабы 12 · 10 · —»: баллы одного вида работ по порядку, без пустых видов. */
function partGroups(s: CardSubject): { label: string; scores: string }[] {
  const present = s.columns.filter((c) => c.key in s.parts);
  return groupColumns(present)
    .filter((g) => g.columns.some((c) => s.parts[c.key] != null))
    .map((g) => ({
      label: g.label,
      scores: g.columns.map((c) => fmtScore(s.parts[c.key])).join(" · "),
    }));
}

function Subject({ s }: { s: CardSubject }) {
  const accent = ACCENT[s.color as SubjectColor] ?? ACCENT.blue;
  const p = percent(s.total, s.max);
  const good = p >= PASS_MIN;
  const parts = partGroups(s);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 18,
        padding: "24px 26px 26px",
        borderRadius: 24,
        background: C.card,
        border: `1px solid ${C.cardBorder}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: 72,
            height: 72,
            borderRadius: 18,
            background: rgba(accent[0], 0.2),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Svg node={subjectIconNode(s.icon)} size={38} color={accent[1]} />
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            flex: 1,
            minWidth: 0,
          }}
        >
          <span
            style={{
              ...heading,
              fontSize: 34,
              lineHeight: "42px",
              color: C.text,
            }}
          >
            {s.name}
          </span>
          {s.places.length ? (
            <span
              style={{
                fontSize: 23,
                lineHeight: "30px",
                color: C.muted,
                ...ellipsis,
              }}
            >
              {s.places.join(" · ")}
            </span>
          ) : null}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span
              style={{
                ...heading,
                fontSize: 46,
                lineHeight: "48px",
                color: C.text,
              }}
            >
              {fmtScore(s.total)}
            </span>
            <span style={{ fontSize: 24, lineHeight: "30px", color: C.muted }}>
              из {fmtScore(s.max)}
            </span>
          </div>
          <span
            style={{
              fontWeight: 700,
              fontSize: 22,
              lineHeight: "28px",
              padding: "2px 12px",
              borderRadius: 10,
              background: good ? C.text : C.chipMuted,
              color: good ? C.bg : C.gray,
            }}
          >
            {s.mark}
          </span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          height: 10,
          borderRadius: 5,
          background: rgba(accent[0], 0.18),
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            width: `${p}%`,
            height: 10,
            borderRadius: 5,
            background: accent[0],
          }}
        />
      </div>
      {parts.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 28px" }}>
          {parts.map((g) => (
            <div
              key={g.label}
              style={{ display: "flex", gap: 10, maxWidth: "100%" }}
            >
              <span
                style={{
                  fontSize: 23,
                  lineHeight: "32px",
                  color: C.muted,
                  flexShrink: 0,
                  maxWidth: 480,
                  ...ellipsis,
                }}
              >
                {g.label}
              </span>
              <span
                style={{
                  fontSize: 23,
                  lineHeight: "32px",
                  color: C.textSoft,
                  minWidth: 0,
                }}
              >
                {g.scores}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Card({
  card,
  avatars,
}: {
  card: GradesCard;
  avatars: Map<string, Uint8Array>;
}) {
  const n = card.subjects.length;
  const total = card.subjects.reduce((sum, s) => sum + s.total, 0);
  const max = card.subjects.reduce((sum, s) => sum + s.max, 0);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 20,
        width: CARD_WIDTH,
        padding: "44px 40px 36px",
        backgroundColor: C.bg,
        backgroundImage: `linear-gradient(180deg, ${rgba(ACCENT.indigo[0], 0.28)} 0px, ${C.bg} 420px)`,
        fontFamily: "Inter",
        color: C.text,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,
          marginBottom: 14,
        }}
      >
        <Avatar
          user={{ id: card.userId, name: card.name, photoUrl: card.photoUrl }}
          avatars={avatars}
          size={104}
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flex: 1,
            minWidth: 0,
          }}
        >
          <span
            style={{
              ...heading,
              fontSize: 46,
              lineHeight: "54px",
              letterSpacing: -0.8,
            }}
          >
            {card.name}
          </span>
          <span style={{ fontSize: 26, lineHeight: "32px", color: C.muted }}>
            {[card.group, card.date].filter(Boolean).join(" · ")}
          </span>
        </div>
        {n > 1 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 6,
              flexShrink: 0,
            }}
          >
            <span style={{ ...heading, fontSize: 54, lineHeight: "54px" }}>
              {fmtScore(total)}
            </span>
            <span style={{ fontSize: 24, lineHeight: "32px", color: C.muted }}>
              из {fmtScore(max)} за {n}{" "}
              {plural(n, "предмет", "предмета", "предметов")}
            </span>
          </div>
        ) : null}
      </div>
      {card.subjects.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: картинка рисуется один раз
        <Subject key={i} s={s} />
      ))}
      <span
        style={{
          fontSize: 24,
          lineHeight: "30px",
          color: C.muted,
          textAlign: "center",
          marginTop: 8,
        }}
      >
        {card.site}
      </span>
    </div>
  );
}

/**
 * Telegram хранит фото максимум 2560 px по большей стороне: длинную карточку
 * рисуем мельче, чтобы не пережимать её зря.
 */
function scaleFor(subjects: number): number {
  return subjects > 6 ? 1.3 : 1.6;
}

export async function renderGradesCard(
  card: GradesCard,
  avatars: Map<string, Uint8Array>,
): Promise<Uint8Array> {
  const scale = scaleFor(card.subjects.length);
  return render(<Card card={card} avatars={avatars} />, {
    renderer: await renderer(),
    // width — в пикселях PNG, devicePixelRatio масштабирует вёрстку под него.
    width: Math.round(CARD_WIDTH * scale),
    devicePixelRatio: scale,
    format: "png",
    images: [...avatars].map(([src, data]) => ({ src, data })),
  });
}
