"use client";

import { SnowflakeIcon } from "lucide-react";

import { useSnow } from "@/components/site/new-year/use-snow";

/** «Выключить снег» в подвале: кому-то он мешает или сажает батарею. */
export function SnowToggle() {
  const [on, setOn] = useSnow();
  return (
    <button
      type="button"
      onClick={() => setOn(!on)}
      className="inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-foreground motion-reduce:hidden"
    >
      <SnowflakeIcon className="size-3" aria-hidden />
      {on ? "Выключить снег" : "Включить снег"}
    </button>
  );
}
