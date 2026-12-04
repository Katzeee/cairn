import { themes } from "@cairn/design-tokens";

// Matches Cairn's shared titlebar-height fallback and aligns integrated chrome across platforms.
export const electronTitleBarHeight = 48;

const transparentOverlay = "#00000000";
const macTrafficLightPosition = Object.freeze({ x: 16, y: 16 });

function resolveDark(appearance, systemDark) {
  if (appearance === "dark") return true;
  if (appearance === "light") return false;
  return Boolean(systemDark);
}

function pickColor(value, dark) {
  return Array.isArray(value) ? value[dark ? 1 : 0] : value;
}

function themeColors(theme) {
  const entry = themes[theme];
  if (entry === undefined) throw new Error(`Unknown Cairn theme: ${theme}`);
  return entry.colors;
}

function overlayOptions(colors, dark, active) {
  return {
    color: transparentOverlay,
    symbolColor: pickColor(active ? colors.text : colors["text-muted"], dark),
    height: electronTitleBarHeight,
  };
}

export function electronWindowOptions({
  theme = "forest",
  appearance = "inherit",
  dark = false,
  platform = process.platform,
} = {}) {
  const colors = themeColors(theme);
  const isDark = resolveDark(appearance, dark);
  const backgroundColor = pickColor(colors.canvas, isDark);
  if (platform === "darwin") {
    return {
      backgroundColor,
      titleBarStyle: "hidden",
      trafficLightPosition: { ...macTrafficLightPosition },
    };
  }
  return {
    backgroundColor,
    titleBarStyle: "hidden",
    titleBarOverlay: overlayOptions(colors, isDark, true),
  };
}

export function bindElectronWindowChrome(
  window,
  { theme = "forest", appearance = "inherit", nativeTheme, platform = process.platform } = {},
) {
  const colors = themeColors(theme);
  let active = typeof window.isFocused === "function" ? window.isFocused() : true;

  const sync = () => {
    if (typeof window.isDestroyed === "function" && window.isDestroyed()) return;
    const isDark = resolveDark(appearance, nativeTheme?.shouldUseDarkColors ?? false);
    window.setBackgroundColor?.(pickColor(colors.canvas, isDark));
    if (platform !== "darwin") {
      window.setTitleBarOverlay?.(overlayOptions(colors, isDark, active));
    }
  };

  const onFocus = () => {
    active = true;
    sync();
  };
  const onBlur = () => {
    active = false;
    sync();
  };
  const onThemeUpdated = () => sync();

  window.on("focus", onFocus);
  window.on("blur", onBlur);
  if (appearance === "inherit" && nativeTheme !== undefined) {
    nativeTheme.on("updated", onThemeUpdated);
  }

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    window.removeListener?.("focus", onFocus);
    window.removeListener?.("blur", onBlur);
    if (appearance === "inherit" && nativeTheme !== undefined) {
      nativeTheme.removeListener?.("updated", onThemeUpdated);
    }
  };
  window.once?.("closed", dispose);

  sync();
  return dispose;
}
