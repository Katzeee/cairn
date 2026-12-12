// Purpose: Pure Vim modal state machine with unified host-key passthrough, two-phase execution commit, explicit line targets, visual span tracking, and dot repeat.

import { isComposingEvent, type KeyEventLike } from "../types.js";
import {
  appendCountDigit,
  effectiveCount,
  hasExplicitCount,
  hasPendingBuffer,
  isHostModifierChord,
  isModifierOnlyKey,
  isPrintableSingleKey,
  isVimEscape,
  parseFoldSuffix,
  parseOperatorKey,
  parseRegionDirection,
  parseSimpleTextMotion,
  parseTextObjectTarget,
  repeatFindMotion,
  withRepeatOverride,
} from "./grammar.js";
import { DEFAULT_VIM_REGISTER, isValidRegisterName } from "./registers.js";
import type {
  VimAction,
  VimExecutionOutcome,
  VimFindCharMotion,
  VimInputContext,
  VimItemMotion,
  VimMode,
  VimOperator,
  VimState,
  VimStepResult,
  VimTextMotion,
  VimTextObject,
  VimTextOperator,
  VimVisualSpan,
} from "./types.js";

export function createVimState(initialMode: "normal" | "insert" = "normal"): VimState {
  return { mode: initialMode };
}

function cleanState(state: VimState, mode: VimMode, extras: Partial<VimState> = {}): VimState {
  const preserveVisual = mode === "visual" || mode === "visual-line";
  return {
    mode,
    visualSpan: preserveVisual ? state.visualSpan : undefined,
    lastFind: state.lastFind,
    lastChange: state.lastChange,
    activeInsertEntry: mode === "insert" ? state.activeInsertEntry : undefined,
    ...extras,
  };
}

/** Clears pending counts, operators, prefixes, registers, and unconfirmed execution; optionally exits active modes to Normal. */
export function resetVimPending(state: VimState, options: Readonly<{ exitToNormal?: boolean }> = {}): VimState {
  const nextMode: VimMode =
    options.exitToNormal === true || state.mode === "operator-pending" ? "normal" : state.mode;
  return cleanState(state, nextMode);
}

export function forceVimMode(state: VimState, mode: "normal" | "insert" | "visual" | "visual-line"): VimState {
  const visualSpan: VimVisualSpan | undefined =
    mode === "visual-line"
      ? { kind: "lines", delta: 0 }
      : mode === "visual"
        ? { kind: "chars", motions: [] }
        : undefined;
  return cleanState(state, mode, { activeInsertEntry: undefined, visualSpan });
}

/**
 * Confirms whether the host successfully resolved and applied the action staged by `stepVim`.
 * Failed motions/objects (`applied: false`) leave mode in Normal and preserve the previous `.` repeat entry.
 */
export function commitVimExecution(state: VimState, outcome: VimExecutionOutcome): VimState {
  const pending = state.pendingExecution;
  if (pending === undefined) {
    return state;
  }
  const base: VimState = { ...state, pendingExecution: undefined };
  if (!outcome.applied) {
    return base;
  }
  const repeatBase = pending.repeatAction ?? pending.action;
  const effectiveRepeat =
    outcome.visualLineCount !== undefined
      ? withRepeatOverride(repeatBase, outcome.visualLineCount)
      : repeatBase;

  if (pending.entersInsert) {
    if (outcome.insertedText !== undefined) {
      return cleanState(base, "normal", {
        lastChange: { kind: "insert", entry: effectiveRepeat, insertedText: outcome.insertedText },
      });
    }
    return cleanState(base, "insert", { activeInsertEntry: effectiveRepeat });
  }
  if (pending.recordsChange) {
    const replayText = "replayText" in effectiveRepeat ? effectiveRepeat.replayText : undefined;
    const nextChange =
      replayText !== undefined
        ? { kind: "insert" as const, entry: effectiveRepeat, insertedText: replayText }
        : { kind: "action" as const, action: effectiveRepeat };
    return cleanState(base, base.mode, { lastChange: nextChange });
  }
  return base;
}

