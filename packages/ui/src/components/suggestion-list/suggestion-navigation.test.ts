import { describe, expect, it } from "vitest";

import {
  activeSuggestionId,
  edgeSuggestionId,
  pageSuggestionId,
  resolveSuggestionSelection,
  revealSuggestionScrollTop,
  selectSuggestion,
  stepSuggestionId,
  suggestionAction,
  suggestionModifiers,
  type SuggestionKeyBinding,
  type SuggestionKeyboardEvent,
} from "./suggestion-navigation.js";

const key = (value: string, modifiers: Partial<SuggestionKeyboardEvent> = {}): SuggestionKeyboardEvent => ({
  key: value,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  isComposing: false,
  ...modifiers,
});

describe("suggestion keyboard routing", () => {
  it("accepts plain Tab and Enter and leaves modified keys and composition to their owners", () => {
    expect(suggestionAction(key("Tab"))).toBe("accept");
    expect(suggestionAction(key("Enter"))).toBe("accept");
    expect(suggestionAction(key("Enter", { ctrlKey: true }))).toBeNull();
    expect(suggestionAction(key("ArrowDown", { shiftKey: true }))).toBeNull();
    expect(suggestionAction(key("Enter", { isComposing: true }))).toBeNull();
    expect(suggestionAction(key("Home"))).toBeNull();
    expect(suggestionAction(key("End"))).toBeNull();
  });

  it("lets registered chords override or disable defaults without swallowing other modifiers", () => {
    const bindings = [
      { key: "Enter", action: null },
      { key: "Enter", control: true, action: "accept" },
      { key: "Tab", action: "next" },
    ] as const;
    expect(suggestionAction(key("Enter"), bindings)).toBeNull();
    expect(suggestionAction(key("Enter", { ctrlKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { ctrlKey: true, shiftKey: true }), bindings)).toBeNull();
    expect(suggestionAction(key("Tab"), bindings)).toBe("next");
  });
  it("supports opt-in modified accept chords while preserving IME and unbound modifiers", () => {
    const bindings: readonly SuggestionKeyBinding[] = [
      { key: "Enter", shift: true, action: "accept" },
      { key: "Tab", shift: true, action: "accept" },
      { key: "Enter", control: true, action: "accept" },
      { key: "Enter", meta: true, action: "accept" },
      { key: "Enter", control: true, shift: true, action: "accept" },
      { key: "Enter", meta: true, shift: true, action: "accept" },
    ];
    expect(suggestionAction(key("Enter", { shiftKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Tab", { shiftKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { ctrlKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { metaKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { ctrlKey: true, shiftKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { metaKey: true, shiftKey: true }), bindings)).toBe("accept");
    expect(suggestionAction(key("Enter", { altKey: true }), bindings)).toBeNull();
    expect(suggestionAction(key("Enter", { shiftKey: true, isComposing: true }), bindings)).toBeNull();
  });

  it("extracts plain modifier snapshots without leaking source events", () => {
    expect(suggestionModifiers()).toEqual({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });
    expect(suggestionModifiers(key("Enter", { ctrlKey: true, shiftKey: true }))).toEqual({
      altKey: false,
      ctrlKey: true,
      metaKey: false,
      shiftKey: true,
    });
  });
});

describe("suggestion selection and viewport", () => {
  it("retains the selected identity across reordering and chooses a valid fallback after removal", () => {
    expect(activeSuggestionId([{ id: "c" }, { id: "a" }, { id: "b" }], "b")).toBe("b");
    expect(activeSuggestionId([{ id: "c" }, { id: "a" }], "b")).toBe("c");
    expect(activeSuggestionId([{ id: "c", disabled: true }, { id: "a" }], "c")).toBe("a");
    expect(activeSuggestionId([], "b")).toBeNull();
  });

  it("prefers defaultId over the first enabled item when no explicit selection exists", () => {
    const items = [{ id: "create" }, { id: "match-1" }, { id: "match-2" }];
    expect(activeSuggestionId(items, null, "match-1")).toBe("match-1");
    expect(activeSuggestionId(items, "create", "match-1")).toBe("create");
    expect(activeSuggestionId(items, "removed", "match-1")).toBe("match-1");
    expect(activeSuggestionId([{ id: "create" }, { id: "match-1", disabled: true }], null, "match-1")).toBe("create");
    expect(activeSuggestionId(items, null, "missing")).toBe("create");
  });

  it("tracks explicit user selection separately from defaultActiveId across async updates and session changes", () => {
    // Initial loading render: only Create is present -> activeId is Create, but no explicit selection is locked.
    const loading = resolveSuggestionSelection({ sessionKey: null, id: null }, "s1", [{ id: "create" }], "create");
    expect(loading.activeId).toBe("create");
    expect(loading.nextSelection).toEqual({ sessionKey: "s1", id: null });

    // Async matches arrive in the same session -> defaultActiveId takes effect cleanly instead of staying stuck on Create.
    const loadedItems = [{ id: "create" }, { id: "m1" }, { id: "m2" }];
    const loaded = resolveSuggestionSelection(loading.nextSelection, "s1", loadedItems, "m1");
    expect(loaded.activeId).toBe("m1");
    expect(loaded.nextSelection).toBe(loading.nextSelection);

    // Once the user explicitly selects Create, later updates keep Create active.
    const explicitCreate = selectSuggestion(loaded.nextSelection, "s1", loadedItems, "create");
    const afterUserUp = resolveSuggestionSelection(
      explicitCreate,
      "s1",
      [{ id: "create" }, { id: "m0" }, { id: "m1" }],
      "m0",
    );
    expect(afterUserUp.activeId).toBe("create");
    expect(afterUserUp.nextSelection).toBe(explicitCreate);

    // Explicitly selecting the item that is already the default locks it across async refreshes.
    const initial = resolveSuggestionSelection(
      { sessionKey: null, id: null },
      "s1",
      [{ id: "create" }, { id: "alice" }, { id: "bob" }],
      "alice",
    );
    expect(initial.activeId).toBe("alice");
    const explicitAlice = selectSuggestion(
      initial.nextSelection,
      "s1",
      [{ id: "create" }, { id: "alice" }, { id: "bob" }],
      "alice",
    );
    expect(explicitAlice).toEqual({ sessionKey: "s1", id: "alice" });
    expect(
      selectSuggestion(explicitAlice, "s1", [{ id: "create" }, { id: "alice" }, { id: "bob" }], "alice"),
    ).toBe(explicitAlice);
    const afterDefaultShift = resolveSuggestionSelection(
      explicitAlice,
      "s1",
      [{ id: "create" }, { id: "andrew" }, { id: "alice" }, { id: "bob" }],
      "andrew",
    );
    expect(afterDefaultShift.activeId).toBe("alice");
    expect(afterDefaultShift.nextSelection).toBe(explicitAlice);

    // Closed sessions, missing ids, and disabled items are ignored by selectSuggestion.
    const withDisabled = [{ id: "create" }, { id: "disabled", disabled: true }];
    expect(selectSuggestion(initial.nextSelection, null, withDisabled, "create")).toBe(initial.nextSelection);
    expect(selectSuggestion(initial.nextSelection, "s1", withDisabled, "missing")).toBe(initial.nextSelection);
    expect(selectSuggestion(initial.nextSelection, "s1", withDisabled, "disabled")).toBe(initial.nextSelection);

    // Removing an explicitly chosen item falls back to defaultId and clears stale selection so it won't resurrect later.
    const explicitM2 = selectSuggestion(loaded.nextSelection, "s1", loadedItems, "m2");
    const afterRemoval = resolveSuggestionSelection(explicitM2, "s1", [{ id: "create" }, { id: "m1" }], "m1");
    expect(afterRemoval.activeId).toBe("m1");
    expect(afterRemoval.nextSelection).toEqual({ sessionKey: "s1", id: null });
    const afterReturn = resolveSuggestionSelection(afterRemoval.nextSelection, "s1", loadedItems, "m1");
    expect(afterReturn.activeId).toBe("m1");

    // Switching sessionKey resets explicit selection to the new session's defaultActiveId.
    const nextSession = resolveSuggestionSelection(explicitCreate, "s2", loadedItems, "m1");
    expect(nextSession.activeId).toBe("m1");
    expect(nextSession.nextSelection).toEqual({ sessionKey: "s2", id: null });
  });

  it("skips disabled items when stepping or jumping to edges", () => {
    const items = [{ id: "a", disabled: true }, { id: "b" }, { id: "c", disabled: true }, { id: "d" }];
    expect(stepSuggestionId(items, "b", 1)).toBe("d");
    expect(stepSuggestionId(items, "d", 1)).toBe("b");
    expect(stepSuggestionId(items, "b", -1)).toBe("d");
    expect(edgeSuggestionId(items, "first")).toBe("b");
    expect(edgeSuggestionId(items, "last")).toBe("d");
  });

  it("moves by the visible height with variable-height rows and stops at the ends", () => {
    const rows = [
      { id: "a", top: 0, height: 30 },
      { id: "b", top: 30, height: 70 },
      { id: "c", top: 100, height: 30 },
      { id: "d", top: 130, height: 45 },
      { id: "e", top: 175, height: 30 },
    ];
    expect(pageSuggestionId(rows, "a", 100, 1)).toBe("c");
    expect(pageSuggestionId(rows, "d", 100, -1)).toBe("b");
    expect(pageSuggestionId(rows, "e", 100, 1)).toBe("e");
  });

  it("reveals only the clipped part and leaves already-visible rows alone", () => {
    expect(revealSuggestionScrollTop(0, 100, { id: "a", top: 70, height: 50 })).toBe(20);
    expect(revealSuggestionScrollTop(40, 100, { id: "b", top: 20, height: 30 })).toBe(20);
    expect(revealSuggestionScrollTop(40, 100, { id: "c", top: 70, height: 40 })).toBe(40);
    expect(revealSuggestionScrollTop(40, 100, { id: "d", top: 45, height: 180 })).toBe(45);
  });
});
