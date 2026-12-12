// Purpose: Pure Vim modal state machine supporting Normal/Insert/Visual/Visual-Line/Operator-Pending, hybrid Normal dispatch, counts, registers, and dot repeat.

import { isComposingEvent, type KeyEventLike } from "../types.js";
import {
  appendCountDigit,
  effectiveCount,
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
  VimFindCharMotion,
  VimInputContext,
  VimMode,
  VimOperator,
  VimState,
  VimStepResult,
  VimTextMotion,
  VimTextObject,
  VimTextOperator,
} from "./types.js";

export function createVimState(initialMode: "normal" | "insert" = "normal"): VimState {
  return { mode: initialMode };
}

function cleanState(state: VimState, mode: VimMode, extras: Partial<VimState> = {}): VimState {
  return {
    mode,
    lastFind: state.lastFind,
    lastChange: state.lastChange,
    activeInsertEntry: mode === "insert" ? state.activeInsertEntry : undefined,
    ...extras,
  };
}

/** Clears pending counts, operators, prefixes, and registers; optionally exits active modes back to Normal. */
export function resetVimPending(state: VimState, options: Readonly<{ exitToNormal?: boolean }> = {}): VimState {
  const nextMode: VimMode =
    options.exitToNormal === true || state.mode === "operator-pending" ? "normal" : state.mode;
  return cleanState(state, nextMode);
}

