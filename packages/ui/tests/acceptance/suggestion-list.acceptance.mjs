// Purpose: Verifies useSuggestionList preserves explicit pointer/programmatic selection of the default item across async refreshes and forwards accept modifiers.

import assert from "node:assert/strict";

import { acceptanceTest } from "./support/browser.mjs";

async function openFixture(page) {
  await page.evaluate(() => {
    window.location.hash = "#/test/suggestion-list";
  });
  await page.getByRole("textbox", { name: "Suggestion input" }).waitFor();
}

async function readAccepted(page) {
  const raw = await page.getByTestId("accepted").textContent();
  return raw ? JSON.parse(raw) : null;
}

acceptanceTest(
  "A suggestion list follows defaultActiveId when untouched, locks explicit pointer or select choices across refreshes, and forwards modifiers",
  async (page) => {
    await openFixture(page);
    const input = page.getByRole("textbox", { name: "Suggestion input" });
    const refresh = page.getByRole("button", { name: "Refresh results" });
    const selectAlice = page.getByRole("button", { name: "Select Alice" });
    const reset = page.getByRole("button", { name: "Reset session" });

    // 1. Untouched default has selectedId="" and switches to Andrew when async results arrive.
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "");
    await refresh.click();
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "");
    await input.focus();
    await page.keyboard.press("Enter");
    assert.deepStrictEqual(await readAccepted(page), {
      id: "andrew",
      modifiers: { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false },
    });

    // 2. Moving pointer directly onto already-default Alice records selectedId="alice" and locks Alice across refresh.
    await reset.click();
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "");
    const aliceOption = page.getByRole("option", { name: "Alice" });
    const bounds = await aliceOption.boundingBox();
    assert.ok(bounds !== null);
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "alice");
    await refresh.click();
    await input.focus();
    await page.keyboard.press("Enter");
    assert.deepStrictEqual(await readAccepted(page), {
      id: "alice",
      modifiers: { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false },
    });

    // 2b. ArrowUp to Create then ArrowDown back to Alice records selectedId="alice" even though Alice is defaultActiveId.
    await reset.click();
    await input.focus();
    await page.keyboard.press("ArrowUp");
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "create");
    await page.keyboard.press("ArrowDown");
    assert.strictEqual(await page.getByTestId("selected-id").textContent(), "alice");
    await refresh.click();
    await input.focus();
    await page.keyboard.press("Enter");
    assert.deepStrictEqual(await readAccepted(page), {
      id: "alice",
      modifiers: { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false },
    });

    // 3. Programmatic select("alice") locks Alice across refresh and Shift+Enter forwards shiftKey.
    await reset.click();
    await selectAlice.click();
    await refresh.click();
    await input.focus();
    await page.keyboard.press("Shift+Enter");
    assert.deepStrictEqual(await readAccepted(page), {
      id: "alice",
      modifiers: { altKey: false, ctrlKey: false, metaKey: false, shiftKey: true },
    });

    // 4. Ctrl+Enter and Shift+Click forward exact modifier snapshots.
    await page.keyboard.press("Control+Enter");
    assert.deepStrictEqual(await readAccepted(page), {
      id: "alice",
      modifiers: { altKey: false, ctrlKey: true, metaKey: false, shiftKey: false },
    });
    await page.getByRole("option", { name: "Create" }).click({ modifiers: ["Shift"] });
    assert.deepStrictEqual(await readAccepted(page), {
      id: "create",
      modifiers: { altKey: false, ctrlKey: false, metaKey: false, shiftKey: true },
    });
  },
);
