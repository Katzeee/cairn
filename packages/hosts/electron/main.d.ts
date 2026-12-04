import type { CairnThemeName } from "@cairn/design-tokens";

export type ElectronAppearance = "inherit" | "light" | "dark";

export type ElectronTitleBarOverlay = Readonly<{
  color: string;
  symbolColor: string;
  height: number;
}>;

export type ElectronWindowChromeOptions = Readonly<{
  theme?: CairnThemeName;
  appearance?: ElectronAppearance;
  dark?: boolean;
  platform?: NodeJS.Platform;
}>;

export type ElectronWindowOptions =
  | Readonly<{
      backgroundColor: string;
      titleBarStyle: "hidden";
      trafficLightPosition: { x: number; y: number };
    }>
  | Readonly<{
      backgroundColor: string;
      titleBarStyle: "hidden";
      titleBarOverlay: ElectronTitleBarOverlay;
    }>;

export type ElectronNativeThemeLike = {
  readonly shouldUseDarkColors: boolean;
  on(event: "updated", listener: () => void): unknown;
  removeListener?(event: "updated", listener: () => void): unknown;
};

export type ElectronBrowserWindowLike = {
  isDestroyed?(): boolean;
  isFocused?(): boolean;
  setBackgroundColor?(backgroundColor: string): void;
  setTitleBarOverlay?(options: ElectronTitleBarOverlay): void;
  on(event: "focus", listener: () => void): unknown;
  on(event: "blur", listener: () => void): unknown;
  once?(event: "closed", listener: () => void): unknown;
  removeListener?(event: "focus", listener: () => void): unknown;
  removeListener?(event: "blur", listener: () => void): unknown;
};

export type BindElectronWindowChromeOptions = Readonly<{
  theme?: CairnThemeName;
  appearance?: ElectronAppearance;
  nativeTheme?: ElectronNativeThemeLike;
  platform?: NodeJS.Platform;
}>;

export declare const electronTitleBarHeight: 48;

export declare function electronWindowOptions(options?: ElectronWindowChromeOptions): ElectronWindowOptions;

export declare function bindElectronWindowChrome(
  window: ElectronBrowserWindowLike,
  options?: BindElectronWindowChromeOptions,
): () => void;
