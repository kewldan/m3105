import type { Metadata } from "next";

import { PageHeader } from "@/components/site/page-header";
import { SeriesPlayer } from "@/components/site/series/series-player";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Сериалы",
  description:
    "Плеер сериалов: поиск по названию, сезоны и серии с субтитрами прямо в браузере.",
  path: "/series",
});

export default function SeriesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Видео"
        title="Сериалы"
        description="Поиск по названию, выбор сезона и серии, просмотр с субтитрами. Прогресс выбора запоминается в браузере."
      />
      <SeriesPlayer />
    </div>
  );
}
