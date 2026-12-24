import { TZDate } from "@date-fns/tz";

const DAY = 86_400_000;

export type NewYearMoment =
  /** Декабрь: сколько осталось и какой год наступит. */
  | { kind: "before"; year: number; at: number; left: number }
  /** Январские праздники: год уже наступил. */
  | { kind: "after"; year: number }
  | null;

/** Где мы относительно Нового года по времени сайта; вне праздников — null. */
export function newYearMoment(now: number, tz: string): NewYearMoment {
  const d = new TZDate(now, tz);
  const month = d.getMonth();
  if (month === 11) {
    const year = d.getFullYear() + 1;
    const at = new TZDate(year, 0, 1, tz).getTime();
    return { kind: "before", year, at, left: at - now };
  }
  if (month === 0 && d.getDate() <= 14) {
    return { kind: "after", year: d.getFullYear() };
  }
  return null;
}

/** «6 д 21 ч», в последние сутки — «21:04:09». */
export function fmtLeft(left: number): string {
  const s = Math.max(0, Math.ceil(left / 1000));
  if (left >= DAY) {
    const hours = Math.floor(s / 3600);
    return `${Math.floor(hours / 24)} д ${hours % 24} ч`;
  }
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
