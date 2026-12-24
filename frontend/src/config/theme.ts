/**
 * Central Theme Configuration
 *
 * Source of truth for tokens: `src/styles/theme.css` (daisyUI v5 themes) and
 * `src/styles/global.css` (fonts/focus). The embedded chat widget mirrors the
 * same semantic palette in `backend/public/widget.css`.
 * No component hardcodes hex values or palette classes; changing `lightTheme`,
 * `darkTheme`, or the CSS tokens updates the entire UI. See `frontend/THEME.md`.
 */

export const themeConfig = {
  lightTheme: "suppbot-light",
  darkTheme: "suppbot-dark",
  storageKey: "color-scheme",
  themeColorLight: "#f5f5f3",
  themeColorDark: "#0f1217",
  defaultWidgetPrimary: "#2563eb",
  defaultWidgetSecondary: "#f3f4f6",
} as const;
