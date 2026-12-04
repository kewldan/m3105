"use client";

import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex font-mono h-[18px] min-w-[18px] items-center justify-center rounded border border-zinc-700 bg-zinc-800/80 px-1 text-[10px] leading-none text-zinc-400">
      {children}
    </kbd>
  );
}

type BtnVariant = "primary" | "ghost" | "subtle" | "danger" | "success";

const variants: Record<BtnVariant, string> = {
  primary:
    "bg-sky-500 text-white hover:bg-sky-400 disabled:bg-sky-500/40 shadow-sm shadow-sky-500/20",
  success:
    "bg-emerald-500 text-white hover:bg-emerald-400 shadow-sm shadow-emerald-500/20",
  ghost: "text-zinc-300 hover:bg-zinc-800 hover:text-white",
  subtle:
    "bg-zinc-800/80 text-zinc-200 hover:bg-zinc-700 border border-zinc-700/60",
  danger:
    "bg-zinc-800/80 text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 border border-zinc-700/60",
};

export function Button({
  children,
  onClick,
  variant = "subtle",
  title,
  disabled,
  className = "",
  shortcut,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  title?: string;
  disabled?: boolean;
  className?: string;
  shortcut?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${variants[variant]} ${className}`}
    >
      {children}
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-sm text-zinc-300 hover:text-white"
    >
      <span
        className={`relative h-[18px] w-8 rounded-full transition-colors ${
          checked ? "bg-sky-500" : "bg-zinc-700"
        }`}
      >
        <span
          className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-all ${
            checked ? "left-[16px]" : "left-[2px]"
          }`}
        />
      </span>
      {label}
    </button>
  );
}

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export function ContextMenu({
  x,
  y,
  title,
  items,
  onClose,
}: {
  x: number;
  y: number;
  title?: ReactNode;
  items: (MenuItem | "sep")[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const left = Math.min(
    x,
    (typeof window === "undefined" ? 1e4 : window.innerWidth) - 240,
  );
  const top = Math.min(
    y,
    (typeof window === "undefined" ? 1e4 : window.innerHeight) -
      items.length * 32 -
      50,
  );
  return (
    <div
      ref={ref}
      role="menu"
      className="rb-toast-in fixed z-50 w-56 rounded-lg border border-zinc-700/80 bg-zinc-900/95 p-1 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left, top }}
    >
      {title && (
        <div className="px-2.5 pt-1.5 pb-1 text-xs text-zinc-500">{title}</div>
      )}
      {items.map((it, i) =>
        it === "sep" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: статичный список
          <div key={`sep-${i}`} className="my-1 h-px bg-zinc-800" />
        ) : (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              it.onClick();
              onClose();
            }}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm disabled:opacity-35 ${
              it.danger
                ? "text-rose-300 hover:bg-rose-500/15"
                : "text-zinc-200 hover:bg-zinc-800"
            } disabled:hover:bg-transparent`}
          >
            <span className="flex w-4 justify-center text-zinc-400">
              {it.icon}
            </span>
            <span className="flex-1">{it.label}</span>
            {it.shortcut && <Kbd>{it.shortcut}</Kbd>}
          </button>
        ),
      )}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className={`m-auto w-[calc(100%-2rem)] ${
        wide ? "max-w-2xl" : "max-w-lg"
      } rounded-xl border border-zinc-700/80 bg-zinc-900 p-0 text-zinc-200 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm`}
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3">
        <h2 className="font-semibold text-zinc-100">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          aria-label="Закрыть"
        >
          <X size={16} />
        </button>
      </div>
      <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}

export type ToastKind = "success" | "error" | "info" | "warn";
export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          className={`rb-toast-in flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm shadow-xl backdrop-blur ${
            t.kind === "success"
              ? "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
              : t.kind === "error"
                ? "border-rose-500/40 bg-rose-950/90 text-rose-100"
                : t.kind === "warn"
                  ? "border-amber-500/40 bg-amber-950/90 text-amber-100"
                  : "border-zinc-700 bg-zinc-900/95 text-zinc-100"
          }`}
        >
          {t.kind === "success" && <CheckCircle2 size={16} />}
          {t.kind === "error" && <XCircle size={16} />}
          {t.kind === "warn" && <TriangleAlert size={16} />}
          {t.kind === "info" && <Info size={16} />}
          {t.text}
        </div>
      ))}
    </div>
  );
}
