import { type NextRequest, NextResponse } from "next/server";

import { type GradesCard, renderGradesCard } from "@/lib/report/grades-card";
import { denyReport, fetchAvatars, pngResponse } from "@/lib/report/kit";

/**
 * PNG-карточка «Мои баллы» для Telegram-бота. Go-API присылает готовые данные
 * одного студента телом (`gradesCard` в `internal/bot/card.go`) с тем же токеном,
 * что и у practice-report: баллы личные, поэтому без публичного адреса и без
 * номера ИСУ или id в URL. Снаружи `/api/*` уходит в Go и сюда не попадает.
 */
export async function POST(req: NextRequest) {
  const denied = denyReport(req);
  if (denied) return denied;

  let card: GradesCard;
  try {
    card = (await req.json()) as GradesCard;
  } catch {
    return NextResponse.json({ error: "Неверный JSON" }, { status: 400 });
  }
  if (!Array.isArray(card?.subjects) || card.subjects.length === 0) {
    return NextResponse.json({ error: "Нет предметов" }, { status: 400 });
  }
  const avatars = await fetchAvatars([card.photoUrl]);
  return pngResponse(await renderGradesCard(card, avatars));
}
