"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  SearchIcon,
  TvIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/site/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  mediaUrl,
  WINK_URL,
  type WinkEpisode,
  type WinkSeries,
  type WinkSeriesSummary,
} from "@/lib/wink";

const LAST_KEY = "wink:last";

const COLLECTION_LABEL: Record<string, string> = {
  top10: "Топ-10",
  extra: "Extra",
  more: "More",
  more2: "More 2",
};

function normalize(text: string): string {
  return text.toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
}

function saveSelection(seriesId: string | null, episodeId: string | null) {
  try {
    if (seriesId) {
      localStorage.setItem(LAST_KEY, JSON.stringify({ seriesId, episodeId }));
    }
  } catch {
    // localStorage may be unavailable (private mode); the player still works.
  }
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (seriesId) url.searchParams.set("s", seriesId);
  else url.searchParams.delete("s");
  if (episodeId) url.searchParams.set("e", episodeId);
  else url.searchParams.delete("e");
  window.history.replaceState(null, "", url.toString());
}

function seasonsWord(n: number): string {
  return plural(n, "сезон", "сезона", "сезонов");
}

function episodesWord(n: number): string {
  return plural(n, "серия", "серии", "серий");
}

function countsLabel(item: { episodes: number; seasons: number }): string {
  if (item.seasons > 1) {
    return `${item.seasons} ${seasonsWord(item.seasons)} · ${item.episodes} ${episodesWord(item.episodes)}`;
  }
  return `${item.episodes} ${episodesWord(item.episodes)}`;
}

