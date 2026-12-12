// Purpose: Guards FocusScopeRegistry bubbling, overlay priority, IME guarding, multi-chord matching, and three-state selection invariants.

import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { test } from "node:test";

import {
  clearSelection,
  EMPTY_SURFACE_STATE,
  FocusScopeRegistry,
  hasItemSelection,
  KeySequenceMatcher,
  pruneSurfaceSelection,
  selectedItemKeys,
  selectSingleItem,
  setContextAnchor,
  setCursor,
  setTextSelection,
  stepItemSelection,
  toggleItemSelection,
  type KeyEventLike,
  type KeySequenceBinding,
} from "../dist/index.js";

const key = (k: string, mods: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

test("FocusScopeRegistry dispatches overlays by priority before active surface chain and ignores composing events", () => {
  const registry = new FocusScopeRegistry<string>();
  const order: string[] = [];

  registry.register({
    id: "shell",
    onKeyDown: () => {
      order.push("shell");
      return false;
    },
  });
  registry.register({
    id: "pane",
    parentId: "shell",
    onKeyDown: () => {
      order.push("pane");
      return false;
    },
  });
  registry.register({
    id: "outline",
    parentId: "pane",
    onKeyDown: (event) => {
      order.push("outline");
      return event.key === "Backspace";
    },
  });
  registry.register({
    id: "completion",
    layer: "overlay",
    order: 10,
    onKeyDown: (event) => {
      order.push("completion");
      return event.key === "Escape";
    },
  });
  registry.activate("outline");

  // IME composing events must pass straight through untouched.
  strictEqual(registry.dispatchKeyDown(key("Escape", { isComposing: true })), false);
  strictEqual(registry.dispatchKeyDown(key("Escape", { keyCode: 229 })), false);
  deepStrictEqual(order, []);

  // Overlay wins for Escape without reaching outline/pane/shell.
  strictEqual(registry.dispatchKeyDown(key("Escape")), true);
  deepStrictEqual(order, ["completion"]);

  // Unhandled key in overlay bubbles through active surface chain and stops at the consumer.
  order.length = 0;
  strictEqual(registry.dispatchKeyDown(key("Backspace")), true);
  deepStrictEqual(order, ["completion", "outline"]);
});

test("FocusScopeRegistry notifies deactivated sibling branches without deactivating shared ancestors", () => {
  const registry = new FocusScopeRegistry();
  const deactivated: string[] = [];

  registry.register({ id: "pane", onDeactivate: () => deactivated.push("pane") });
  registry.register({ id: "outlineA", parentId: "pane", onDeactivate: () => deactivated.push("outlineA") });
  registry.register({ id: "fieldValue", parentId: "outlineA", onDeactivate: () => deactivated.push("fieldValue") });
  registry.register({ id: "outlineB", parentId: "pane", onDeactivate: () => deactivated.push("outlineB") });

  registry.activate("fieldValue");
  registry.activate("outlineA");
  deepStrictEqual(deactivated, ["fieldValue"]);

  deactivated.length = 0;
  registry.activate("outlineB");
  deepStrictEqual(deactivated, ["outlineA"]);
});

test("FocusScopeRegistry bubbles child boundary navigation up ancestor scopes until handled", () => {
  const registry = new FocusScopeRegistry();
  const calls: string[] = [];

  registry.register({
    id: "pane",
    onChildNavigate: (direction, childId) => {
      calls.push(`pane:${direction}:${childId}`);
      return true;
    },
  });
  registry.register({
    id: "outline",
    parentId: "pane",
    onChildNavigate: (direction, childId, origin) => {
      calls.push(`outline:${direction}:${childId}:${origin?.itemKey ?? ""}`);
      return childId === "field-value";
    },
  });
  registry.register({ id: "field-value", parentId: "outline" });

  strictEqual(registry.dispatchChildNavigate("field-value", "down", { itemKey: "row-1", slot: "value" }), true);
  deepStrictEqual(calls, ["outline:down:field-value:row-1"]);

  calls.length = 0;
  strictEqual(registry.dispatchChildNavigate("outline", "down"), true);
  deepStrictEqual(calls, ["pane:down:outline"]);

  // Symmetric parent -> child inspection and child selection-expansion bubbling.
  deepStrictEqual(
    registry.getChildren("outline").map((child) => child.id),
    ["field-value"],
  );
  const expandCalls: string[] = [];
  registry.register({
    id: "outline-sel",
    onChildExpandSelection: (direction, childId, origin) => {
      expandCalls.push(`${direction}:${childId}:${origin?.itemKey ?? ""}`);
      return true;
    },
  });
  registry.register({ id: "value-sel", parentId: "outline-sel" });
  strictEqual(registry.dispatchChildExpandSelection("value-sel", "down", { itemKey: "row-1", slot: "value" }), true);
  deepStrictEqual(expandCalls, ["down:value-sel:row-1"]);
});

test("KeySequenceMatcher resolves single-chord and multi-chord sequences and resets on mismatch", () => {
  const bindings: readonly KeySequenceBinding<string>[] = [
    { sequence: [{ key: "k", mod: true }], action: "command.open" },
    { sequence: [{ key: "g" }, { key: "g" }], action: "nav.top" },
    { sequence: [{ key: " " }, { key: "f" }], action: "nav.search" },
  ];
  const matcher = new KeySequenceMatcher<string>();

  deepStrictEqual(matcher.feed(key("k", { ctrlKey: true }), bindings, "other"), {
    status: "matched",
    action: "command.open",
  });

  strictEqual(matcher.feed(key("g"), bindings, "other").status, "pending");
  strictEqual(matcher.pendingCount, 1);
  deepStrictEqual(matcher.feed(key("g"), bindings, "other"), { status: "matched", action: "nav.top" });
  strictEqual(matcher.pendingCount, 0);

  // Mismatched second key clears pending state and re-evaluates fresh key as a potential prefix.
  strictEqual(matcher.feed(key(" "), bindings, "other").status, "pending");
  strictEqual(matcher.feed(key("g"), bindings, "other").status, "pending");
  deepStrictEqual(matcher.feed(key("g"), bindings, "other"), { status: "matched", action: "nav.top" });
});

test("SurfaceSelectionState keeps cursor, mutually exclusive text/item selection, and contextAnchor orthogonal", () => {
  const ordered = ["a", "b", "c", "d"];
  let state = setCursor(EMPTY_SURFACE_STATE, { itemKey: "b", slot: "label" });
  state = setContextAnchor(state, "c");
  deepStrictEqual(state.cursor, { itemKey: "b", slot: "label" });
  strictEqual(state.contextAnchor, "c");
  strictEqual(hasItemSelection(state), false);

  // Entering text selection preserves contextAnchor and cursor, and excludes item selection.
  state = setTextSelection(state, "b", 1, 4, "label");
  deepStrictEqual(state.selection, { kind: "text", itemKey: "b", slot: "label", from: 1, to: 4 });
  strictEqual(state.contextAnchor, "c");

  // Entering item selection replaces text selection (mutual exclusion) without touching contextAnchor.
  state = selectSingleItem(state, "b");
  strictEqual(state.selection.kind, "items");
  deepStrictEqual([...selectedItemKeys(state)], ["b"]);
  strictEqual(state.contextAnchor, "c");

  // Clearing contextAnchor never touches batch selection.
  state = setContextAnchor(state, undefined);
  deepStrictEqual([...selectedItemKeys(state)], ["b"]);

  // Shift stepping with selectCurrentFirst selects anchor first, then extends range.
  let stepped = stepItemSelection(EMPTY_SURFACE_STATE, ordered, "b", "down", { selectCurrentFirst: true });
  deepStrictEqual([...selectedItemKeys(stepped)], ["b"]);
  stepped = stepItemSelection(stepped, ordered, "b", "down", { selectCurrentFirst: true });
  deepStrictEqual([...selectedItemKeys(stepped)], ["b", "c"]);
  stepped = stepItemSelection(stepped, ordered, "b", "up", { selectCurrentFirst: true });
  deepStrictEqual([...selectedItemKeys(stepped)], ["b"]);

  // Toggle and prune preserve valid anchors and clear removed contextAnchor.
  let toggled = toggleItemSelection(stepped, "d");
  toggled = setContextAnchor(toggled, "d");
  const pruned = pruneSurfaceSelection(toggled, ["a", "b", "c"]);
  deepStrictEqual([...selectedItemKeys(pruned)], ["b"]);
  strictEqual(pruned.contextAnchor, undefined);

  // Clearing selection keeps cursor intact.
  const cleared = clearSelection(pruned);
  deepStrictEqual(cleared.selection, { kind: "none" });
  deepStrictEqual(cleared.cursor, { itemKey: "d" });
});
