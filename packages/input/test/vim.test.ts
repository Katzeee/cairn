// Purpose: Guards @cairn/input/vim modal state machine, hybrid Normal dispatch, text motions/objects, typed registers, dot repeat, IME/Esc ladder, and lifecycle resets.

import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { test } from "node:test";

import type { KeyEventLike } from "../dist/index.js";
import {
  BLACK_HOLE_REGISTER,
  clampNormalOffset,
  commitVimInsertText,
  createVimRegisters,
  createVimState,
  DEFAULT_VIM_REGISTER,
  readVimRegister,
  resolveTextMotion,
  resolveTextObject,
  stepVim,
  VimController,
  writeVimRegister,
  YANK_REGISTER,
  type VimInputContext,
} from "../dist/vim/index.js";

const key = (k: string, mods: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

const textCtx: VimInputContext = { hasTextEditable: true };
const spatialCtx: VimInputContext = { hasTextEditable: false };
const readOnlyCtx: VimInputContext = { hasTextEditable: true, readOnly: true };

function feedKeys(
  keys: readonly KeyEventLike[],
  context: VimInputContext = textCtx,
  initial = createVimState("normal"),
) {
  let state = initial;
  const actions: ReturnType<typeof stepVim>["actions"][number][] = [];
  let lastHandled = false;
  for (const ev of keys) {
    const res = stepVim(state, ev, context);
    state = res.state;
    lastHandled = res.handled;
    actions.push(...res.actions);
  }
  return { state, actions, lastHandled };
}

test("IME composition, modifier-only keys, and progressive Escape ladder (popup -> Insert -> pending -> Visual -> selection -> host)", () => {
  // 1. IME composing events are ignored untouched in every mode.
  let state = createVimState("insert");
  let res = stepVim(state, key("Escape", { isComposing: true }), { hasTextEditable: true, hasActivePopup: true });
  strictEqual(res.handled, false);
  strictEqual(res.state.mode, "insert");
  res = stepVim(state, key("Escape", { keyCode: 229 }), textCtx);
  strictEqual(res.handled, false);
  strictEqual(res.state.mode, "insert");

  // 2. First Escape in Insert with #/@ popup open dismisses popup while staying in Insert.
  res = stepVim(state, key("Escape"), { hasTextEditable: true, hasActivePopup: true });
  strictEqual(res.handled, true);
  strictEqual(res.state.mode, "insert");
  deepStrictEqual(res.actions, [{ type: "dismiss-popup" }]);

  // 3. Second Escape (no popup) exits Insert to Normal.
  res = stepVim(res.state, key("Escape"), { hasTextEditable: true, hasActivePopup: false });
  strictEqual(res.handled, true);
  strictEqual(res.state.mode, "normal");
  deepStrictEqual(res.actions, [{ type: "exit-insert" }]);

  // 4. Modifier-only keys (Shift before G) never clear pending count/operator.
  state = createVimState("normal");
  state = stepVim(state, key("2"), textCtx).state;
  state = stepVim(state, key("Shift", { shiftKey: true }), textCtx).state;
  strictEqual(state.count, 2);
  res = stepVim(state, key("G", { shiftKey: true }), textCtx);
  deepStrictEqual(res.actions, [{ type: "spatial-move", direction: "last", count: 2, extend: false }]);

  // 5. Escape cancels operator-pending without emitting actions, then clears Visual, then clears Normal selection, then falls through to host.
  state = stepVim(createVimState("normal"), key("d"), textCtx).state;
  strictEqual(state.mode, "operator-pending");
  res = stepVim(state, key("Escape"), textCtx);
  strictEqual(res.handled, true);
  strictEqual(res.state.mode, "normal");
  deepStrictEqual(res.actions, []);

  res = stepVim(res.state, key("v"), textCtx);
  strictEqual(res.state.mode, "visual");
  res = stepVim(res.state, key("[", { ctrlKey: true }), textCtx);
  strictEqual(res.state.mode, "normal");
  deepStrictEqual(res.actions, [{ type: "clear-selection" }]);

  res = stepVim(res.state, key("Escape"), { hasTextEditable: true, hasSelection: true });
  strictEqual(res.handled, true);
  deepStrictEqual(res.actions, [{ type: "clear-selection" }]);

  res = stepVim(res.state, key("Escape"), { hasTextEditable: true, hasSelection: false });
  strictEqual(res.handled, false);
  deepStrictEqual(res.actions, []);
});

test("single-layer hybrid Normal dispatches text motions on TextEditable and spatial moves on non-text surfaces", () => {
  // On TextEditable: h/l/w/0/^/$ are text motions, j/k are hybrid-vertical-move, gg/G are spatial-move.
  const textRes = feedKeys([key("h"), key("l"), key("j"), key("k"), key("0"), key("^"), key("$"), key("g"), key("g"), key("G")], textCtx);
  deepStrictEqual(textRes.actions, [
    { type: "text-motion", motion: "left", count: 1, extend: false },
    { type: "text-motion", motion: "right", count: 1, extend: false },
    { type: "hybrid-vertical-move", direction: "down", count: 1, extend: false },
    { type: "hybrid-vertical-move", direction: "up", count: 1, extend: false },
    { type: "text-motion", motion: "line-start", count: 1, extend: false },
    { type: "text-motion", motion: "first-non-blank", count: 1, extend: false },
    { type: "text-motion", motion: "line-end", count: 1, extend: false },
    { type: "spatial-move", direction: "first", count: 1, extend: false },
    { type: "spatial-move", direction: "last", count: 1, extend: false },
  ]);

  // On spatial-only surfaces (Sidebar): h/j/k/l/0/$/gg/G all emit spatial-move, v enters visual-line, folds & Ctrl+W work.
  const spatialRes = feedKeys(
    [key("h"), key("l"), key("j"), key("k"), key("z"), key("a"), key("w", { ctrlKey: true }), key("l")],
    spatialCtx,
  );
  deepStrictEqual(spatialRes.actions, [
    { type: "spatial-move", direction: "left", count: 1, extend: false },
    { type: "spatial-move", direction: "right", count: 1, extend: false },
    { type: "spatial-move", direction: "down", count: 1, extend: false },
    { type: "spatial-move", direction: "up", count: 1, extend: false },
    { type: "fold", action: "toggle" },
    { type: "region-focus", direction: "right" },
  ]);

  const spatialVisual = stepVim(createVimState("normal"), key("v"), spatialCtx);
  strictEqual(spatialVisual.state.mode, "visual-line");
  deepStrictEqual(spatialVisual.actions, [{ type: "enter-visual", linewise: true }]);

  // On read-only TextEditable: motions and yanks work, mutating edits are cleanly blocked without entering Insert.
  const roRes = feedKeys([key("w"), key("y"), key("i"), key("w"), key("i"), key("x"), key("d"), key("d")], readOnlyCtx);
  strictEqual(roRes.state.mode, "normal");
  deepStrictEqual(roRes.actions, [
    { type: "text-motion", motion: "word-forward", count: 1, extend: false },
    {
      type: "text-operator",
      operator: "yank",
      motion: { kind: "text-object", scope: "inner", target: "word" },
      count: 1,
      register: DEFAULT_VIM_REGISTER,
    },
  ]);
});

test("count multiplication, operator-pending combos, Visual/Visual-Line transitions, find-char repeats, and dot repeat", () => {
  // 2d3w multiplies counts to 6; 10j treats trailing 0 as digit while bare 0 is line-start.
  const mult = feedKeys([key("2"), key("d"), key("3"), key("w")], textCtx);
  deepStrictEqual(mult.actions, [
    { type: "text-operator", operator: "delete", motion: "word-forward", count: 6, register: DEFAULT_VIM_REGISTER },
  ]);
  const tenJ = feedKeys([key("1"), key("0"), key("j")], textCtx);
  deepStrictEqual(tenJ.actions, [{ type: "hybrid-vertical-move", direction: "down", count: 10, extend: false }]);

  // Dot repeat replays last change, respects count override, and is NOT clobbered by yy or u.
  const state = mult.state;
  const yy = feedKeys([key("y"), key("y"), key("u"), key("r", { ctrlKey: true })], textCtx, state);
  deepStrictEqual(yy.actions, [
    { type: "item-operator", operator: "yank", scope: "current", count: 1, register: DEFAULT_VIM_REGISTER },
    { type: "undo", count: 1 },
    { type: "redo", count: 1 },
  ]);
  const dotOverride = feedKeys([key("3"), key(".")], textCtx, yy.state);
  deepStrictEqual(dotOverride.actions, [
    { type: "text-operator", operator: "delete", motion: "word-forward", count: 3, register: DEFAULT_VIM_REGISTER },
  ]);

  // Insert-entering change (`ciw` + typed text + Escape) replays via `.` with replayText and stays in Normal.
  const ciw = feedKeys([key("c"), key("i"), key("w")], textCtx);
  strictEqual(ciw.state.mode, "insert");
  const exited = stepVim(ciw.state, key("Escape"), textCtx);
  strictEqual(exited.state.mode, "normal");
  const committed = commitVimInsertText(exited.state, "replaced");
  const replayed = stepVim(committed, key("."), textCtx);
  strictEqual(replayed.state.mode, "normal");
  deepStrictEqual(replayed.actions, [
    {
      type: "text-operator",
      operator: "change",
      motion: { kind: "text-object", scope: "inner", target: "word" },
      count: 1,
      register: DEFAULT_VIM_REGISTER,
      replayText: "replaced",
    },
  ]);

  // Find char `f)` + `;` + `,` inversion, plus `r0` / `f0` / `"0p` where `0` is literal arg.
  const findRes = feedKeys([key("f"), key(")"), key(";"), key(","), key("r"), key("0"), key('"'), key("0"), key("p")], textCtx);
  deepStrictEqual(findRes.actions, [
    { type: "text-motion", motion: { kind: "find-char", direction: "forward", inclusive: true, char: ")" }, count: 1, extend: false },
    { type: "text-motion", motion: { kind: "find-char", direction: "forward", inclusive: true, char: ")", isRepeat: true }, count: 1, extend: false },
    { type: "text-motion", motion: { kind: "find-char", direction: "backward", inclusive: true, char: ")", isRepeat: true }, count: 1, extend: false },
    { type: "replace-char", char: "0", count: 1 },
    { type: "paste", placement: "after", count: 1, register: "0" },
  ]);

  // Visual <-> Visual-Line direct switching, text-object selection `vi(`, and `V j >` indent.
  const visRes = feedKeys([key("v"), key("i"), key("("), key("V"), key("j"), key(">")], textCtx);
  strictEqual(visRes.state.mode, "normal");
  deepStrictEqual(visRes.actions, [
    { type: "enter-visual", linewise: false },
    { type: "select-text-object", object: { kind: "text-object", scope: "inner", target: "parens" }, count: 1 },
    { type: "enter-visual", linewise: true },
    { type: "spatial-move", direction: "down", count: 1, extend: true },
    { type: "visual-operator", operator: "indent", linewise: true, register: DEFAULT_VIM_REGISTER },
  ]);
});

test("typed registers keep text and item payloads distinct across unnamed, yank 0, named, append, and black-hole", () => {
  type NodePayload = readonly string[];
  let store = createVimRegisters<NodePayload>();

  // Yank nodes -> populates both unnamed "" and yank "0.
  store = writeVimRegister(store, DEFAULT_VIM_REGISTER, { kind: "items", payload: ["node-1", "node-2"] }, "yank");
  deepStrictEqual(readVimRegister(store), { kind: "items", payload: ["node-1", "node-2"] });
  deepStrictEqual(readVimRegister(store, YANK_REGISTER), { kind: "items", payload: ["node-1", "node-2"] });

  // Subsequent text delete overwrites unnamed "" while keeping yank "0 intact!
  store = writeVimRegister(store, DEFAULT_VIM_REGISTER, { kind: "text", text: "foo" }, "delete");
  deepStrictEqual(readVimRegister(store), { kind: "text", text: "foo" });
  deepStrictEqual(readVimRegister(store, YANK_REGISTER), { kind: "items", payload: ["node-1", "node-2"] });

  // Named register "a and uppercase append "A concatenate text cleanly.
  store = writeVimRegister(store, "a", { kind: "text", text: "hello " }, "yank");
  store = writeVimRegister(store, "A", { kind: "text", text: "world" }, "yank");
  deepStrictEqual(readVimRegister(store, "a"), { kind: "text", text: "hello world", linewise: false });

  // Black-hole "_ discards without modifying unnamed or named registers.
  const before = store;
  store = writeVimRegister(store, BLACK_HOLE_REGISTER, { kind: "text", text: "discarded" }, "delete");
  strictEqual(store, before);
  strictEqual(readVimRegister(store, BLACK_HOLE_REGISTER), undefined);
});

test("pure text motions and text objects match Neovim semantics (cw vs dw, Unicode words, nested delimiters, seek-forward quotes)", () => {
  // dw eats trailing whitespace, whereas cw stops at word end (classic Neovim rule).
  deepStrictEqual(resolveTextMotion("foo bar baz", 0, "word-forward", 1, "delete"), {
    offset: 4,
    range: { from: 0, to: 4 },
  });
  deepStrictEqual(resolveTextMotion("foo bar baz", 0, "word-forward", 1, "change"), {
    offset: 2,
    range: { from: 0, to: 3 },
  });
  deepStrictEqual(resolveTextMotion("foo bar baz", 0, "word-forward", 2, "change"), {
    offset: 6,
    range: { from: 0, to: 7 },
  });

  // Punctuation vs WORD (`w` stops at `.` while `W` jumps across `a.b`).
  strictEqual(resolveTextMotion("a.b c", 0, "word-forward")?.offset, 1);
  strictEqual(resolveTextMotion("a.b c", 0, "WORD-forward")?.offset, 4);
  strictEqual(resolveTextMotion("  hello", 0, "first-non-blank")?.offset, 2);
  strictEqual(clampNormalOffset("abc", 99), 2);
  strictEqual(clampNormalOffset("", 5), 0);

  // Find/till char forward/backward & miss returns undefined.
  deepStrictEqual(
    resolveTextMotion("a(b)c(d)", 0, { kind: "find-char", direction: "forward", inclusive: true, char: ")" }, 1),
    { offset: 3, range: { from: 0, to: 4 } },
  );
  deepStrictEqual(
    resolveTextMotion("a(b)c(d)", 0, { kind: "find-char", direction: "forward", inclusive: false, char: ")" }, 1),
    { offset: 2, range: { from: 0, to: 3 } },
  );
  // Repeating till-char `;` from index 2 skips the adjacent `)` at 3 and advances to index 6 (`d`).
  deepStrictEqual(
    resolveTextMotion(
      "a(b)c(d)",
      2,
      { kind: "find-char", direction: "forward", inclusive: false, char: ")", isRepeat: true },
      1,
    ),
    { offset: 6, range: { from: 2, to: 7 } },
  );
  strictEqual(
    resolveTextMotion("abc", 0, { kind: "find-char", direction: "forward", inclusive: true, char: "z" }, 1),
    undefined,
  );

  // Text objects: iw / aw (trailing vs leading space), nested 2i(, seek-forward i(, escaped quotes i" / a".
  deepStrictEqual(resolveTextObject("foo bar", 1, { kind: "text-object", scope: "inner", target: "word" }), {
    from: 0,
    to: 3,
  });
  deepStrictEqual(resolveTextObject("foo bar", 1, { kind: "text-object", scope: "around", target: "word" }), {
    from: 0,
    to: 4,
  });
  deepStrictEqual(resolveTextObject("foo bar", 5, { kind: "text-object", scope: "around", target: "word" }), {
    from: 3,
    to: 7,
  });
  deepStrictEqual(resolveTextObject("(outer (inner))", 9, { kind: "text-object", scope: "inner", target: "parens" }, 1), {
    from: 8,
    to: 13,
  });
  deepStrictEqual(resolveTextObject("(outer (inner))", 9, { kind: "text-object", scope: "inner", target: "parens" }, 2), {
    from: 1,
    to: 14,
  });
  deepStrictEqual(resolveTextObject("call(arg)", 0, { kind: "text-object", scope: "inner", target: "parens" }), {
    from: 5,
    to: 8,
  });
  deepStrictEqual(
    resolveTextObject('say "a \\"b\\" c" ok', 1, { kind: "text-object", scope: "inner", target: "double-quote" }),
    { from: 5, to: 14 },
  );
  deepStrictEqual(
    resolveTextObject('say "a \\"b\\" c" ok', 1, { kind: "text-object", scope: "around", target: "double-quote" }),
    { from: 4, to: 15 },
  );
});

test("VimController enforces disabled passthrough, host shortcut passthrough, unbound printable guard, and region/overlay/blur resets", () => {
  const controller = new VimController<readonly string[]>({ enabled: false });
  let notifications = 0;
  const unsub = controller.subscribe(() => {
    notifications++;
  });

  // Disabled Vim passes every key straight through.
  deepStrictEqual(controller.handleKeyDown(key("j"), textCtx), { handled: false, actions: [] });

  // Enabling notifies subscribers and starts in Normal mode.
  controller.setEnabled(true);
  strictEqual(controller.getMode(), "normal");
  strictEqual(notifications, 1);

  // Ctrl+C passes through untouched so platform Copy is never hijacked.
  deepStrictEqual(controller.handleKeyDown(key("c", { ctrlKey: true }), textCtx), { handled: false, actions: [] });

  // Unbound printable letter in Normal is consumed (never leaks text into editor); special keys (F6, Ctrl+K) pass through and clear pending.
  controller.handleKeyDown(key("d"), textCtx);
  strictEqual(controller.getMode(), "operator-pending");
  deepStrictEqual(controller.handleKeyDown(key("k", { ctrlKey: true }), textCtx), { handled: false, actions: [] });
  strictEqual(controller.getMode(), "normal");

  deepStrictEqual(controller.handleKeyDown(key("q"), textCtx), { handled: true, actions: [] });
  deepStrictEqual(controller.handleKeyDown(key("F6"), textCtx), { handled: false, actions: [] });

  // Opening overlay or blurring clears dangling operator-pending without corrupting Insert mode.
  controller.handleKeyDown(key("2"), textCtx);
  controller.handleKeyDown(key("d"), textCtx);
  strictEqual(controller.getMode(), "operator-pending");
  controller.onOverlayOpen();
  strictEqual(controller.getMode(), "normal");
  strictEqual(controller.getState().operatorCount, undefined);

  controller.handleKeyDown(key("i"), textCtx);
  strictEqual(controller.getMode(), "insert");
  controller.onBlur();
  strictEqual(controller.getMode(), "insert");

  // Crossing regions (Main <-> Sidebar) cleanly returns to Normal and clears pending buffers.
  controller.onRegionChange();
  strictEqual(controller.getMode(), "normal");

  unsub();
});