export function SeriesPlayer() {
  const [list, setList] = useState<WinkSeriesSummary[] | null>(null);
  const [listError, setListError] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<WinkSeries | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [seasonNumber, setSeasonNumber] = useState<number | null>(null);
  const [episodeId, setEpisodeId] = useState<string | null>(null);

  const cache = useRef(new Map<string, WinkSeries>());
  const requestRef = useRef<string | null>(null);
  const initialized = useRef(false);

  const loadList = useCallback(async () => {
    setListError(false);
    setList(null);
    try {
      const res = await fetch(`${WINK_URL}/api/series`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { series: WinkSeriesSummary[] };
      setList(data.series);
    } catch {
      setListError(true);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const applyDetail = useCallback(
    (data: WinkSeries, wantEpisodeId?: string | null) => {
      setDetail(data);
      setDetailLoading(false);
      let season: number | null = null;
      let episode: WinkEpisode | null = null;
      if (wantEpisodeId) {
        for (const se of data.seasons) {
          const hit = se.episodes.find((e) => e.id === wantEpisodeId);
          if (hit) {
            season = se.number;
            episode = hit;
            break;
          }
        }
      }
      if (!episode) {
        const first = data.seasons[0];
        season = first?.number ?? null;
        episode = first?.episodes[0] ?? null;
      }
      setSeasonNumber(season);
      setEpisodeId(episode?.id ?? null);
      saveSelection(data.id, episode?.id ?? null);
    },
    [],
  );

  const openSeries = useCallback(
    async (seriesId: string, wantEpisodeId?: string | null) => {
      setSelectedId(seriesId);
      setDetailError(false);
      const cached = cache.current.get(seriesId);
      if (cached) {
        requestRef.current = seriesId;
        applyDetail(cached, wantEpisodeId);
        return;
      }
      requestRef.current = seriesId;
      setDetail(null);
      setDetailLoading(true);
      try {
        const res = await fetch(
          `${WINK_URL}/api/series/${encodeURIComponent(seriesId)}`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as WinkSeries;
        cache.current.set(seriesId, data);
        if (requestRef.current !== seriesId) return;
        applyDetail(data, wantEpisodeId);
      } catch {
        if (requestRef.current !== seriesId) return;
        setDetailLoading(false);
        setDetailError(true);
      }
    },
    [applyDetail],
  );

  // Restore the last watched series from the URL or localStorage.
  useEffect(() => {
    if (!list || initialized.current) return;
    initialized.current = true;
    const params = new URLSearchParams(window.location.search);
    let wantSeries = params.get("s");
    let wantEpisode = params.get("e");
    if (!wantSeries) {
      try {
        const saved = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as {
          seriesId?: string;
          episodeId?: string | null;
        } | null;
        if (saved?.seriesId) {
          wantSeries = saved.seriesId;
          wantEpisode = saved.episodeId ?? null;
        }
      } catch {
        // Ignore broken storage.
      }
    }
    if (wantSeries && list.some((s) => s.id === wantSeries)) {
      void openSeries(wantSeries, wantEpisode);
    }
  }, [list, openSeries]);

  const filtered = useMemo(() => {
    if (!list) return [];
    const q = normalize(query);
    if (!q) return list;
    return list.filter((s) => normalize(s.title).includes(q));
  }, [list, query]);

  const flat = useMemo(
    () =>
      detail
        ? detail.seasons.flatMap((se) =>
            se.episodes.map((ep) => ({ season: se.number, episode: ep })),
          )
        : [],
    [detail],
  );

  const currentIndex = flat.findIndex((x) => x.episode.id === episodeId);
  const current =
    currentIndex >= 0
      ? flat[currentIndex]
      : seasonNumber != null
        ? {
            season: seasonNumber,
            episode:
              detail?.seasons
                .find((s) => s.number === seasonNumber)
                ?.episodes.find((e) => e.id === episodeId) ?? null,
          }
        : null;
  const currentEpisode = current?.episode ?? null;
  const prev = currentIndex > 0 ? flat[currentIndex - 1] : null;
  const next =
    currentIndex >= 0 && currentIndex < flat.length - 1
      ? flat[currentIndex + 1]
      : null;

  const activeSeason =
    detail?.seasons.find((s) => s.number === seasonNumber) ??
    detail?.seasons[0] ??
    null;

  const summary = list?.find((s) => s.id === selectedId) ?? null;
  const title = detail?.title ?? summary?.title ?? null;

  const playEpisode = useCallback(
    (season: number, episode: WinkEpisode) => {
      setSeasonNumber(season);
      setEpisodeId(episode.id);
      saveSelection(selectedId, episode.id);
    },
    [selectedId],
  );

  const changeSeason = (value: string) => {
    const number = Number(value);
    const season = detail?.seasons.find((s) => s.number === number);
    if (!season) return;
    if (season.episodes.some((e) => e.id === episodeId)) {
      setSeasonNumber(season.number);
      return;
    }
    const first = season.episodes[0];
    setSeasonNumber(season.number);
    setEpisodeId(first?.id ?? null);
    saveSelection(selectedId, first?.id ?? null);
  };

  const headerMeta = detail
    ? countsLabel({
        episodes: detail.episodeCount,
        seasons: detail.seasons.length,
      })
    : summary
      ? countsLabel({
          episodes: summary.episodeCount,
          seasons: summary.seasons.length,
        })
      : null;

  const collection = detail?.collection ?? summary?.collection ?? "";

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-6">
      <aside className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти сериал…"
            aria-label="Поиск сериалов"
            className="pr-8 pl-8"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Очистить поиск"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="px-0.5 text-xs text-muted-foreground">
          {list
            ? `${filtered.length} ${plural(filtered.length, "сериал", "сериала", "сериалов")}`
            : "Загрузка…"}
        </div>

        {listError ? (
          <EmptyState
            icon={RefreshCwIcon}
            title="Сервис недоступен"
            description="Не получилось получить список сериалов."
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void loadList()}
              >
                Повторить
              </Button>
            }
            className="py-8"
          />
        ) : !list ? (
          <div className="space-y-1.5">
            {Array.from({ length: 8 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: статичные скелетоны.
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchIcon}
            title="Ничего не найдено"
            description="Попробуйте изменить запрос."
            className="py-8"
          />
        ) : (
          <div className="-mx-1 max-h-[min(52vh,460px)] min-h-0 space-y-0.5 overflow-y-auto px-1 lg:max-h-[calc(100vh-320px)]">
            {filtered.map((item) => {
              const active = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void openSeries(item.id)}
                  aria-pressed={active}
                  className={cn(
                    "w-full rounded-lg border border-transparent px-3 py-2 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    active &&
                      "border-primary/30 bg-primary/10 hover:bg-primary/15",
                  )}
                >
                  <div className="line-clamp-1 text-sm font-medium">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {countsLabel({
                      episodes: item.episodeCount,
                      seasons: item.seasons.length,
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      <section className="min-w-0 space-y-4">
        {!selectedId ? (
          <EmptyState
            icon={TvIcon}
            title="Выберите сериал"
            description="Найдите сериал в поиске слева, выберите сезон и серию — видео с субтитрами откроется здесь."
            className="min-h-80"
          />
        ) : detailError ? (
          <EmptyState
            icon={RefreshCwIcon}
            title="Не удалось открыть сериал"
            description="Попробуйте ещё раз."
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openSeries(selectedId)}
              >
                Повторить
              </Button>
            }
            className="min-h-80"
          />
        ) : detailLoading || !detail ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="aspect-video w-full rounded-xl" />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {Array.from({ length: 10 }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: статичные скелетоны.
                <Skeleton key={i} className="h-9 rounded-lg" />
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 space-y-1">
                <h2 className="text-2xl font-bold tracking-tight text-balance break-words">
                  {title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  {collection && COLLECTION_LABEL[collection] ? (
                    <span className="rounded-md border px-1.5 py-0.5 text-xs">
                      {COLLECTION_LABEL[collection]}
                    </span>
                  ) : null}
                  {headerMeta ? <span>{headerMeta}</span> : null}
                </div>
              </div>
            </div>

            {currentEpisode ? (
              <div className="space-y-2">
                <div className="overflow-hidden rounded-xl border bg-black">
                  {/* biome-ignore lint/a11y/useMediaCaption: дорожка субтитров есть, только если к серии приложен .srt. */}
                  <video
                    key={currentEpisode.id}
                    className="aspect-video w-full bg-black"
                    controls
                    playsInline
                    preload="metadata"
                    crossOrigin="anonymous"
                    src={mediaUrl(currentEpisode.video)}
                    onEnded={() => {
                      if (next) playEpisode(next.season, next.episode);
                    }}
                  >
                    {currentEpisode.subtitles ? (
                      <track
                        key={`${currentEpisode.id}-sub`}
                        kind="subtitles"
                        src={mediaUrl(currentEpisode.subtitles)}
                        srcLang="ru"
                        label="Русский"
                        default
                      />
                    ) : null}
                  </video>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!prev}
                    onClick={() => {
                      if (prev) playEpisode(prev.season, prev.episode);
                    }}
                  >
                    <ChevronLeftIcon aria-hidden />
                    <span className="hidden sm:inline">Предыдущая</span>
                  </Button>
                  <div className="min-w-0 flex-1 truncate text-center text-sm text-muted-foreground">
                    {currentEpisode.title}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!next}
                    onClick={() => {
                      if (next) playEpisode(next.season, next.episode);
                    }}
                  >
                    <span className="hidden sm:inline">Следующая</span>
                    <ChevronRightIcon aria-hidden />
                  </Button>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={TvIcon}
                title="Нет серий"
                description="В этом сериале нет видеофайлов."
                className="min-h-60"
              />
            )}

            <div className="space-y-3 rounded-xl border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {detail.seasons.length > 1
                    ? `Сезон ${activeSeason?.number ?? ""}`
                    : `Серии сезона ${activeSeason?.number ?? ""}`}
                </h3>
                {detail.seasons.length > 1 ? (
                  <Select
                    value={
                      activeSeason != null ? String(activeSeason.number) : null
                    }
                    onValueChange={(v) => {
                      if (v != null) changeSeason(String(v));
                    }}
                    items={detail.seasons.map((se) => ({
                      value: String(se.number),
                      label: `Сезон ${se.number} · ${se.episodes.length} ${episodesWord(se.episodes.length)}`,
                    }))}
                  >
                    <SelectTrigger size="sm" className="min-w-40">
                      <SelectValue placeholder="Сезон" />
                    </SelectTrigger>
                    <SelectContent>
                      {detail.seasons.map((se) => (
                        <SelectItem key={se.number} value={String(se.number)}>
                          Сезон {se.number} · {se.episodes.length}{" "}
                          {episodesWord(se.episodes.length)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
              {activeSeason ? (
                <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3 xl:grid-cols-4">
                  {activeSeason.episodes.map((ep) => {
                    const active = ep.id === episodeId;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => playEpisode(activeSeason.number, ep)}
                        aria-pressed={active}
                        className={cn(
                          "truncate rounded-lg border px-2.5 py-1.5 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                          active &&
                            "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                        )}
                        title={ep.title}
                      >
                        {ep.title}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
