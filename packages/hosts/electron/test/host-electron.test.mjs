import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

import { themes } from "@cairn/design-tokens";

import { electronDragRegion } from "../index.js";
import { bindElectronWindowChrome, electronTitleBarHeight, electronWindowOptions } from "../main.js";

class FakeWindow extends EventEmitter {
  focused = true;
  destroyed = false;
  backgrounds = [];
  overlays = [];

  isFocused() {
    return this.focused;
  }

  isDestroyed() {
    return this.destroyed;
  }

  setBackgroundColor(color) {
    this.backgrounds.push(color);
  }

  setTitleBarOverlay(overlay) {
    this.overlays.push(overlay);
  }
}

class FakeNativeTheme extends EventEmitter {
  constructor(dark) {
    super();
    this.shouldUseDarkColors = dark;
  }
}

test("electronDragRegion is an empty frozen object for CSS app-region dragging", () => {
  assert.deepEqual(electronDragRegion, {});
  assert.equal(Object.isFrozen(electronDragRegion), true);
});

test("electronWindowOptions builds hidden titlebar options from theme colors", () => {
  const winDark = electronWindowOptions({ theme: "patina", appearance: "inherit", dark: true, platform: "win32" });
  assert.deepEqual(winDark, {
    backgroundColor: themes.patina.colors.canvas[1],
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#00000000",
      symbolColor: themes.patina.colors.text[1],
      height: electronTitleBarHeight,
    },
  });

  const macLight = electronWindowOptions({ theme: "patina", appearance: "light", dark: true, platform: "darwin" });
  assert.deepEqual(macLight, {
    backgroundColor: themes.patina.colors.canvas[0],
    titleBarStyle: "hidden",
    trafficLightPosition: { x: 16, y: 16 },
  });
});

test("bindElectronWindowChrome syncs system theme changes, dims on blur, and cleans up on close", () => {
  const window = new FakeWindow();
  const nativeTheme = new FakeNativeTheme(false);

  bindElectronWindowChrome(window, { theme: "patina", appearance: "inherit", nativeTheme, platform: "win32" });
  assert.equal(window.backgrounds.at(-1), themes.patina.colors.canvas[0]);
  assert.equal(window.overlays.at(-1).symbolColor, themes.patina.colors.text[0]);

  window.focused = false;
  window.emit("blur");
  assert.equal(window.overlays.at(-1).symbolColor, themes.patina.colors["text-muted"][0]);

  nativeTheme.shouldUseDarkColors = true;
  nativeTheme.emit("updated");
  assert.equal(window.backgrounds.at(-1), themes.patina.colors.canvas[1]);
  assert.equal(window.overlays.at(-1).symbolColor, themes.patina.colors["text-muted"][1]);

  window.focused = true;
  window.emit("focus");
  assert.equal(window.overlays.at(-1).symbolColor, themes.patina.colors.text[1]);

  window.emit("closed");
  assert.equal(nativeTheme.listenerCount("updated"), 0);
  assert.equal(window.listenerCount("focus"), 0);
  assert.equal(window.listenerCount("blur"), 0);
});
