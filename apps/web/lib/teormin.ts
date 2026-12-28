/** One question of the theory minimum, cut out of a note. */
export type TeorminCard = {
  /** Stable within the note: progress is stored by it. */
  id: string;
  /** Number in the exam list; empty when the heading has none. */
  number: string;
  title: string;
  /** «Матрицы: операции» from «## Теормин. Тема 4. …»; empty for one section. */
  topic: string;
  /** The answer in MDX. */
  body: string;
};

const SECTION = /^##\s+Теормин(?=[\s.:]|$)[.:]?\s*(.*)$/;
const TOPIC = /^Тема\s+\d+[.:]?\s*/;
const QUESTION = /^###\s+(?:(\d+)[.)]\s*)?(.+?)\s*$/;

/**
 * Cuts the «## Теормин…» sections of a note into questions: every «### N. …»
 * is a question, the text under it — the answer. The format is described in
 * docs/note-format.md. Returns nothing for notes without such a section.
 */
export function parseTeormin(source: string): TeorminCard[] {
  const cards: TeorminCard[] = [];
  let topic: string | null = null;
  let current: (Omit<TeorminCard, "body"> & { lines: string[] }) | null = null;
  let fence = "";

  const close = () => {
    if (!current) return;
    const { lines, ...card } = current;
    const body = lines.join("\n").trim();
    if (body) cards.push({ ...card, body });
    current = null;
  };

  for (const line of source.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = "";
    }
    // Решётка внутри кода — не заголовок.
    if (!fence && !mark && /^##?\s/.test(line)) {
      close();
      const section = SECTION.exec(line);
      topic = section ? section[1].replace(TOPIC, "").trim() : null;
      continue;
    }
    if (topic === null) continue;
    const question = !fence && !mark ? QUESTION.exec(line) : null;
    if (question) {
      close();
      const number = question[1] ?? "";
      current = {
        id: number || question[2],
        number,
        title: question[2],
        topic,
        lines: [],
      };
      continue;
    }
    current?.lines.push(line);
  }
  close();
  return cards;
}
