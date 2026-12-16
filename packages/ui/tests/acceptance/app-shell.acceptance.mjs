import assert from "node:assert/strict";

import { acceptanceTest } from "./support/browser.mjs";

const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);
const mainInert = (page) => page.evaluate(() => document.querySelector("main").inert);

async function openExample(page, id, width) {
  await page.setViewportSize({ height: 700, width });
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#/design-system/preview/app-shell/${id}`);
  await page.reload();
}

acceptanceTest("App shell fixed sidebar keeps focus when its overlay docks as the menu button leaves", async (page) => {
  await openExample(page, "web", 700);
  await page.getByRole("button", { name: "Open navigation" }).click();
  const item = page.getByRole("link", { name: "Forms" });
  await item.focus();

  await page.setViewportSize({ height: 700, width: 1100 });
  await page.getByRole("button", { name: /navigation/ }).waitFor({ state: "detached" });
  assert.equal(await isFocused(item), true);
  assert.equal(await mainInert(page), false);
});

acceptanceTest("A stacked detail's back button stays reachable under the window's top row", async (page) => {
  // The shell's drag strip once covered the whole top row and sat above the stacked panes' page bars.
  await page.setViewportSize({ height: 700, width: 700 });
  await page.evaluate(() => {
    window.location.hash = "#/design-system/preview/list-detail/desktop";
  });
  await page.reload();
  await page.getByRole("button", { name: /Sprint retro/ }).click();
  // Playwright's click fails when another element receives the pointer at the button's center.
  await page.getByRole("button", { name: "Back to Notes" }).click({ timeout: 5_000 });
  await page.getByRole("button", { name: /Sprint retro/ }).focus();
  assert.equal(await page.getByRole("region", { name: "Notes" }).evaluate((element) => element.inert), false);
});

acceptanceTest("Host drag adapters enable CSS app-region dragging for Electron only", async (page) => {
  // Unconditional app-region: drag on sticky page bars triggers WebView2 HWND churn under Tauri's script dragging.
  const openRoute = async (hash) => {
    await page.setViewportSize({ height: 700, width: 1100 });
    await page.evaluate((nextHash) => {
      window.location.hash = nextHash;
    }, hash);
  };
  const appRegionOf = (locator) =>
    locator.evaluate((element) => {
      const style = getComputedStyle(element);
      return style.getPropertyValue("app-region").trim() || style.getPropertyValue("-webkit-app-region").trim();
    });

  await openRoute("#/test/window-chrome/tauri-shell");
  const tauriBar = page.locator("header.cairn-PageBar[data-window-drag-region]");
  const tauriChrome = page.locator(".cairn-AppShellChrome[data-window-drag-region]");
  const tauriToggleStrip = page.locator(".cairn-AppShellChromeToggle[data-window-drag-region]");
  await tauriBar.waitFor();
  assert.equal(await tauriBar.getAttribute("data-tauri-drag-region"), "deep");
  assert.equal(await tauriChrome.getAttribute("data-tauri-drag-region"), "deep");
  assert.equal(await tauriToggleStrip.getAttribute("data-tauri-drag-region"), "deep");
  assert.notEqual(await appRegionOf(tauriBar), "drag");
  assert.notEqual(await appRegionOf(tauriChrome), "drag");
  assert.notEqual(await appRegionOf(tauriToggleStrip), "drag");

  await openRoute("#/test/window-chrome/electron-shell");
  const electronBar = page.locator("header.cairn-PageBar[data-window-drag-region]");
  const electronChrome = page.locator(".cairn-AppShellChrome[data-window-drag-region]");
  const electronToggleStrip = page.locator(".cairn-AppShellChromeToggle[data-window-drag-region]");
  await electronBar.waitFor();
  assert.equal(await appRegionOf(electronBar), "drag");
  assert.equal(await appRegionOf(electronBar.getByRole("button", { name: "Refresh" })), "no-drag");
  assert.equal(await appRegionOf(electronChrome), "drag");
  assert.equal(await appRegionOf(electronToggleStrip), "drag");
  assert.equal(await appRegionOf(electronToggleStrip.getByRole("button")), "no-drag");

  await openRoute("#/test/window-chrome/tauri-title-bar");
  const tauriTitleBar = page.locator(".cairn-TitleBar[data-window-drag-region]");
  await tauriTitleBar.waitFor();
  assert.equal(await tauriTitleBar.getAttribute("data-tauri-drag-region"), "deep");
  assert.notEqual(await appRegionOf(tauriTitleBar), "drag");

  await openRoute("#/test/window-chrome/electron-title-bar");
  const electronTitleBar = page.locator(".cairn-TitleBar[data-window-drag-region]");
  await electronTitleBar.waitFor();
  assert.equal(await appRegionOf(electronTitleBar), "drag");
  assert.equal(await appRegionOf(electronTitleBar.getByRole("button", { name: "Settings" })), "no-drag");
});
