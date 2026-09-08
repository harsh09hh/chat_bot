import { useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "chat.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const listeners = new Set<() => void>();

function readStored(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    /* storage unavailable */
  }
  return "system";
}

let preference: ThemePreference = readStored();

function systemTheme(): ResolvedTheme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

export function getThemePreference(): ThemePreference {
  return preference;
}

/** The theme actually in effect, with "system" resolved against the OS setting. */
export function getResolvedTheme(): ResolvedTheme {
  return preference === "system" ? systemTheme() : preference;
}

/** Put the theme on <html>. Call before the first render to avoid a flash. */
export function applyTheme(): void {
  const resolved = getResolvedTheme();
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("light", resolved === "light");
  root.dataset.themePreference = preference;
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable; the choice just will not persist */
  }
  applyTheme();
  notify();
}

/** Quick flip between light and dark, leaving "system" behind. */
export function toggleTheme(): void {
  setThemePreference(getResolvedTheme() === "dark" ? "light" : "dark");
}

export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Track the OS setting so "system" keeps up with it. Returns an unsubscribe. */
export function watchSystemTheme(): () => void {
  const mq = window.matchMedia(DARK_QUERY);
  const onChange = () => {
    if (preference !== "system") return;
    applyTheme();
    notify();
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function useTheme() {
  const themePreference = useSyncExternalStore(
    subscribeToTheme,
    getThemePreference,
    () => "system" as ThemePreference,
  );
  const resolved = useSyncExternalStore(subscribeToTheme, getResolvedTheme, () => "dark" as ResolvedTheme);
  return { preference: themePreference, resolved, setPreference: setThemePreference, toggle: toggleTheme };
}
