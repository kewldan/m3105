"use client";

import { useSyncExternalStore } from "react";

const KEY = "new-year:snow";
const EVENT = "new-year:snow";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

/** Снег включён у этого посетителя; выбор хранится в браузере. */
export function useSnow(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => true);
  const set = (next: boolean) => {
    try {
      if (next) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, "off");
    } catch {
      // Приватный режим: выбор просто не сохранится.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}
