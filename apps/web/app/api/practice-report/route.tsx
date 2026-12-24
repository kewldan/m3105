import { type NextRequest, NextResponse } from "next/server";

import { isNotFound } from "@/lib/api/client";
import { getPracticeSession, getSettings } from "@/lib/api/public";
import { denyReport, fetchAvatars, pngResponse } from "@/lib/report/kit";
import { renderPracticeReport } from "@/lib/report/practice-report";

/**
 * PNG-отчёт «Кто сдаёт» по одной сдаче для Telegram-бота. Дёргает Go-API
 * (`GET http://web:3000/api/practice-report?id=…` во внутренней сети, снаружи
 * `/api/*` уходит в Go через nginx и сюда не попадает) с заголовком
 * `Authorization: Bearer <REVALIDATE_TOKEN>`: рендер дорогой, открывать его
 * всем незачем. Данные — публичные `GET /practice/{id}` и `/settings`, без кеша.
 *
 * Путь статический намеренно: динамический `/api/…/[id]` перехватил бы rewrite
 * `/api/:path*` → Go (afterFiles проверяется раньше динамических роутов).
 */
export async function GET(req: NextRequest) {
  const denied = denyReport(req);
  if (denied) return denied;

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Неверный id" }, { status: 400 });
  }

  let session: Awaited<ReturnType<typeof getPracticeSession>>;
  try {
    session = await getPracticeSession(id);
  } catch (err) {
    if (isNotFound(err)) {
      return NextResponse.json({ error: "Сдача не найдена" }, { status: 404 });
    }
    throw err;
  }
  const { settings } = await getSettings();

  const png = await renderPracticeReport({
    session,
    settings,
    avatars: await fetchAvatars(session.queue.map((e) => e.user.photoUrl)),
    now: new Date(),
  });
  return pngResponse(png);
}
