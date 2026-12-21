import path from "node:path";
import type { NextConfig } from "next";

// Плеер сериалов: каталог, видео и субтитры живут на отдельном медиасервере.
const winkUrl = (
  process.env.NEXT_PUBLIC_WINK_URL ?? "https://wink.95.52.247.145.sslip.io"
).replace(/\/$/, "");

// Заголовки безопасности. `unsafe-inline` для скриптов — сознательный компромисс:
// Next вставляет инлайновые скрипты гидрации, а nonce потребовал бы middleware
// на каждый запрос. Остальное закручено: чужие фреймы, формы и объекты запрещены,
// скрипты — только свои и виджет входа Telegram.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://telegram.org https://oauth.telegram.org",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Виджет Telegram спрашивает результат входа, когда его окно закрылось.
  `connect-src 'self' https://oauth.telegram.org ${winkUrl}`,
  `media-src 'self' ${winkUrl}`,
  "frame-src https://oauth.telegram.org",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
];

// Страницы с Markdown-версией для ИИ-агентов (app/md): по адресу с `.md`
// или по `Accept: text/markdown`. Список держать в синхроне с app/md.
const MARKDOWN_PAGES = [
  "/labs",
  "/labs/:subject/:slug",
  "/notes",
  "/notes/:subject/:slug",
  "/subjects",
  "/subjects/:slug",
  "/p/:slug",
];
const acceptsMarkdown = [
  { type: "header" as const, key: "accept", value: ".*text/markdown.*" },
];

const nextConfig: NextConfig = {
  // Второй `next dev` рядом с первым (Next не пускает два в одну папку сборки).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactCompiler: true,
  poweredByHeader: false,
  reactStrictMode: true,
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // takumi — нативный аддон (napi): бандлить нельзя, standalone берёт его из node_modules.
  serverExternalPackages: ["shiki", "takumi-js", "@takumi-rs/core"],
  agentRules: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      // Кейсы практики переехали из страниц в конспекты предмета.
      {
        source: "/p/uchebnaya-praktika-kejsy",
        destination:
          "/notes/oznakomitelnaya-uchebnaya-praktika/keysy-uchebnoy-praktiki",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    const api = process.env.API_URL;
    return {
      // До файловых роутов: иначе `/labs/prog/lab-1.md` поймал бы [slug].
      beforeFiles: [
        { source: "/index.md", destination: "/md" },
        { source: "/", has: acceptsMarkdown, destination: "/md" },
        ...MARKDOWN_PAGES.flatMap((page) => [
          { source: `${page}.md`, destination: `/md${page}` },
          { source: page, has: acceptsMarkdown, destination: `/md${page}` },
        ]),
      ],
      afterFiles: api
        ? [{ source: "/api/:path*", destination: `${api}/api/:path*` }]
        : [],
      fallback: [],
    };
  },
};

export default nextConfig;
