import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const KEY = "campus-vivo-theme";
const listeners = new Set<() => void>();

export function getStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "dark" || v === "light") return v;
  } catch {
    // ignore storage access issues
  }
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function applyTheme(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // ignore storage access issues
  }
  for (const fn of listeners) fn();
}

export function toggleTheme(): ThemeMode {
  const next: ThemeMode = getStoredTheme() === "dark" ? "light" : "dark";
  applyTheme(next);
  return next;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && (e.newValue === "dark" || e.newValue === "light")) {
      document.documentElement.classList.toggle("dark", e.newValue === "dark");
      document.documentElement.style.colorScheme = e.newValue;
      cb();
    }
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function useTheme(): { theme: ThemeMode; isDark: boolean; setTheme: (m: ThemeMode) => void; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, getStoredTheme, () => "light" as ThemeMode);
  return {
    theme,
    isDark: theme === "dark",
    setTheme: applyTheme,
    toggle: toggleTheme,
  };
}
