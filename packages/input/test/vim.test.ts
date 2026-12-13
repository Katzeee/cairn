// Purpose: Guards @cairn/input/vim modal state machine, two-phase execution commit, grapheme-safe motions, explicit line targets, visual spans, typed registers, host key ownership, and lifecycle resets.

import { deepStrictEqual, notDeepStrictEqual, strictEqual } from "node:assert/strict";
import { test } from "node:test";

import type { KeyEventLike } from "../dist/index.js";
import {
  BLACK_HOLE_REGISTER,
  clampNormalOffset,
  commitVimExecution,
  commitVimInsertText,
  createVimRegisters,
  createVimState,
  DEFAULT_VIM_REGISTER,
  isVimWordMotion,
  readVimRegister,
  resolveMultiUnitWordMotion,
  resolveTextMotion,
  resolveTextObject,
  stepVim,
  VimController,
  writeVimRegister,
  YANK_REGISTER,
  type VimAction,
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

/** Feeds keys through `stepVim`, optionally auto-confirming staged executions (`confirm = true` by default). */
function feedKeys(
  keys: readonly KeyEventLike[],
  context: VimInputContext = textCtx,
  initial = createVimState("normal"),
  confirm: boolean | ((action: VimAction) => boolean) = true,
) {
  let state = initial;
  const actions: VimAction[] = [];
  let lastHandled = false;
  for (const ev of keys) {
    const res = stepVim(state, ev, context);
    state = res.state;
    lastHandled = res.handled;
    actions.push(...res.actions);
    if (state.pendingExecution !== undefined && confirm !== false) {
      const applied = typeof confirm === "function" ? confirm(state.pendingExecution.action) : confirm;
      state = commitVimExecution(state, { applied });
    }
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
  deepStrictEqual(res.actions, [{ type: "goto-line", line: 2, extend: false }]);

  // 5. Escape cancels operator-pending without emitting actions, then clears Visual, then clears Normal selection, then falls through to host.
  state = stepVim(createVimState("normal"), key("d"), textCtx).state;
  strictEqual(state.mode, "operator-pending");
  res = stepVim(state, key("Escape"), textCtx);
  strictEqual(res.handled, true);
  strictEqual(res.state.mode, "normal");
  deepStrictEqual(res.actions, []);

  res = stepVim(res.state, key("v"), textCtx);
  strictEqual(res.state.mode, "normal");
  res = { ...res, state: commitVimExecution(res.state, { applied: true }) };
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

test("single-layer hybrid Normal dispatches text motions on TextEditable, spatial moves on non-text surfaces, and blocks all mutations including undo/redo in readOnly", () => {
  const textRes = feedKeys(
    [key("h"), key("l"), key("j"), key("k"), key("0"), key("^"), key("$"), key("g"), key("g"), key("G")],
    textCtx,
  );
  deepStrictEqual(textRes.actions, [
    { type: "text-motion", motion: "left", count: 1, extend: false },
    { type: "text-motion", motion: "right", count: 1, extend: false },
    { type: "spatial-move", direction: "down", count: 1, extend: false },
    { type: "spatial-move", direction: "up", count: 1, extend: false },
    { type: "text-motion", motion: "line-start", count: 1, extend: false },
    { type: "text-motion", motion: "first-non-blank", count: 1, extend: false },
    { type: "text-motion", motion: "line-end", count: 1, extend: false },
    { type: "spatial-move", direction: "first", count: 1, extend: false },
    { type: "spatial-move", direction: "last", count: 1, extend: false },
  ]);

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
  strictEqual(spatialVisual.state.mode, "normal");
  deepStrictEqual(spatialVisual.actions, [{ type: "enter-visual", linewise: true }]);
  strictEqual(commitVimExecution(spatialVisual.state, { applied: false }).mode, "normal");
  strictEqual(commitVimExecution(spatialVisual.state, { applied: true }).mode, "visual-line");

  // Read-only TextEditable allows motions and yank, while blocking edits AND undo/redo.
  const roRes = feedKeys(
    [key("w"), key("y"), key("i"), key("w"), key("i"), key("x"), key("d"), key("d"), key("u"), key("r", { ctrlKey: true })],
    readOnlyCtx,
  );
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

test("explicit line targets (d1G vs dG, 1G vs G, 5gg vs gg) and counted dot repeats share one command resolver", () => {
  const dG = feedKeys([key("d"), key("G")], textCtx);
  const d1G = feedKeys([key("d"), key("1"), key("G")], textCtx);
  const d3G = feedKeys([key("d"), key("3"), key("G")], textCtx);
  notDeepStrictEqual(d1G.actions, dG.actions);
  deepStrictEqual(dG.actions, [
    { type: "item-operator", operator: "delete", scope: "motion", motion: "last", count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
  deepStrictEqual(d1G.actions, [
    {
      type: "item-operator",
      operator: "delete",
      scope: "motion",
      motion: "line",
      line: 1,
      count: 1,
      register: DEFAULT_VIM_REGISTER,
    },
  ]);

  deepStrictEqual(feedKeys([key("5"), key("g"), key("g")], textCtx).actions, [
    { type: "goto-line", line: 5, extend: false },
  ]);
  deepStrictEqual(feedKeys([key("g"), key("g")], textCtx).actions, [
    { type: "spatial-move", direction: "first", count: 1, extend: false },
  ]);

  // Uncounted `.` after `dG` keeps default last-line target; `1.` / `3.` after `dG`/`dgg`/`d4G`/`d4gg` rebind absolute destination line.
  const dotAfterDg = feedKeys([key("4"), key("G"), key(".")], textCtx, dG.state);
  deepStrictEqual(dotAfterDg.actions.at(-1), dG.actions[0]);

  for (const seq of [
    [key("d"), key("G")],
    [key("d"), key("g"), key("g")],
    [key("d"), key("4"), key("G")],
    [key("d"), key("4"), key("g"), key("g")],
  ]) {
    const initial = feedKeys([...seq, key("4"), key("G")], textCtx);
    const dot1 = feedKeys([key("1"), key(".")], textCtx, initial.state);
    deepStrictEqual(dot1.actions, d1G.actions);
    // Subsequent uncounted `.` retains the explicit line destination `1` just like Vim 9.1.
    deepStrictEqual(feedKeys([key(".")], textCtx, dot1.state).actions, d1G.actions);
    const dot3 = feedKeys([key("3"), key(".")], textCtx, initial.state);
    deepStrictEqual(dot3.actions, d3G.actions);
  }
});

test("two-phase execution confirmation prevents failed dfZ / ci( from clobbering lastChange or entering Insert", () => {
  // Confirm initial `x` edit.
  const afterX = feedKeys([key("x")], textCtx);

  // Attempt `dfZ` against `"one two"` where `'Z'` is missing: host confirms `applied: false`.
  const dfZ = feedKeys([key("d"), key("f"), key("Z")], textCtx, afterX.state, (action) => {
    if (action.type === "text-operator" && typeof action.motion === "object" && action.motion.kind === "find-char") {
      return resolveTextMotion("one two", 0, action.motion, action.count, action.operator) !== undefined;
    }
    return true;
  });
  strictEqual(dfZ.state.mode, "normal");
  // `.` still replays the prior confirmed `x`, NOT the failed `dfZ`.
  deepStrictEqual(feedKeys([key(".")], textCtx, dfZ.state).actions, feedKeys([key(".")], textCtx, afterX.state).actions);

  // Attempt `ci(` against `"one two"` with no parentheses: before confirmation (and after `applied: false`), mode never becomes Insert!
  const unconfirmedCi = feedKeys([key("c"), key("i"), key("(")], textCtx, createVimState("normal"), false);
  strictEqual(unconfirmedCi.state.mode, "normal");
  const abortedCi = commitVimExecution(unconfirmedCi.state, { applied: false });
  strictEqual(abortedCi.mode, "normal");

  // Confirming `ciw` transitions to Insert; Escape + commitInsertText records replayable change in either order.
  const confirmedCi = feedKeys([key("c"), key("i"), key("w")], textCtx);
  strictEqual(confirmedCi.state.mode, "insert");
  const exited = stepVim(confirmedCi.state, key("Escape"), textCtx);
  strictEqual(exited.state.mode, "normal");
  const committedAfter = commitVimInsertText(exited.state, "replaced");
  const replayed = feedKeys([key(".")], textCtx, committedAfter);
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
});

test("count multiplication, visual span repeat (Vd vs Vjjd), explicit dot count retention (x3..), and find-char repeats", () => {
  // 2d3w multiplies counts to 6; 10j treats trailing 0 as digit while bare 0 is line-start.
  deepStrictEqual(feedKeys([key("2"), key("d"), key("3"), key("w")], textCtx).actions, [
    { type: "text-operator", operator: "delete", motion: "word-forward", count: 6, register: DEFAULT_VIM_REGISTER },
  ]);
  deepStrictEqual(feedKeys([key("1"), key("0"), key("j")], textCtx).actions, [
    { type: "spatial-move", direction: "down", count: 10, extend: false },
  ]);

  // `x3..` retains explicit dot count `3` for subsequent uncounted `.` repeats -> [1, 3, 3].
  const x3DotDot = feedKeys([key("x"), key("3"), key("."), key(".")], textCtx);
  deepStrictEqual(
    x3DotDot.actions.map((a) => ("count" in a ? a.count : undefined)),
    [1, 3, 3],
  );

  // `Vd` replays 1-line delete, `Vjjd` replays 3-line delete, and `Vjjojd` (with anchor swap `o`) replays 2-line delete — preserving Visual origin!
  const vd = feedKeys([key("V"), key("d")], textCtx);
  const vjjd = feedKeys([key("V"), key("j"), key("j"), key("d")], textCtx);
  const vjjojd = feedKeys([key("V"), key("j"), key("j"), key("o"), key("j"), key("d")], textCtx);
  const dotVd = feedKeys([key(".")], textCtx, vd.state).actions;
  const dotVjjd = feedKeys([key(".")], textCtx, vjjd.state).actions;
  const dotVjjojd = feedKeys([key(".")], textCtx, vjjojd.state).actions;
  notDeepStrictEqual(dotVd, dotVjjd);
  deepStrictEqual(dotVd, [
    { type: "visual-operator", operator: "delete", linewise: true, lineCount: 1, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
  deepStrictEqual(dotVjjd, [
    { type: "visual-operator", operator: "delete", linewise: true, lineCount: 3, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
  deepStrictEqual(dotVjjojd, [
    { type: "visual-operator", operator: "delete", linewise: true, lineCount: 2, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);

  // Characterwise visual tracks `(anchor, head)` across `o` anchor swap: `vllold` = 2 chars vs `vllld` = 4 chars, and host `visualCharCount` overrides.
  const vllold = feedKeys([key("v"), key("l"), key("l"), key("o"), key("l"), key("d")], textCtx);
  const vllld = feedKeys([key("v"), key("l"), key("l"), key("l"), key("d")], textCtx);
  deepStrictEqual(feedKeys([key(".")], textCtx, vllold.state).actions, [
    { type: "visual-operator", operator: "delete", linewise: false, charCount: 2, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
  deepStrictEqual(feedKeys([key(".")], textCtx, vllld.state).actions, [
    { type: "visual-operator", operator: "delete", linewise: false, charCount: 4, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
  const vfdVisual = feedKeys([key("v"), key("f"), key(")")], textCtx);
  const vfdUnconfirmed = stepVim(vfdVisual.state, key("d"), textCtx);
  const vfdCommitted = commitVimExecution(vfdUnconfirmed.state, { applied: true, visualCharCount: 4 });
  deepStrictEqual(feedKeys([key(".")], textCtx, vfdCommitted).actions, [
    { type: "visual-operator", operator: "delete", linewise: false, charCount: 4, count: 1, register: DEFAULT_VIM_REGISTER },
  ]);

  // Visual replace-paste keeps selection span separate from paste repetition count and distinct from Normal paste.
  const vjjPasteVisual = feedKeys([key("V"), key("j"), key("j"), key('"'), key("a")], textCtx);
  const vjjPasteUnconfirmed = stepVim(vjjPasteVisual.state, key("p"), textCtx);
  const vjjPaste = commitVimExecution(vjjPasteUnconfirmed.state, { applied: true, visualLineCount: 3 });
  const normalCopies = feedKeys([key('"'), key("a"), key("3"), key("p")], textCtx);
  const dotVisualPaste = feedKeys([key(".")], textCtx, vjjPaste).actions;
  const dotNormalPaste = feedKeys([key(".")], textCtx, normalCopies.state).actions;
  notDeepStrictEqual(dotVisualPaste, dotNormalPaste);
  deepStrictEqual(dotVisualPaste, [
    { type: "visual-paste", linewise: true, lineCount: 3, count: 1, register: "a", preserveRegister: false },
  ]);
  const vjj2P = feedKeys([key("V"), key("j"), key("j"), key('"'), key("a"), key("2"), key("P")], textCtx);
  deepStrictEqual(feedKeys([key(".")], textCtx, vjj2P.state).actions, [
    { type: "visual-paste", linewise: true, lineCount: 3, count: 2, register: "a", preserveRegister: true },
  ]);

  // `yy` and `u` / `Ctrl+R` never clobber lastChange.
  const yy = feedKeys([key("y"), key("y"), key("u"), key("r", { ctrlKey: true })], textCtx, vjjd.state);
  deepStrictEqual(feedKeys([key(".")], textCtx, yy.state).actions, dotVjjd);

  // Find char `f)` + `;` + `,` inversion, plus `r0` / `"0p` where `0` is literal arg.
  const findRes = feedKeys([key("f"), key(")"), key(";"), key(","), key("r"), key("0"), key('"'), key("0"), key("p")], textCtx);
  deepStrictEqual(findRes.actions, [
    { type: "text-motion", motion: { kind: "find-char", direction: "forward", inclusive: true, char: ")" }, count: 1, extend: false },
    { type: "text-motion", motion: { kind: "find-char", direction: "forward", inclusive: true, char: ")", isRepeat: true }, count: 1, extend: false },
    { type: "text-motion", motion: { kind: "find-char", direction: "backward", inclusive: true, char: ")", isRepeat: true }, count: 1, extend: false },
    { type: "replace-char", char: "0", count: 1 },
    { type: "paste", placement: "after", count: 1, register: "0" },
  ]);
});

test("typed registers keep text and item payloads distinct and support uppercase append for both text and items", () => {
  type NodePayload = readonly string[];
  let store = createVimRegisters<NodePayload>();

  // Yank nodes -> populates both unnamed "" and yank "0.
  store = writeVimRegister(store, DEFAULT_VIM_REGISTER, { kind: "items", payload: ["node-1", "node-2"] }, "yank");
  deepStrictEqual(readVimRegister(store), { kind: "items", payload: ["node-1", "node-2"] });
  deepStrictEqual(readVimRegister(store, YANK_REGISTER), { kind: "items", payload: ["node-1", "node-2"] });

  // Subsequent text delete overwrites unnamed "" while keeping yank "0 intact.
  store = writeVimRegister(store, DEFAULT_VIM_REGISTER, { kind: "text", text: "foo" }, "delete");
  deepStrictEqual(readVimRegister(store), { kind: "text", text: "foo" });
  deepStrictEqual(readVimRegister(store, YANK_REGISTER), { kind: "items", payload: ["node-1", "node-2"] });

  // Named register "a and uppercase append "A concatenate text AND merge item payloads.
  store = writeVimRegister(store, "a", { kind: "text", text: "hello " }, "yank");
  store = writeVimRegister(store, "A", { kind: "text", text: "world" }, "yank");
  deepStrictEqual(readVimRegister(store, "a"), { kind: "text", text: "hello world", linewise: false });

  store = writeVimRegister(store, "b", { kind: "items", payload: ["node1"] }, "yank");
  store = writeVimRegister(store, "B", { kind: "items", payload: ["node2"] }, "yank");
  deepStrictEqual(readVimRegister(store, "b"), { kind: "items", payload: ["node1", "node2"] });

  // Custom item payload merger works for non-array generic payloads.
  const customController = new VimController<{ ids: string[] }>({
    enabled: true,
    mergeItemPayloads: (a, b) => ({ ids: [...a.ids, ...b.ids] }),
  });
  customController.writeRegister("c", { kind: "items", payload: { ids: ["n1"] } }, "yank");
  customController.writeRegister("C", { kind: "items", payload: { ids: ["n2"] } }, "yank");
  deepStrictEqual(customController.readRegister("c"), { kind: "items", payload: { ids: ["n1", "n2"] } });

  // Black-hole "_ discards without modifying unnamed or named registers.
  const before = store;
  store = writeVimRegister(store, BLACK_HOLE_REGISTER, { kind: "text", text: "discarded" }, "delete");
  strictEqual(store, before);
  strictEqual(readVimRegister(store, BLACK_HOLE_REGISTER), undefined);
});

test("grapheme-safe text motions and text objects match Neovim semantics (supplementary emoji, d3aw, cw vs dw, nested delimiters, escaped quotes)", () => {
  // Supplementary UTF-16 character (`😀` = 2 code units): `x`, `l`, `h`, and clampNormalOffset never split surrogate pairs!
  const emoji = "A\u{1f600}B";
  strictEqual(clampNormalOffset(emoji, 1), 1);
  strictEqual(clampNormalOffset(emoji, 2), 1);
  deepStrictEqual(resolveTextMotion(emoji, 1, "right", 1, "delete"), { offset: 3, range: { from: 1, to: 3 } });
  const xRange = resolveTextMotion(emoji, 1, "right", 1, "delete")!.range;
  strictEqual(emoji.slice(0, xRange.from) + emoji.slice(xRange.to), "AB");
  deepStrictEqual(resolveTextMotion(emoji, 3, "left", 1), { offset: 1, range: { from: 1, to: 3 } });

  // `d3aw` removes three full words including separating whitespace (`one two three four` -> `four`).
  const aw3 = resolveTextObject("one two three four", 0, { kind: "text-object", scope: "around", target: "word" }, 3)!;
  strictEqual("one two three four".slice(0, aw3.from) + "one two three four".slice(aw3.to), "four");

  // Unavailable counted word objects return undefined so `d2aw` / `c2aw` / `d4aw` / `d2iw` / `d2aW` abort without editing or entering Insert.
  strictEqual(resolveTextObject("only", 0, { kind: "text-object", scope: "around", target: "word" }, 2), undefined);
  strictEqual(resolveTextObject("only", 0, { kind: "text-object", scope: "inner", target: "word" }, 2), undefined);
  strictEqual(resolveTextObject("only", 0, { kind: "text-object", scope: "around", target: "WORD" }, 2), undefined);
  strictEqual(resolveTextObject("one two three", 0, { kind: "text-object", scope: "around", target: "word" }, 4), undefined);
  strictEqual(resolveTextObject("   ", 0, { kind: "text-object", scope: "around", target: "word" }, 1), undefined);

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

  // Find/till char forward/backward & `;` repeat skips adjacent till-char match.
  deepStrictEqual(
    resolveTextMotion("a(b)c(d)", 0, { kind: "find-char", direction: "forward", inclusive: false, char: ")" }, 1),
    { offset: 2, range: { from: 0, to: 3 } },
  );
  deepStrictEqual(
    resolveTextMotion("a(b)c(d)", 2, { kind: "find-char", direction: "forward", inclusive: false, char: ")", isRepeat: true }, 1),
    { offset: 6, range: { from: 2, to: 7 } },
  );
  strictEqual(
    resolveTextMotion("abc", 0, { kind: "find-char", direction: "forward", inclusive: true, char: "z" }, 1),
    undefined,
  );

  // Nested parens `2i(`, seek-forward `i(`, and escaped quotes `i"` / `a"`.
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

test("unified host-key gate releases special keys and modifier chords from EVERY pending state and clears pending buffers", () => {
  const cases: readonly (readonly [readonly KeyEventLike[], KeyEventLike])[] = [
    [[key("d")], key("F6")],
    [[key("g")], key("Tab")],
    [[key("f")], key("Enter")],
    [[key('"')], key("c", { ctrlKey: true })],
    [[key('"')], key("k", { ctrlKey: true })],
    [[key("v"), key("2")], key("F6")],
  ];
  for (const [prefixKeys, hostKey] of cases) {
    const pre = feedKeys(prefixKeys, textCtx);
    const res = stepVim(pre.state, hostKey, textCtx);
    strictEqual(res.handled, false);
    strictEqual(res.state.pendingPrefix, undefined);
    strictEqual(res.state.operator, undefined);
    strictEqual(res.state.count, undefined);
  }
});

test("VimController integrates synchronous action confirmation, disabled passthrough, and region/overlay/blur resets", () => {
  const controller = new VimController<readonly string[]>({ enabled: false });
  let notifications = 0;
  const unsub = controller.subscribe(() => {
    notifications++;
  });

  // Disabled Vim passes every key straight through.
  deepStrictEqual(controller.handleKeyDown(key("j"), textCtx), { handled: false, actions: [] });

  controller.setEnabled(true);
  strictEqual(controller.getMode(), "normal");
  strictEqual(notifications, 1);

  // Synchronous executor returning false aborts `ci(` without entering Insert; returning true enters Insert on `ciw`.
  controller.handleKeyDown(key("c"), textCtx);
  controller.handleKeyDown(key("i"), textCtx);
  controller.handleKeyDown(key("("), textCtx, () => false);
  strictEqual(controller.getMode(), "normal");

  controller.handleKeyDown(key("c"), textCtx);
  controller.handleKeyDown(key("i"), textCtx);
  controller.handleKeyDown(key("w"), textCtx, () => true);
  strictEqual(controller.getMode(), "insert");

  // Blur preserves Insert; region change exits cleanly to Normal.
  controller.onBlur();
  strictEqual(controller.getMode(), "insert");
  controller.onRegionChange();
  strictEqual(controller.getMode(), "normal");

  // Unbound printable letter in Normal is consumed (never leaks text into editor).
  deepStrictEqual(controller.handleKeyDown(key("q"), textCtx), { handled: true, actions: [] });

  // Overlay open clears pending operator-pending cleanly.
  controller.handleKeyDown(key("2"), textCtx);
  controller.handleKeyDown(key("d"), textCtx);
  strictEqual(controller.getMode(), "operator-pending");
  controller.onOverlayOpen();
  strictEqual(controller.getMode(), "normal");
  strictEqual(controller.getState().operatorCount, undefined);

  unsub();
});

test("complete repeat matrix across Normal, absolute line targets, Visual-Line/Char, Visual-Paste, and rejected execution matches Vim 9.1 :help visual-repeat", () => {
  const runController = (
    seq: string,
    outcome: Readonly<{ applied: boolean; visualLineCount?: number; visualCharCount?: number; insertedText?: string }> = { applied: true },
    controller = new VimController({ enabled: true }),
  ) => {
    const emitted: VimAction[] = [];
    for (const ch of seq) {
      controller.handleKeyDown(key(ch), textCtx, (action) => {
        emitted.push(action);
        return outcome;
      });
    }
    return { controller, emitted };
  };

  // 1. Normal counted commands: `.` preserves count, `1.` replaces with 1, `5..` replaces and retains 5.
  for (const [seq, initialCount] of [
    ["3dd", 3],
    ["2>>", 2],
    ["2dj", 2],
    ["2x", 2],
    ["3dw", 3],
    ["2rx", 2],
    ["2~", 2],
    ["2J", 2],
    ['"a2p', 2],
  ] as const) {
    const { controller, emitted } = runController(seq);
    const first = emitted.at(-1)!;
    strictEqual("count" in first ? first.count : undefined, initialCount);

    const dotPlain = runController(".", { applied: true }, controller).emitted[0]!;
    deepStrictEqual(dotPlain, first);

    const dot1 = runController("1.", { applied: true }, controller).emitted[0]!;
    strictEqual("count" in dot1 ? dot1.count : undefined, 1);

    const dot55 = runController("5..", { applied: true }, controller).emitted;
    deepStrictEqual(
      dot55.map((a) => ("count" in a ? a.count : undefined)),
      [5, 5],
    );
  }

  // 2. Normal insert-entering changes (`ciw`, `3o`, `cG`) preserve replayText while updating count / absolute line on `1.` and `5..`.
  const ciwRun = runController("ciw", { applied: true, insertedText: "hi" });
  deepStrictEqual(runController("5..", { applied: true }, ciwRun.controller).emitted, [
    {
      type: "text-operator",
      operator: "change",
      motion: { kind: "text-object", scope: "inner", target: "word" },
      count: 5,
      register: DEFAULT_VIM_REGISTER,
      replayText: "hi",
    },
    {
      type: "text-operator",
      operator: "change",
      motion: { kind: "text-object", scope: "inner", target: "word" },
      count: 5,
      register: DEFAULT_VIM_REGISTER,
      replayText: "hi",
    },
  ]);

  const cGRun = runController("cG", { applied: true, insertedText: "top" });
  deepStrictEqual(runController(".", { applied: true }, cGRun.controller).emitted[0], {
    type: "item-operator",
    operator: "change",
    scope: "motion",
    motion: "last",
    count: 1,
    register: DEFAULT_VIM_REGISTER,
    replayText: "top",
  });
  deepStrictEqual(runController("1..", { applied: true }, cGRun.controller).emitted, [
    {
      type: "item-operator",
      operator: "change",
      scope: "motion",
      motion: "line",
      line: 1,
      count: 1,
      register: DEFAULT_VIM_REGISTER,
      replayText: "top",
    },
    {
      type: "item-operator",
      operator: "change",
      scope: "motion",
      motion: "line",
      line: 1,
      count: 1,
      register: DEFAULT_VIM_REGISTER,
      replayText: "top",
    },
  ]);

  // 3. Visual-Line, Visual-Char, Visual-Shift (`Vjj2>`), Visual-Change, and Visual-Paste ignore ANY count passed to `.` (`:help visual-repeat`).
  const visualCases: readonly Readonly<{
    seq: string;
    outcome: Readonly<{ applied: true; visualLineCount?: number; visualCharCount?: number; insertedText?: string }>;
    expected: VimAction;
  }>[] = [
    {
      seq: "Vjjd",
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-operator", operator: "delete", linewise: true, lineCount: 3, count: 1, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "V99jd",
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-operator", operator: "delete", linewise: true, lineCount: 3, count: 1, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "Vjj>",
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-operator", operator: "indent", linewise: true, lineCount: 3, count: 1, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "Vjj2>",
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-operator", operator: "indent", linewise: true, lineCount: 3, count: 2, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "Vjj2<",
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-operator", operator: "outdent", linewise: true, lineCount: 3, count: 2, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "Vjjc",
      outcome: { applied: true, visualLineCount: 3, insertedText: "block" },
      expected: {
        type: "visual-operator",
        operator: "change",
        linewise: true,
        lineCount: 3,
        count: 1,
        register: DEFAULT_VIM_REGISTER,
        replayText: "block",
      },
    },
    {
      seq: "vllold",
      outcome: { applied: true, visualCharCount: 2 },
      expected: { type: "visual-operator", operator: "delete", linewise: false, charCount: 2, count: 1, register: DEFAULT_VIM_REGISTER },
    },
    {
      seq: "vllolc",
      outcome: { applied: true, visualCharCount: 2, insertedText: "xy" },
      expected: {
        type: "visual-operator",
        operator: "change",
        linewise: false,
        charCount: 2,
        count: 1,
        register: DEFAULT_VIM_REGISTER,
        replayText: "xy",
      },
    },
    {
      seq: 'Vjj"a2P',
      outcome: { applied: true, visualLineCount: 3 },
      expected: { type: "visual-paste", linewise: true, lineCount: 3, count: 2, register: "a", preserveRegister: true },
    },
    {
      seq: 'vll"a2p',
      outcome: { applied: true, visualCharCount: 3 },
      expected: { type: "visual-paste", linewise: false, charCount: 3, count: 2, register: "a", preserveRegister: false },
    },
  ];

  for (const tc of visualCases) {
    const { controller } = runController(tc.seq, tc.outcome);
    deepStrictEqual(runController(".", { applied: true }, controller).emitted, [tc.expected]);
    deepStrictEqual(runController("1.", { applied: true }, controller).emitted, [tc.expected]);
    deepStrictEqual(runController("5..", { applied: true }, controller).emitted, [tc.expected, tc.expected]);
  }

  // 4. Rejected execution across Normal, Visual, and counted `.` preserves the previously committed change.
  const base = runController("2x");
  for (const failedSeq of ["Vjjd", "Vjjc", 'Vjj"ap', "vllold", "dG", "5."]) {
    for (const ch of failedSeq) {
      base.controller.handleKeyDown(key(ch), textCtx, (action) =>
        action.type === "enter-visual" ? { applied: true } : { applied: false },
      );
    }
    strictEqual(base.controller.getMode(), "normal");
  }
  deepStrictEqual(runController(".", { applied: true }, base.controller).emitted, [
    { type: "text-operator", operator: "delete", motion: "right", count: 2, register: DEFAULT_VIM_REGISTER },
  ]);
});

test("two-phase confirmation gates every Visual mode entry (Normal v/V, Visual V, Visual-Line v) and preserves prior mode, registers, and repeat history on host rejection", () => {
  const controller = new VimController<readonly string[]>({ enabled: true });
  controller.writeRegister("a", { kind: "items", payload: ["Hotel"] }, "yank");
  controller.handleKeyDown(key("x"), textCtx, () => ({ applied: true }));

  // 1. Host rejects `V` (e.g. no live caret or Sidebar) -> stays Normal; follow-up `d` enters operator-pending, NEVER visual-operator.
  const emittedAfterReject: VimAction[] = [];
  controller.handleKeyDown(key("V"), spatialCtx, (action) => {
    emittedAfterReject.push(action);
    return { applied: false };
  });
  strictEqual(controller.getMode(), "normal");
  strictEqual(controller.getState().visualSpan, undefined);
  controller.handleKeyDown(key("d"), spatialCtx, (action) => {
    emittedAfterReject.push(action);
    return { applied: false };
  });
  strictEqual(controller.getMode(), "operator-pending");
  deepStrictEqual(emittedAfterReject, [{ type: "enter-visual", linewise: true }]);
  controller.handleKeyDown(key("Escape"), spatialCtx);
  strictEqual(controller.getMode(), "normal");

  // 2. Host rejects `v` in Normal -> stays Normal; follow-up `"aP` emits Normal paste (never visual-paste) and rejection preserves register/history.
  const emittedAfterV: VimAction[] = [];
  for (const ch of ['v', '"', "a", "P"]) {
    controller.handleKeyDown(key(ch), spatialCtx, (action) => {
      emittedAfterV.push(action);
      return { applied: false };
    });
  }
  strictEqual(controller.getMode(), "normal");
  deepStrictEqual(emittedAfterV, [
    { type: "enter-visual", linewise: true },
    { type: "paste", placement: "before", count: 1, register: "a" },
  ]);

  // 3. Cross-toggle rejection (`v` -> `V` rejected keeps `visual`; `V` -> `v` rejected keeps `visual-line`).
  controller.handleKeyDown(key("v"), textCtx, () => ({ applied: true }));
  strictEqual(controller.getMode(), "visual");
  controller.handleKeyDown(key("V"), textCtx, () => ({ applied: false }));
  strictEqual(controller.getMode(), "visual");
  controller.handleKeyDown(key("V"), textCtx, () => ({ applied: true }));
  strictEqual(controller.getMode(), "visual-line");
  controller.handleKeyDown(key("v"), textCtx, () => ({ applied: false }));
  strictEqual(controller.getMode(), "visual-line");
  controller.handleKeyDown(key("Escape"), textCtx, () => ({ applied: true }));
  strictEqual(controller.getMode(), "normal");

  // 4. Register `a` and prior `.` history (`x`) are completely untouched by rejected entries/operations.
  deepStrictEqual(controller.readRegister("a"), { kind: "items", payload: ["Hotel"] });
  const replay: VimAction[] = [];
  controller.handleKeyDown(key("."), textCtx, (action) => {
    replay.push(action);
    return { applied: true };
  });
  deepStrictEqual(replay, [
    { type: "text-operator", operator: "delete", motion: "right", count: 1, register: DEFAULT_VIM_REGISTER },
  ]);
});

test("tree structural motions ({, }, gp) honor counts, Visual extension, and operator-pending safety", () => {
  const normalRes = feedKeys(
    [key("{"), key("2"), key("}"), key("g"), key("p"), key("3"), key("g"), key("p")],
    textCtx,
  );
  deepStrictEqual(normalRes.actions, [
    { type: "tree-move", motion: "prev-sibling", count: 1, extend: false },
    { type: "tree-move", motion: "next-sibling", count: 2, extend: false },
    { type: "tree-move", motion: "parent", count: 1, extend: false },
    { type: "tree-move", motion: "parent", count: 3, extend: false },
  ]);

  const visualRes = feedKeys([key("V"), key("}"), key("{"), key("g"), key("p")], textCtx);
  deepStrictEqual(visualRes.actions.slice(1), [
    { type: "tree-move", motion: "next-sibling", count: 1, extend: true },
    { type: "tree-move", motion: "prev-sibling", count: 1, extend: true },
    { type: "tree-move", motion: "parent", count: 1, extend: true },
  ]);

  // `dgp` resets pending cleanly without emitting a destructive mutation.
  const opRes = feedKeys([key("d"), key("g"), key("p")], textCtx);
  deepStrictEqual(opRes.actions, []);
  strictEqual(opRes.state.mode, "normal");

  // `gj` / `gk` emit display-line vertical moves (distinct from logical `j`/`k`), and `Space` emits `activate` while `r<Space>` still replaces with space.
  const displayRes = feedKeys([key("g"), key("j"), key("2"), key("g"), key("k"), key(" "), key("r"), key(" ")], textCtx);
  deepStrictEqual(displayRes.actions, [
    { type: "display-vertical-move", direction: "down", count: 1, extend: false },
    { type: "display-vertical-move", direction: "up", count: 2, extend: false },
    { type: "activate" },
    { type: "replace-char", char: " ", count: 1 },
  ]);
});

test("resolveMultiUnitWordMotion crosses visible units for w/b/e/W/B/E, respects empty stops, and preserves grapheme bounds", () => {
  strictEqual(isVimWordMotion("word-forward"), true);
  strictEqual(isVimWordMotion("left"), false);

  const units = [
    { text: "one two three", stopIfEmpty: true },
    { text: "", stopIfEmpty: false }, // non-text placeholder control: skipped
    { text: "", stopIfEmpty: true }, // empty outline row: stoppable for w/b, skipped for e
    { text: "  four five", stopIfEmpty: true },
    { text: "A😀B", stopIfEmpty: true },
  ];
  const read = (i: number) => units[i];

  // Forward `w` crosses from `three` -> empty stoppable row -> `four` (skipping leading spaces & non-text control).
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 0, 0, "word-forward", 2), { unitIndex: 0, offset: 8 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 0, 8, "word-forward", 1), { unitIndex: 2, offset: 0 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 2, 0, "word-forward", 1), { unitIndex: 3, offset: 2 });

  // Backward `b` crosses from `four` (past leading spaces) -> empty stoppable row -> `three`.
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 3, 2, "word-backward", 1), { unitIndex: 2, offset: 0 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 2, 0, "word-backward", 1), { unitIndex: 0, offset: 8 });

  // Word-end `e` skips empty units and lands on grapheme-safe ends including emoji.
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 0, 12, "word-end", 1), { unitIndex: 3, offset: 5 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 3, 10, "word-end", 1), { unitIndex: 4, offset: 0 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 4, 0, "word-end", 1), { unitIndex: 4, offset: 1 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 4, 1, "word-end", 1), { unitIndex: 4, offset: 3 });

  // Clamps cleanly at start of first unit and end of last unit without throwing.
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 0, 0, "word-backward", 3), { unitIndex: 0, offset: 0 });
  deepStrictEqual(resolveMultiUnitWordMotion(units.length, read, 4, 3, "word-forward", 2), { unitIndex: 4, offset: 3 });
});