export function forceVimMode(state: VimState, mode: "normal" | "insert" | "visual" | "visual-line"): VimState {
  return cleanState(state, mode, { activeInsertEntry: undefined });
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

function completeTextOperator(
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
  if (operator === "change") {
    return emitResult(cleanState(base, "insert", { activeInsertEntry: action }), true, [action]);
  }
  const nextLastChange = operator === "delete" ? { kind: "action" as const, action } : base.lastChange;
  return emitResult(cleanState(base, "normal", { lastChange: nextLastChange }), true, [action]);
}

function completeItemOperator(
  state: VimState,
  operator: VimOperator,
  scope: "current" | "motion",
  context: VimInputContext,
  motion?: "up" | "down" | "first" | "last",
): VimStepResult {
  if (context.readOnly === true && operator !== "yank") {
    return emitResult(cleanState(state, "normal"), true);
  }
  const action: VimAction =
    motion === undefined
      ? {
          type: "item-operator",
          operator,
          scope,
          count: effectiveCount(state),
          register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
        }
      : {
          type: "item-operator",
          operator,
          scope,
          motion,
          count: effectiveCount(state),
          register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
        };
  if (operator === "change") {
    return emitResult(cleanState(state, "insert", { activeInsertEntry: action }), true, [action]);
  }
  const nextLastChange = operator === "yank" ? state.lastChange : { kind: "action" as const, action };
  return emitResult(cleanState(state, "normal", { lastChange: nextLastChange }), true, [action]);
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

  if (prefix === "ctrl-w") {
    const dir =
      !event.metaKey && !event.altKey
        ? event.ctrlKey && event.key === "w"
          ? "next"
          : parseRegionDirection(event.key)
        : undefined;
    const nextState = cleanState(state, state.mode === "operator-pending" ? "normal" : state.mode);
    return dir === undefined
      ? emitResult(nextState, true)
      : emitResult(nextState, true, [{ type: "region-focus", direction: dir }]);
  }

  if (isHostModifierChord(event)) {
    return emitResult(resetVimPending(state), false);
  }

  if (prefix === "r") {
    if (!isPrintableSingleKey(event) || !context.hasTextEditable || context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const action: VimAction = { type: "replace-char", char: event.key, count };
    return emitResult(cleanState(state, "normal", { lastChange: { kind: "action", action } }), true, [action]);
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
      return completeTextOperator(state, state.operator, motion, context, motion);
    }
    const extend = state.mode === "visual";
    return emitResult(cleanState(state, extend ? "visual" : "normal", { lastFind: motion }), true, [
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
      return completeTextOperator(state, state.operator, object, context);
    }
    if (state.mode === "visual") {
      return emitResult(cleanState(state, "visual"), true, [{ type: "select-text-object", object, count }]);
    }
    return emitResult(cleanState(state, "normal"), true);
  }

  if (prefix === "g") {
    if (event.key === "g") {
      if (state.mode === "operator-pending" && state.operator !== undefined) {
        return completeItemOperator(state, state.operator, "motion", context, "first");
      }
      const extend = state.mode === "visual" || state.mode === "visual-line";
      const nextMode = extend ? state.mode : "normal";
      return emitResult(cleanState(state, nextMode), true, [
        { type: "spatial-move", direction: "first", count, extend },
      ]);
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

  // Doubled operator (`dd`, `yy`, `cc`, `>>`, `<<`) operates linewise / on current item(s).
  if (parseOperatorKey(key) === operator) {
    return completeItemOperator(state, operator, "current", context);
  }

  if (key === "j" || key === "k" || key === "G") {
    const motion = key === "j" ? "down" : key === "k" ? "up" : "last";
    return completeItemOperator(state, operator, "motion", context, motion);
  }
  if (key === "g") {
    return emitResult({ ...state, pendingPrefix: "g" }, true);
  }

  if (context.hasTextEditable && isTextOperator(operator)) {
    if (key === "i" || key === "a") {
      return emitResult({ ...state, pendingPrefix: key }, true);
    }
    if (key === "f" || key === "F" || key === "t" || key === "T") {
      return emitResult({ ...state, pendingPrefix: key }, true);
    }
    if ((key === ";" || key === ",") && state.lastFind !== undefined) {
      const motion = repeatFindMotion(state.lastFind, key === ",");
      return completeTextOperator(state, operator, motion, context);
    }
    const textMotion = parseSimpleTextMotion(key);
    if (textMotion !== undefined) {
      return completeTextOperator(state, operator, textMotion, context);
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
      ? emitResult(cleanState(state, "visual"), true, [{ type: "enter-visual", linewise: false }])
      : emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
  }
  if (key === "V") {
    return linewise
      ? emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }])
      : emitResult(cleanState(state, "visual-line"), true, [{ type: "enter-visual", linewise: true }]);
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
    const action: VimAction = {
      type: "visual-operator",
      operator: mappedOp,
      linewise,
      register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
    };
    if (mappedOp === "change") {
      return emitResult(cleanState(state, "insert", { activeInsertEntry: action }), true, [action]);
    }
    const nextLastChange = mappedOp === "yank" ? state.lastChange : { kind: "action" as const, action };
    return emitResult(cleanState(state, "normal", { lastChange: nextLastChange }), true, [action]);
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
    return emitResult(cleanState(state, "normal", { lastChange: { kind: "action", action } }), true, [action]);
  }

  if (key === "j" || key === "k") {
    const direction = key === "j" ? "down" : "up";
    const action: VimAction =
      !linewise && context.hasTextEditable
        ? { type: "hybrid-vertical-move", direction, count, extend: true }
        : { type: "spatial-move", direction, count, extend: true };
    return emitResult(cleanState(state, state.mode), true, [action]);
  }
  if (key === "G") {
    return emitResult(cleanState(state, state.mode), true, [
      { type: "spatial-move", direction: "last", count, extend: true },
    ]);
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
      return emitResult(cleanState(state, "visual"), true, [{ type: "text-motion", motion, count, extend: true }]);
    }
    const textMotion = parseSimpleTextMotion(key);
    if (textMotion !== undefined) {
      return emitResult(cleanState(state, "visual"), true, [
        { type: "text-motion", motion: textMotion, count, extend: true },
      ]);
    }
  } else if (key === "h" || key === "l") {
    return emitResult(cleanState(state, state.mode), true, [
      { type: "spatial-move", direction: key === "h" ? "left" : "right", count, extend: true },
    ]);
  }

  return emitResult(state, isPrintableSingleKey(event));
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

  // Single-layer hybrid Normal navigation.
  if (key === "j" || key === "k") {
    const direction = key === "j" ? "down" : "up";
    const action: VimAction = context.hasTextEditable
      ? { type: "hybrid-vertical-move", direction, count, extend: false }
      : { type: "spatial-move", direction, count, extend: false };
    return emitResult(cleanState(state, "normal"), true, [action]);
  }
  if (key === "G") {
    return emitResult(cleanState(state, "normal"), true, [
      { type: "spatial-move", direction: "last", count, extend: false },
    ]);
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

  // Visual modes.
  if (key === "v") {
    const linewise = !context.hasTextEditable;
    return emitResult(cleanState(state, linewise ? "visual-line" : "visual"), true, [
      { type: "enter-visual", linewise },
    ]);
  }
  if (key === "V") {
    return emitResult(cleanState(state, "visual-line"), true, [{ type: "enter-visual", linewise: true }]);
  }

  // Operators entering Operator-Pending mode.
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

  // Insert entry commands.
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
    const action: VimAction = { type: "enter-insert", placement: insertPlacement, count };
    return emitResult(cleanState(state, "insert", { activeInsertEntry: action }), true, [action]);
  }

  // Single-key edit shorthands & registers.
  if (key === "x" || key === "X" || key === "D" || key === "C" || key === "s" || key === "Y") {
    if (!context.hasTextEditable) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const op: VimTextOperator = key === "Y" ? "yank" : key === "C" || key === "s" ? "change" : "delete";
    const motion: VimTextMotion = key === "X" ? "left" : key === "x" || key === "s" ? "right" : "line-end";
    return completeTextOperator(state, op, motion, context);
  }
  if (key === "S") {
    return completeItemOperator(state, "change", "current", context);
  }
  if (key === "r") {
    return emitResult(context.hasTextEditable && context.readOnly !== true ? { ...state, pendingPrefix: "r" } : cleanState(state, "normal"), true);
  }
  if (key === "~" || key === "J") {
    if (context.readOnly === true || (key === "~" && !context.hasTextEditable)) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const action: VimAction = key === "~" ? { type: "toggle-case", count } : { type: "join-lines", count };
    return emitResult(cleanState(state, "normal", { lastChange: { kind: "action", action } }), true, [action]);
  }
  if (key === "p" || key === "P") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    const action: VimAction = { type: "paste", placement: key === "p" ? "after" : "before", count, register };
    return emitResult(cleanState(state, "normal", { lastChange: { kind: "action", action } }), true, [action]);
  }
  if (key === "u") {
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
    return emitResult(cleanState(state, "normal"), true, [replayed]);
  }

  return emitResult(cleanState(state, "normal"), isPrintableSingleKey(event));
}

