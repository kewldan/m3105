"use client";

import { Popover } from "@base-ui/react/popover";
import {
  BellRingIcon,
  ClipboardCheckIcon,
  TrophyIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

// Когда гость закрыл подсказку: до этого времени + неделя она молчит.
const DISMISSED_KEY = "guest-hint:dismissed";
const QUIET_MS = 7 * 24 * 60 * 60 * 1000;
// Подсказка ждёт, пока человек осмотрится, а не встречает с порога.
const DELAY_MS = 2500;

const PERKS = [
  {
    icon: TrophyIcon,
    text: "Своё место в рейтинге — в группе, на курсе и среди всех на сайте",
  },
  {
    icon: BellRingIcon,
    text: "Бот напомнит о дедлайнах и напишет, когда изменятся баллы",
  },
  {
    icon: ClipboardCheckIcon,
    text: "Запись на сдачи, отметки о сданных лабах и комментарии",
  },
];

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return at > 0 && Date.now() - at < QUIET_MS;
  } catch {
    return true;
  }
}

/**
 * The «Войти» button with a hint that opens by itself for a guest: what
 * signing in gives. Closing it keeps it quiet for a week.
 */
export function GuestHint({
  href,
  children,
}: {
  href: string;
  /** The «Войти» button; the hint points at it. */
  children: ReactNode;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (dismissedRecently()) return;
    const timer = setTimeout(() => setOpen(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const dismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Без localStorage подсказка вернётся при следующем заходе.
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : dismiss())}
    >
      <span ref={anchor} className="inline-flex">
        {children}
      </span>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="end"
          sideOffset={8}
          className="isolate z-50"
        >
          <Popover.Popup
            initialFocus={false}
            finalFocus={false}
            className="relative w-80 max-w-[calc(100vw-2rem)] origin-(--transform-origin) space-y-3 rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-hidden duration-150 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95"
          >
            <Popover.Arrow className="data-[side=bottom]:-top-1.5 data-[side=top]:-bottom-1.5">
              <span className="block size-3 rotate-45 rounded-[2px] bg-popover ring-1 ring-foreground/10 [clip-path:polygon(0_0,100%_0,0_100%)]" />
            </Popover.Arrow>
            <Popover.Close
              aria-label="Закрыть"
              className="absolute top-2.5 right-2.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-4" />
            </Popover.Close>
            <Popover.Title className="pr-6 font-semibold">
              Войдите — и сайт станет вашим
            </Popover.Title>
            <ul className="space-y-2">
              {PERKS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-2.5">
                  <Icon
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden
                  />
                  <span className="text-muted-foreground text-pretty">
                    {text}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2 pt-1">
              <Button
                size="sm"
                className="flex-1"
                render={<Link href={href} />}
                onClick={dismiss}
              >
                Войти через Telegram
              </Button>
              <Button variant="ghost" size="sm" onClick={dismiss}>
                Позже
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
