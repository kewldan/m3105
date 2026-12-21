/** Origin of the Wink media service (series catalog, video streams, subtitles). */
export const WINK_URL = (
  process.env.NEXT_PUBLIC_WINK_URL ?? "https://wink.95.52.247.145.sslip.io"
).replace(/\/$/, "");

export type WinkSeasonSummary = {
  number: number;
  episodeCount: number;
};

export type WinkSeriesSummary = {
  id: string;
  title: string;
  collection: string;
  episodeCount: number;
  seasons: WinkSeasonSummary[];
};

export type WinkEpisode = {
  id: string;
  number: number;
  title: string;
  /** Path on the Wink service, relative to its origin. */
  video: string;
  subtitles?: string;
};

export type WinkSeason = {
  number: number;
  episodes: WinkEpisode[];
};

export type WinkSeries = {
  id: string;
  title: string;
  collection: string;
  episodeCount: number;
  seasons: WinkSeason[];
};

/** Absolute URL of a media path returned by the Wink service. */
export function mediaUrl(path: string): string {
  return `${WINK_URL}${path}`;
}