/** Attaches text typed during the active or just-exited Insert session so `.` can replay insert-entering changes. */
export function commitVimInsertText(state: VimState, insertedText: string): VimState {
  if (state.activeInsertEntry !== undefined) {
    return {
      ...state,
      lastChange: { kind: "insert", entry: state.activeInsertEntry, insertedText },
      activeInsertEntry: undefined,
      awaitingInsertTextCommit: false,
    };
  }
  if (state.awaitingInsertTextCommit === true && state.lastChange?.kind === "insert") {
    return {
      ...state,
      lastChange: { kind: "insert", entry: state.lastChange.entry, insertedText },
      awaitingInsertTextCommit: false,
    };
  }
  return state;
}

function isTextOperator(op: VimOperator): op is VimTextOperator {
  return op === "delete" || op === "change" || op === "yank";
}

function emitResult(state: VimState, handled: boolean, actions: readonly VimAction[] = []): VimStepResult {
  return { state, handled, actions };
}

function stageExecution(
  state: VimState,
  action: VimAction,
  options: Readonly<{ entersInsert: boolean; recordsChange: boolean; repeatAction?: VimAction }>,
): VimStepResult {
  return emitResult(
    cleanState(state, "normal", {
      pendingExecution: {
        action,
        entersInsert: options.entersInsert,
        recordsChange: options.recordsChange,
        repeatAction: options.repeatAction,
      },
    }),
    true,
    [action],
  );
}

function stageTextOperator(
  state: VimState,
  operator: VimTextOperator,
  motion: VimTextMotion | VimTextObject,
  context: VimInputContext,
  lastFindOverride?: VimFindCharMotion,
): VimStepResult {
  const base = lastFindOverride === undefined ? state : { ...state, lastFind: lastFindOverride };
  if (context.readOnly === true && operator !== "yank") {
    return emitResult(cleanState(base, "normal"), true);
  }
  const action: VimAction = {
    type: "text-operator",
    operator,
    motion,
    count: effectiveCount(base),
    register: base.pendingRegister ?? DEFAULT_VIM_REGISTER,
  };
  return stageExecution(base, action, {
    entersInsert: operator === "change",
    recordsChange: operator === "delete",
  });
}

function stageItemOperator(
  state: VimState,
  operator: VimOperator,
  scope: "current" | "motion",
  context: VimInputContext,
  motion?: VimItemMotion,
  explicitLine?: number,
): VimStepResult {
  if (context.readOnly === true && operator !== "yank") {
    return emitResult(cleanState(state, "normal"), true);
  }
  const register = state.pendingRegister ?? DEFAULT_VIM_REGISTER;
  const action: VimAction =
    motion === undefined
      ? { type: "item-operator", operator, scope, count: effectiveCount(state), register }
      : explicitLine !== undefined
        ? { type: "item-operator", operator, scope, motion, line: explicitLine, count: 1, register }
        : { type: "item-operator", operator, scope, motion, count: effectiveCount(state), register };
  return stageExecution(state, action, {
    entersInsert: operator === "change",
    recordsChange: operator !== "yank",
  });
}

function nextVisualSpanForVertical(span: VimVisualSpan | undefined, direction: "up" | "down", count: number): VimVisualSpan | undefined {
  if (span?.kind !== "lines") {
    return span;
  }
  return { kind: "lines", delta: span.delta + (direction === "down" ? count : -count) };
}

function nextVisualSpanForMotion(span: VimVisualSpan | undefined, motion: VimTextMotion | VimTextObject, count: number): VimVisualSpan | undefined {
  if (span?.kind !== "chars") {
    return span;
  }
  const added: (VimTextMotion | VimTextObject)[] = [];
  for (let i = 0; i < count; i++) {
    added.push(motion);
  }
  return { kind: "chars", motions: [...span.motions, ...added] };
}

