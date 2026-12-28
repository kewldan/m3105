"use client";

import { BellRingIcon, SendIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useUser } from "@/components/site/user-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Предложение включить бота: видно только вошедшим, кто его ещё не запустил
 * (или выключил уведомления). Вернулись из Telegram — перечитываем профиль,
 * и плашка пропадает сама.
 */
export function ConnectBot({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const { me, bot, refresh } = useUser();
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (!opened) return;
    const check = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [opened, refresh]);

  if (!me || me.botSubscribed || !bot) return null;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-sky-500/30 bg-sky-500/8 px-4 py-3 sm:flex-row sm:items-center",
        className,
      )}
    >
      <BellRingIcon
        className="hidden size-5 shrink-0 text-sky-600 sm:block dark:text-sky-400"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">Уведомления в Telegram</div>
        <p className="text-sm text-muted-foreground text-pretty">{text}</p>
      </div>
      <Button
        size="sm"
        className="shrink-0 self-start sm:self-center"
        render={
          <a
            href={`https://t.me/${bot}?start=site`}
            target="_blank"
            rel="noopener noreferrer"
          />
        }
        onClick={() => setOpened(true)}
      >
        <SendIcon data-icon="inline-start" />
        Подключить бота
      </Button>
    </div>
  );
}
