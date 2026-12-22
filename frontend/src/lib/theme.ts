import { themeConfig } from "../config/theme";

/**
 * Toggle between the two SuppBot themes. The theme definitions live only in
 * src/styles/theme.css; this helper just switches the active name and stores
 * the user's explicit preference.
 */
export function toggleTheme() {
  if (typeof window === "undefined") return;
  const isDark = document.documentElement.classList.contains("dark");
  const next = isDark ? "light" : "dark";

  try {
    localStorage.setItem(themeConfig.storageKey, next);
  } catch {
    // Storage can be blocked in private mode; the in-memory switch still works.
  }

  const sync = (window as any).__suppbotSyncTheme;
  if (sync) {
    sync(next);
    return;
  }

  const root = document.documentElement;
  root.setAttribute("data-theme", next === "dark" ? themeConfig.darkTheme : themeConfig.lightTheme);
  root.classList.toggle("dark", next === "dark");
  const host = document.getElementById("suppbot-root");
  if (host) host.setAttribute("data-sb-theme", next);
}