function handleEscape(state: VimState, context: VimInputContext): VimStepResult {
  if (state.mode === "insert") {
    if (context.hasActivePopup === true) {
      return emitResult(state, true, [{ type: "dismiss-popup" }]);
    }
    if (state.activeInsertEntry !== undefined) {
      const finalized = commitVimInsertText(state, "");
      return emitResult(cleanState(finalized, "normal", { awaitingInsertTextCommit: true }), true, [
        { type: "exit-insert" },
      ]);
    }
    return emitResult(cleanState(state, "normal"), true, [{ type: "exit-insert" }]);
  }
  if (hasPendingBuffer(state)) {
    return emitResult(cleanState(state, "normal"), true);
  }
  if (state.mode === "visual" || state.mode === "visual-line") {
    return emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
  }
  if (context.hasSelection === true) {
    return emitResult(state, true, [{ type: "clear-selection" }]);
  }
  return emitResult(state, false);
}

function handlePendingPrefix(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  const prefix = state.pendingPrefix!;
  const count = effectiveCount(state);

  if (prefix === "quote") {
    if (isPrintableSingleKey(event) && isValidRegisterName(event.key)) {
      return emitResult({ ...state, pendingPrefix: undefined, pendingRegister: event.key }, true);
    }
    return emitResult(resetVimPending(state), true);
  }

  if (prefix === "r") {
    if (!isPrintableSingleKey(event) || !context.hasTextEditable || context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    return stageExecution(state, { type: "replace-char", char: event.key, count }, { entersInsert: false, recordsChange: true });
  }

  if (prefix === "f" || prefix === "F" || prefix === "t" || prefix === "T") {
    if (!isPrintableSingleKey(event) || !context.hasTextEditable) {
      return emitResult(resetVimPending(state), true);
    }
    const motion: VimFindCharMotion = {
      kind: "find-char",
      direction: prefix === "f" || prefix === "t" ? "forward" : "backward",
      inclusive: prefix === "f" || prefix === "F",
      char: event.key,
    };
    if (state.mode === "operator-pending" && state.operator !== undefined && isTextOperator(state.operator)) {
      return stageTextOperator(state, state.operator, motion, context, motion);
    }
    const extend = state.mode === "visual";
    const visualSpan = extend ? nextVisualSpanForMotion(state.visualSpan, motion, count) : undefined;
    return emitResult(cleanState(state, extend ? "visual" : "normal", { lastFind: motion, visualSpan }), true, [
      { type: "text-motion", motion, count, extend },
    ]);
  }

  if (prefix === "i" || prefix === "a") {
    const target = parseTextObjectTarget(event.key);
    if (target === undefined || !context.hasTextEditable) {
      return emitResult(resetVimPending(state), true);
    }
    const object: VimTextObject = { kind: "text-object", scope: prefix === "i" ? "inner" : "around", target };
    if (state.mode === "operator-pending" && state.operator !== undefined && isTextOperator(state.operator)) {
      return stageTextOperator(state, state.operator, object, context);
    }
    if (state.mode === "visual") {
      return emitResult(
        cleanState(state, "visual", { visualSpan: nextVisualSpanForMotion(state.visualSpan, object, count) }),
        true,
        [{ type: "select-text-object", object, count }],
      );
    }
    return emitResult(cleanState(state, "normal"), true);
  }

  if (prefix === "g") {
    if (event.key === "g") {
      const explicit = hasExplicitCount(state);
      if (state.mode === "operator-pending" && state.operator !== undefined) {
        return explicit
          ? stageItemOperator(state, state.operator, "motion", context, "line", count)
          : stageItemOperator(state, state.operator, "motion", context, "first");
      }
      const extend = state.mode === "visual" || state.mode === "visual-line";
      const nextMode = extend ? state.mode : "normal";
      const action: VimAction = explicit
        ? { type: "goto-line", line: count, extend }
        : { type: "spatial-move", direction: "first", count: 1, extend };
      return emitResult(cleanState(state, nextMode), true, [action]);
    }
    return emitResult(resetVimPending(state), true);
  }

  if (prefix === "z") {
    const fold = parseFoldSuffix(event.key);
    return fold === undefined
      ? emitResult(cleanState(state, "normal"), true)
      : emitResult(cleanState(state, "normal"), true, [{ type: "fold", action: fold }]);
  }

  return emitResult(resetVimPending(state), true);
}

function handleOperatorPending(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  const operator = state.operator!;
  const key = event.key;

  if (key === '"' && state.pendingRegister === undefined) {
    return emitResult({ ...state, pendingPrefix: "quote" }, true);
  }
  if (/^[1-9]$/u.test(key) || (key === "0" && state.count !== undefined)) {
    return emitResult({ ...state, count: appendCountDigit(state.count, Number(key)) }, true);
  }

  if (parseOperatorKey(key) === operator) {
    return stageItemOperator(state, operator, "current", context);
  }

  if (key === "j" || key === "k") {
    return stageItemOperator(state, operator, "motion", context, key === "j" ? "down" : "up");
  }
  if (key === "G") {
    return hasExplicitCount(state)
      ? stageItemOperator(state, operator, "motion", context, "line", effectiveCount(state))
      : stageItemOperator(state, operator, "motion", context, "last");
  }
  if (key === "g") {
    return emitResult({ ...state, pendingPrefix: "g" }, true);
  }

  if (context.hasTextEditable && isTextOperator(operator)) {
    if (key === "i" || key === "a" || key === "f" || key === "F" || key === "t" || key === "T") {
      return emitResult({ ...state, pendingPrefix: key }, true);
    }
    if ((key === ";" || key === ",") && state.lastFind !== undefined) {
      return stageTextOperator(state, operator, repeatFindMotion(state.lastFind, key === ","), context);
    }
    const textMotion = parseSimpleTextMotion(key);
    if (textMotion !== undefined) {
      return stageTextOperator(state, operator, textMotion, context);
    }
  }

  return emitResult(cleanState(state, "normal"), true);
}

function handleVisual(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  const linewise = state.mode === "visual-line";
  const key = event.key;
  const count = effectiveCount(state);

  if (key === '"') {
    return emitResult({ ...state, pendingPrefix: "quote" }, true);
  }
  if (/^[1-9]$/u.test(key) || (key === "0" && state.count !== undefined)) {
    return emitResult({ ...state, count: appendCountDigit(state.count, Number(key)) }, true);
  }
  if (key === "v") {
    return linewise && context.hasTextEditable
      ? emitResult(cleanState(state, "visual", { visualSpan: { kind: "chars", motions: [] } }), true, [
          { type: "enter-visual", linewise: false },
        ])
      : emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
  }
  if (key === "V") {
    return linewise
      ? emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }])
      : emitResult(cleanState(state, "visual-line", { visualSpan: { kind: "lines", delta: 0 } }), true, [
          { type: "enter-visual", linewise: true },
        ]);
  }
  if (key === "o") {
    return emitResult(cleanState(state, state.mode), true, [{ type: "visual-swap-anchor" }]);
  }
  if (!linewise && context.hasTextEditable && (key === "i" || key === "a")) {
    return emitResult({ ...state, pendingPrefix: key }, true);
  }

  const mappedOp: VimOperator | undefined =
    key === "x" ? "delete" : key === "s" ? "change" : parseOperatorKey(key);
  if (mappedOp !== undefined) {
    if (context.readOnly === true && mappedOp !== "yank") {
      return emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
    }
    const register = state.pendingRegister ?? DEFAULT_VIM_REGISTER;
    const lineCount = linewise
      ? Math.abs(state.visualSpan?.kind === "lines" ? state.visualSpan.delta : 0) + 1
      : undefined;
    const charMotions = !linewise && state.visualSpan?.kind === "chars" ? state.visualSpan.motions : undefined;
    const action: VimAction = linewise
      ? { type: "visual-operator", operator: mappedOp, linewise: true, lineCount, register }
      : { type: "visual-operator", operator: mappedOp, linewise: false, charMotions, register };
    const repeatAction: VimAction = linewise
      ? { type: "item-operator", operator: mappedOp, scope: "current", count: lineCount ?? 1, register }
      : action;
    return stageExecution(state, action, {
      entersInsert: mappedOp === "change",
      recordsChange: mappedOp !== "yank",
      repeatAction,
    });
  }

  if (key === "p" || key === "P") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
    }
    const action: VimAction = {
      type: "paste",
      placement: key === "p" ? "after" : "before",
      count,
      register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
    };
    return stageExecution(state, action, { entersInsert: false, recordsChange: true });
  }

  if (key === "j" || key === "k") {
    const direction = key === "j" ? "down" : "up";
    const action: VimAction =
      !linewise && context.hasTextEditable
        ? { type: "hybrid-vertical-move", direction, count, extend: true }
        : { type: "spatial-move", direction, count, extend: true };
    return emitResult(
      cleanState(state, state.mode, { visualSpan: nextVisualSpanForVertical(state.visualSpan, direction, count) }),
      true,
      [action],
    );
  }
  if (key === "G") {
    const action: VimAction = hasExplicitCount(state)
      ? { type: "goto-line", line: count, extend: true }
      : { type: "spatial-move", direction: "last", count: 1, extend: true };
    return emitResult(cleanState(state, state.mode), true, [action]);
  }
  if (key === "g") {
    return emitResult({ ...state, pendingPrefix: "g" }, true);
  }

  if (!linewise && context.hasTextEditable) {
    if (key === "f" || key === "F" || key === "t" || key === "T") {
      return emitResult({ ...state, pendingPrefix: key }, true);
    }
    if ((key === ";" || key === ",") && state.lastFind !== undefined) {
      const motion = repeatFindMotion(state.lastFind, key === ",");
      return emitResult(
        cleanState(state, "visual", { visualSpan: nextVisualSpanForMotion(state.visualSpan, motion, count) }),
        true,
        [{ type: "text-motion", motion, count, extend: true }],
      );
    }
    const textMotion = parseSimpleTextMotion(key);
    if (textMotion !== undefined) {
      return emitResult(
        cleanState(state, "visual", { visualSpan: nextVisualSpanForMotion(state.visualSpan, textMotion, count) }),
        true,
        [{ type: "text-motion", motion: textMotion, count, extend: true }],
      );
    }
  } else if (key === "h" || key === "l") {
    return emitResult(cleanState(state, state.mode), true, [
      { type: "spatial-move", direction: key === "h" ? "left" : "right", count, extend: true },
    ]);
  }

  return emitResult(cleanState(state, state.mode), isPrintableSingleKey(event));
}

