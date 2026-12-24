import { HAT_PATHS, HAT_VIEW_BOX } from "@/lib/new-year/art";
import { cn } from "@/lib/utils";

/** Колпак Деда Мороза; место и наклон задаёт `className`. */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg
      viewBox={HAT_VIEW_BOX}
      aria-hidden
      className={cn("pointer-events-none drop-shadow-sm", className)}
    >
      {HAT_PATHS.map((p) => (
        <path key={p.d} d={p.d} fill={p.fill} />
      ))}
    </svg>
  );
}
