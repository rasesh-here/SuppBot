import { themeConfig } from "../config/theme";

/**
 * Toggle between the two SuppBot themes. The theme definitions live only in
 * src/styles/theme.css; this helper just switches the active name and stores
 * the user's explicit preference.
 */
export function toggleTheme() {
  if (typeof window === "undefined") return;
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  const isDark = document.documentElement.classList.contains("dark");
  const next = isDark ? "light" : "dark";
  const sys = mql.matches ? "dark" : "light";
  const pref = next === sys ? null : next;

  try {
    if (pref) localStorage.setItem(themeConfig.storageKey, pref);
    else localStorage.removeItem(themeConfig.storageKey);
  } catch {
    // Storage can be blocked in private mode; the in-memory switch still works.
  }

  const sync = (window as any).__suppbotSyncTheme;
  if (sync) {
    sync(pref);
    return;
  }

  const root = document.documentElement;
  root.setAttribute("data-theme", next === "dark" ? themeConfig.darkTheme : themeConfig.lightTheme);
  root.classList.toggle("dark", next === "dark");
  const host = document.getElementById("suppbot-root");
  if (host) {
    if (pref) host.setAttribute("data-sb-theme", pref);
    else host.removeAttribute("data-sb-theme");
  }
}