function handleNormal(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  const key = event.key;
  const count = effectiveCount(state);
  const register = state.pendingRegister ?? DEFAULT_VIM_REGISTER;

  if (key === '"') {
    return emitResult({ ...state, pendingPrefix: "quote" }, true);
  }
  if (/^[1-9]$/u.test(key) || (key === "0" && state.count !== undefined)) {
    return emitResult({ ...state, count: appendCountDigit(state.count, Number(key)) }, true);
  }

  if (key === "j" || key === "k") {
    const direction = key === "j" ? "down" : "up";
    const action: VimAction = context.hasTextEditable
      ? { type: "hybrid-vertical-move", direction, count, extend: false }
      : { type: "spatial-move", direction, count, extend: false };
    return emitResult(cleanState(state, "normal"), true, [action]);
  }
  if (key === "G") {
    const action: VimAction = hasExplicitCount(state)
      ? { type: "goto-line", line: count, extend: false }
      : { type: "spatial-move", direction: "last", count: 1, extend: false };
    return emitResult(cleanState(state, "normal"), true, [action]);
  }
  if (key === "g" || key === "z") {
    return emitResult({ ...state, pendingPrefix: key }, true);
  }

  if (context.hasTextEditable) {
    if (key === "f" || key === "F" || key === "t" || key === "T") {
      return emitResult({ ...state, pendingPrefix: key }, true);
    }
    if ((key === ";" || key === ",") && state.lastFind !== undefined) {
      const motion = repeatFindMotion(state.lastFind, key === ",");
      return emitResult(cleanState(state, "normal"), true, [{ type: "text-motion", motion, count, extend: false }]);
    }
    const textMotion = parseSimpleTextMotion(key);
    if (textMotion !== undefined) {
      return emitResult(cleanState(state, "normal"), true, [
        { type: "text-motion", motion: textMotion, count, extend: false },
      ]);
    }
  } else {
    if (key === "h" || key === "l") {
      return emitResult(cleanState(state, "normal"), true, [
        { type: "spatial-move", direction: key === "h" ? "left" : "right", count, extend: false },
      ]);
    }
    if (key === "0" || key === "^") {
      return emitResult(cleanState(state, "normal"), true, [
        { type: "spatial-move", direction: "first", count, extend: false },
      ]);
    }
    if (key === "$") {
      return emitResult(cleanState(state, "normal"), true, [
        { type: "spatial-move", direction: "last", count, extend: false },
      ]);
    }
  }

  if (key === "v") {
    const linewise = !context.hasTextEditable;
    return emitResult(
      cleanState(state, linewise ? "visual-line" : "visual", {
        visualSpan: linewise ? { kind: "lines", delta: 0 } : { kind: "chars", motions: [] },
      }),
      true,
      [{ type: "enter-visual", linewise }],
    );
  }
  if (key === "V") {
    return emitResult(cleanState(state, "visual-line", { visualSpan: { kind: "lines", delta: 0 } }), true, [
      { type: "enter-visual", linewise: true },
    ]);
  }

  const operator = parseOperatorKey(key);
  if (operator !== undefined) {
    return emitResult(
      {
        ...cleanState(state, "operator-pending"),
        operator,
        operatorCount: state.count,
        pendingRegister: state.pendingRegister,
      },
      true,
    );
  }

  const insertPlacement =
    key === "i"
      ? "before"
      : key === "a"
        ? "after"
        : key === "I"
          ? "line-start"
          : key === "A"
            ? "line-end"
            : key === "o"
              ? "open-below"
              : key === "O"
                ? "open-above"
                : undefined;
  if (insertPlacement !== undefined) {
    const isRowOpen = insertPlacement === "open-below" || insertPlacement === "open-above";
    if (context.readOnly === true || (!isRowOpen && !context.hasTextEditable)) {
      return emitResult(cleanState(state, "normal"), true);
    }
    return stageExecution(
      state,
      { type: "enter-insert", placement: insertPlacement, count },
      { entersInsert: true, recordsChange: false },
    );
  }

  if (key === "x" || key === "X" || key === "D" || key === "C" || key === "s" || key === "Y") {
    if (!context.hasTextEditable) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const op: VimTextOperator = key === "Y" ? "yank" : key === "C" || key === "s" ? "change" : "delete";
    const motion: VimTextMotion = key === "X" ? "left" : key === "x" || key === "s" ? "right" : "line-end";
    return stageTextOperator(state, op, motion, context);
  }
  if (key === "S") {
    return stageItemOperator(state, "change", "current", context);
  }
  if (key === "r") {
    return emitResult(
      context.hasTextEditable && context.readOnly !== true ? { ...state, pendingPrefix: "r" } : cleanState(state, "normal"),
      true,
    );
  }
  if (key === "~" || key === "J") {
    if (context.readOnly === true || (key === "~" && !context.hasTextEditable)) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const action: VimAction = key === "~" ? { type: "toggle-case", count } : { type: "join-lines", count };
    return stageExecution(state, action, { entersInsert: false, recordsChange: true });
  }
  if (key === "p" || key === "P") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    return stageExecution(
      state,
      { type: "paste", placement: key === "p" ? "after" : "before", count, register },
      { entersInsert: false, recordsChange: true },
    );
  }
  if (key === "u") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    return emitResult(cleanState(state, "normal"), true, [{ type: "undo", count }]);
  }
  if (key === ".") {
    if (state.lastChange === undefined || context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const overrideCount = state.count;
    const replayed =
      state.lastChange.kind === "action"
        ? withRepeatOverride(state.lastChange.action, overrideCount)
        : withRepeatOverride(state.lastChange.entry, overrideCount, state.lastChange.insertedText);
    // Replaying with an explicit count (e.g. `3.`) retains that count for subsequent uncounted `.` repeats (Neovim `Redo`).
    return stageExecution(state, replayed, { entersInsert: false, recordsChange: true });
  }

  return emitResult(cleanState(state, "normal"), isPrintableSingleKey(event));
}

