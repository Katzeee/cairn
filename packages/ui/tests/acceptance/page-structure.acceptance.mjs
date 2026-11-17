import assert from "node:assert/strict";

import { acceptanceTest } from "./support/browser.mjs";

async function openExample(page, id, width) {
  await page.setViewportSize({ height: 700, width });
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#/design-system/preview/${id}`);
  await page.reload();
}

acceptanceTest("A page bar's search keeps editing across width changes and clears on Escape with focus back on its button", async (page) => {
  // The field and its button trade places, so focus can only return once the button is on screen again.
  await openExample(page, "page-bar/section", 420);
  const toggle = page.locator(".cairn-PageBarSearchToggle button");
  await toggle.click();
  const field = page.getByRole("searchbox", { name: "Search skills" });
  await field.waitFor();
  assert.equal(await field.evaluate((input) => input === document.activeElement), true);
  await page.keyboard.type("light");
  await page.getByText("Export scene assets").waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.closest(".cairn-PageBarSearchToggle") !== null);
  await page.getByText("Export scene assets").waitFor();

  await page.setViewportSize({ height: 700, width: 1000 });
  await field.fill("light");
  await page.keyboard.press("Escape");
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.evaluate((input) => input === document.activeElement), true);
  await page.keyboard.type("light");
  await page.setViewportSize({ height: 700, width: 420 });
  await field.waitFor({ state: "visible", timeout: 5000 });
  assert.equal(await field.inputValue(), "light");
  assert.equal(await field.evaluate((input) => input === document.activeElement), true);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.closest(".cairn-PageBarSearchToggle") !== null);
  await page.getByText("Export scene assets").waitFor();
});

acceptanceTest("An inspector keeps its draft and focus when its side panel becomes a sheet and returns", async (page) => {
  await openExample(page, "inspector/properties", 1200);
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  await notes.fill("Check the camera before rendering");

  await page.setViewportSize({ height: 700, width: 700 });
  await page.getByRole("dialog", { name: "Scene properties" }).waitFor();
  assert.equal(await notes.inputValue(), "Check the camera before rendering");
  await page.waitForFunction((input) => input === document.activeElement, await notes.elementHandle());
  await notes.click({ timeout: 5000 });
  await notes.fill("Use the close-up camera");

  await page.setViewportSize({ height: 700, width: 1200 });
  await page.getByRole("dialog", { name: "Scene properties" }).waitFor({ state: "detached" });
  assert.equal(await notes.inputValue(), "Use the close-up camera");
  await page.waitForFunction((input) => input === document.activeElement, await notes.elementHandle());
});

acceptanceTest("A resizable pane's edge moves with the arrow keys and stays within its range", async (page) => {
  await openExample(page, "list-detail/desktop", 1200);
  const edge = page.getByRole("separator", { name: "Resize list" });
  const list = page.locator(".cairn-ListDetailList");
  const width = () => list.evaluate((element) => Math.round(element.getBoundingClientRect().width));
  const start = await width();
  await edge.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await width(), start + 16);
  await page.keyboard.press("End");
  assert.equal(await edge.getAttribute("aria-valuenow"), await edge.getAttribute("aria-valuemax"));
  assert.equal(await width(), Number(await edge.getAttribute("aria-valuemax")));
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await width(), Number(await edge.getAttribute("aria-valuemin")));
});
