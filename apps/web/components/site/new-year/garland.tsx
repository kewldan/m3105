"use client";

import { usePathname } from "next/navigation";

import { BULB_COLORS } from "@/lib/new-year/art";
import { isFestivePath } from "@/lib/new-year/festive-path";

import "./new-year.css";

const SWAG = 120;
/** Лампочки на одной дуге: место вдоль неё (0–1). */
const SPOTS = [0.14, 0.38, 0.62, 0.86];
/** Дуг с запасом на широкий экран, лишнее обрезается. */
const SWAGS = Array.from({ length: 28 }, (_, i) => i);

/** Гирлянда, висящая под шапкой; клики проходят сквозь неё. */
export function Garland() {
  if (!isFestivePath(usePathname())) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-full h-6 overflow-hidden"
    >
      <svg
        width={SWAG * SWAGS.length}
        height={24}
        className="block"
        aria-hidden
      >
        {SWAGS.map((i) => (
          <g key={i} transform={`translate(${i * SWAG} 0)`}>
            <path
              d={`M0 0Q${SWAG / 2} 18 ${SWAG} 0`}
              fill="none"
              strokeWidth={1.25}
              className="stroke-emerald-800 dark:stroke-emerald-600"
            />
            {SPOTS.map((t, j) => {
              const n = i * SPOTS.length + j;
              return (
                <ellipse
                  key={t}
                  cx={t * SWAG}
                  // Высота дуги в точке t плюс половина лампочки.
                  cy={2 * t * (1 - t) * 18 + 4}
                  rx={2.75}
                  ry={4}
                  fill={BULB_COLORS[n % BULB_COLORS.length]}
                  className="ny-bulb"
                  style={{ animationDelay: `${-(n % 3) * 0.8}s` }}
                />
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