/** Pure Vim state transition function: transforms `(state, event, context)` into `(nextState, handled, actions)`. */
export function stepVim(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  if (event.defaultPrevented === true || isComposingEvent(event) || isModifierOnlyKey(event.key)) {
    return emitResult(state, false);
  }

  const activeState = state.pendingExecution === undefined ? state : { ...state, pendingExecution: undefined };

  if (isVimEscape(event)) {
    return handleEscape(activeState, context);
  }

  if (activeState.mode === "insert") {
    return emitResult(activeState, false);
  }

  // Unified host-key and Vim-Ctrl gate: explicit Vim Ctrl chords resolve here; ALL other modifier chords
  // and non-printable special keys (F6, Tab, Enter, Arrow*, etc.) clear pending input and pass through to host.
  if (activeState.pendingPrefix === "ctrl-w") {
    if (!event.metaKey && !event.altKey) {
      const dir = event.ctrlKey && event.key === "w" ? "next" : parseRegionDirection(event.key);
      if (dir !== undefined) {
        const nextMode = activeState.mode === "operator-pending" ? "normal" : activeState.mode;
        return emitResult(cleanState(activeState, nextMode), true, [{ type: "region-focus", direction: dir }]);
      }
    }
    if (isHostModifierChord(event) || event.key.length > 1) {
      return emitResult(resetVimPending(activeState), false);
    }
    return emitResult(resetVimPending(activeState), true);
  }

  if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    if (event.key === "w") {
      const nextMode = activeState.mode === "operator-pending" ? "normal" : activeState.mode;
      return emitResult({ ...cleanState(activeState, nextMode), pendingPrefix: "ctrl-w" }, true);
    }
    if (event.key === "r" && activeState.mode === "normal" && activeState.pendingPrefix === undefined) {
      if (context.readOnly === true) {
        return emitResult(cleanState(activeState, "normal"), true);
      }
      return emitResult(cleanState(activeState, "normal"), true, [{ type: "redo", count: effectiveCount(activeState) }]);
    }
  }

  if (isHostModifierChord(event) || event.key.length > 1) {
    return emitResult(resetVimPending(activeState), false);
  }

  if (activeState.pendingPrefix !== undefined) {
    return handlePendingPrefix(activeState, event, context);
  }
  if (activeState.mode === "operator-pending") {
    return handleOperatorPending(activeState, event, context);
  }
  if (activeState.mode === "visual" || activeState.mode === "visual-line") {
    return handleVisual(activeState, event, context);
  }
  return handleNormal(activeState, event, context);
}
