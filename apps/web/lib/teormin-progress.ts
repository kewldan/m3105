/** Progress of the theory trainer: localStorage, one record per note. */

/** Right answers in a row; 0 — the last answer was «не знаю». */
export type Progress = Record<string, number>;

const KEY = "edu3105:teormin";

/** Known: answered right twice in a row — once may be luck. */
export const KNOWN = 2;

export function readProgress(note: string): Progress {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, Progress>) : {};
    return all[note] ?? {};
  } catch {
    return {};
  }
}

export function writeProgress(note: string, progress: Progress): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, Progress>) : {};
    all[note] = progress;
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Без localStorage прогресс живёт до перезагрузки.
  }
}

/** Missed cards come up most, new ones often, learned ones now and then. */
function weight(streak: number | undefined): number {
  if (streak === undefined) return 4;
  if (streak === 0) return 6;
  return streak >= KNOWN ? 1 : 3;
}

/** Weighted sample without repeats. */
export function pickCards<T extends { id: string }>(
  cards: T[],
  count: number,
  progress: Progress,
): T[] {
  return cards
    .map((card) => ({
      card,
      // Efraimidis — Spirakis: наибольшие u^(1/w) — взвешенная выборка.
      key: Math.random() ** (1 / weight(progress[card.id])),
    }))
    .sort((a, b) => b.key - a.key)
    .slice(0, count)
    .map((x) => x.card);
}
