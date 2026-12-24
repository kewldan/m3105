import { readFile } from "node:fs/promises";
import path from "node:path";

import { BookOpen, type IconNode, icons } from "lucide";
import { createElement } from "react";
import { Renderer } from "takumi-js/node";

import type { SubjectColor } from "@/lib/api/types";
import { initials } from "@/lib/avatar";
import { subjectIcon } from "@/lib/subject-icons";

/**
 * Общее для картинок Telegram-бота (takumi, JSX → PNG): цвета, иконки,
 * аватарка, шрифты и проверка токена роутов, которые их рисуют.
 */

export const C = {
  bg: "#0b0b0f",
  card: "#141419",
  cardBorder: "#24242b",
  row: "#1c1c22",
  chipMuted: "#2a2a31",
  text: "#fafafa",
  textSoft: "#e4e4e7",
  muted: "#a1a1aa",
  gray: "#d4d4d8",
  amber: "#ffd230",
};

/** Tailwind 4: 500 — заливка, 300 — текст на тёмном. */
export const ACCENT: Record<SubjectColor, [string, string]> = {
  blue: ["#2b7fff", "#8ec5ff"],
  indigo: ["#615fff", "#a3b3ff"],
  violet: ["#8e51ff", "#c4b4ff"],
  cyan: ["#00b8db", "#53eafd"],
  teal: ["#00bba7", "#46ecd5"],
  emerald: ["#00bc7d", "#5ee9b5"],
  amber: ["#fe9a00", "#ffd230"],
  orange: ["#ff6900", "#ffb86a"],
  rose: ["#ff2056", "#ffa1ad"],
  slate: ["#62748e", "#cad5e2"],
};

/** Фон и буквы инициалов, когда аватарки нет; цвет закреплён за аккаунтом. */
const AVATAR: [string, string][] = [
  ["rgba(43,127,255,0.22)", "#bedbff"],
  ["rgba(0,184,219,0.22)", "#a2f4fd"],
  ["rgba(254,154,0,0.22)", "#fee685"],
  ["rgba(142,81,255,0.22)", "#ddd6ff"],
  ["rgba(0,188,125,0.22)", "#a4f4cf"],
  ["rgba(255,32,86,0.22)", "#ffccd3"],
];

export function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export const heading = { fontFamily: "Manrope", fontWeight: 700 } as const;
export const ellipsis = {
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
} as const;

/**
 * Иконка lucide как `<svg>` из данных пакета `lucide`: компоненты lucide-react
 * в роуте собираются под react-server, и takumi не может вызвать их клиентский `Icon`.
 */
export function Svg({
  node,
  size,
  color,
  strokeWidth = 2,
}: {
  node: IconNode;
  size: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {node.map(([tag, attrs]) =>
        createElement(tag, { key: JSON.stringify(attrs), ...attrs }),
      )}
    </svg>
  );
}

/** Данные иконки предмета: ключ из `subject-icons` → имя иконки lucide. */
export function subjectIconNode(key: string | null | undefined): IconNode {
  const name = subjectIcon(key).displayName ?? "";
  return icons[name as keyof typeof icons] ?? BookOpen;
}

export function Avatar({
  user,
  avatars,
  size,
}: {
  user: { id: number; name: string; photoUrl?: string | null };
  avatars: Map<string, Uint8Array>;
  size: number;
}) {
  const [bg, fg] = AVATAR[user.id % AVATAR.length];
  const src = user.photoUrl && avatars.has(user.photoUrl) ? user.photoUrl : "";
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        background: bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <span
        style={{
          ...heading,
          fontSize: Math.round(size * 0.4),
          lineHeight: 1,
          color: fg,
        }}
      >
        {initials(user.name)}
      </span>
      {src ? (
        // biome-ignore lint/performance/noImgElement: рендер takumi, не страница
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: size,
            height: size,
            objectFit: "cover",
            borderRadius: size / 2,
          }}
        />
      ) : null}
    </div>
  );
}

let rendererPromise: Promise<Renderer> | null = null;

/** Один рендерер на процесс: шрифты из public/og регистрируются один раз. */
export function renderer(): Promise<Renderer> {
  rendererPromise ??= (async () => {
    const r = new Renderer();
    const font = (file: string) =>
      readFile(path.join(process.cwd(), "public", "og", file));
    const [inter400, inter700, manrope700] = await Promise.all([
      font("Inter-400.ttf"),
      font("Inter-700.ttf"),
      font("Manrope-700.ttf"),
    ]);
    await r.registerFont({ name: "Inter", data: inter400, weight: 400 });
    await r.registerFont({ name: "Inter", data: inter700, weight: 700 });
    await r.registerFont({ name: "Manrope", data: manrope700, weight: 700 });
    return r;
  })();
  rendererPromise.catch(() => {
    rendererPromise = null;
  });
  return rendererPromise;
}

/**
 * Аватарки с API (превью 160 px): photoUrl → байты; не скачалась — в кружке
 * останутся инициалы.
 */
export async function fetchAvatars(
  photoUrls: (string | null | undefined)[],
): Promise<Map<string, Uint8Array>> {
  const base = (process.env.API_URL ?? "http://localhost:8080").replace(
    /\/$/,
    "",
  );
  const out = new Map<string, Uint8Array>();
  await Promise.all(
    [...new Set(photoUrls)].map(async (url) => {
      if (!url?.startsWith("/")) return;
      try {
        const res = await fetch(`${base}${url}?w=160`, {
          cache: "no-store",
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok || !res.headers.get("content-type")?.startsWith("image/"))
          return;
        out.set(url, new Uint8Array(await res.arrayBuffer()));
      } catch {
        // Без аватарки: в кружке инициалы.
      }
    }),
  );
  return out;
}

/**
 * Пускает только Go-API с `Authorization: Bearer <REVALIDATE_TOKEN>`: рендер
 * дорогой. Возвращает ответ с отказом или null; вне production токен не нужен.
 */
export function denyReport(req: Request): Response | null {
  const secret = process.env.REVALIDATE_TOKEN;
  if (secret) {
    return req.headers.get("authorization") === `Bearer ${secret}`
      ? null
      : Response.json({ error: "Неверный токен" }, { status: 401 });
  }
  return process.env.NODE_ENV === "production"
    ? Response.json({ error: "REVALIDATE_TOKEN не настроен" }, { status: 503 })
    : null;
}

export function pngResponse(png: Uint8Array): Response {
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
