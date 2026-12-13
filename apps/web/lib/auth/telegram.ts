"use client";

import type { TelegramAuthData } from "@/lib/api/types";

declare global {
  interface Window {
    Telegram?: {
      Login?: {
        auth: (
          options: { bot_id: string; request_access?: string; lang?: string },
          callback: (user: TelegramAuthData | false) => void,
        ) => void;
      };
    };
  }
}

const SCRIPT = "https://telegram.org/js/telegram-widget.js?22";
let loading: Promise<void> | null = null;

/** Loads the Telegram widget script once (without rendering its own button). */
export function loadTelegram(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.Telegram?.Login) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading = null;
        reject(new Error("Не удалось загрузить Telegram"));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Thrown when the user closed the Telegram window without confirming. */
export class TelegramCancelled extends Error {
  constructor() {
    super("Вход через Telegram отменён");
    this.name = "TelegramCancelled";
  }
}

const STARTED_KEY = "telegram-login:started";
/** Столько ждём возвращения с подтверждением: его ещё надо найти в Telegram. */
const STARTED_MS = 30 * 60_000;

function markStarted() {
  try {
    localStorage.setItem(STARTED_KEY, String(Date.now()));
  } catch {
    // Без localStorage остаётся вход через всплывающее окно.
  }
}

/** True once per login this browser started itself. */
function takeStarted(): boolean {
  try {
    const at = Number(localStorage.getItem(STARTED_KEY));
    localStorage.removeItem(STARTED_KEY);
    return at > 0 && Date.now() - at < STARTED_MS;
  } catch {
    return false;
  }
}

/**
 * Telegram не нашёл окна, которое его открыло, и вернул на страницу входа с
 * ответом в адресе: `#tgAuthResult=<base64url от JSON>`. Забирает ответ и
 * чистит адрес. Чужой ответ (вход начат не здесь) не принимается, иначе
 * ссылкой можно было бы завести человека в чужой аккаунт.
 *
 * @returns null — ответа в адресе нет, "invalid" — есть, но не годится.
 */
export function takeTelegramResult(): TelegramAuthData | "invalid" | null {
  const match = /[#&]tgAuthResult=([\w\-=]*)$/.exec(window.location.hash);
  if (!match) return null;
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", pathname + search);
  if (!takeStarted()) return "invalid";
  try {
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return data && typeof data === "object" && data.hash ? data : "invalid";
  } catch {
    return "invalid";
  }
}

/**
 * Уводит на страницу Telegram в этой же вкладке. На телефонах всплывающее
 * окно ненадёжно: встроенные браузеры приложений открывают его без связи со
 * страницей входа, и подтверждение до неё не доходит.
 */
function redirectToTelegram(botId: string): Promise<never> {
  const { origin, pathname, search } = window.location;
  const params = new URLSearchParams({
    bot_id: botId,
    origin,
    request_access: "write",
    lang: "ru",
    return_to: origin + pathname + search,
  });
  window.location.assign(`https://oauth.telegram.org/auth?${params}`);
  // Страница уходит; ответ заберёт takeTelegramResult после возвращения.
  return new Promise(() => {});
}

/**
 * Signs in with Telegram: a popup that resolves with the signed payload on
 * desktop, a full-page redirect on touch devices.
 */
export async function telegramAuth(botId: string): Promise<TelegramAuthData> {
  markStarted();
  if (window.matchMedia("(pointer: coarse)").matches) {
    return redirectToTelegram(botId);
  }
  await loadTelegram();
  const login = window.Telegram?.Login;
  if (!login) throw new Error("Telegram недоступен");
  return new Promise((resolve, reject) => {
    login.auth(
      { bot_id: botId, request_access: "write", lang: "ru" },
      (user) => {
        if (!user) reject(new TelegramCancelled());
        else resolve(user);
      },
    );
  });
}