/** Pure Vim state transition function: transforms `(state, event, context)` into `(nextState, handled, actions)`. */
export function stepVim(state: VimState, event: KeyEventLike, context: VimInputContext): VimStepResult {
  if (event.defaultPrevented === true || isComposingEvent(event) || isModifierOnlyKey(event.key)) {
    return emitResult(state, false);
  }

  if (isVimEscape(event)) {
    return handleEscape(state, context);
  }

  if (state.mode === "insert") {
    return emitResult(state, false);
  }

  if (state.pendingPrefix !== undefined) {
    return handlePendingPrefix(state, event, context);
  }

  // Explicit Vim Ctrl chords in non-Insert modes.
  if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    if (event.key === "r" && state.mode === "normal") {
      return emitResult(cleanState(state, "normal"), true, [{ type: "redo", count: effectiveCount(state) }]);
    }
    if (event.key === "w") {
      const nextMode = state.mode === "operator-pending" ? "normal" : state.mode;
      return emitResult({ ...cleanState(state, nextMode), pendingPrefix: "ctrl-w" }, true);
    }
  }

  // Any other host modifier chord passes through untouched after clearing dangling pending buffers.
  if (isHostModifierChord(event)) {
    return emitResult(resetVimPending(state), false);
  }

  if (state.mode === "operator-pending") {
    return handleOperatorPending(state, event, context);
  }
  if (state.mode === "visual" || state.mode === "visual-line") {
    return handleVisual(state, event, context);
  }
  return handleNormal(state, event, context);
}
