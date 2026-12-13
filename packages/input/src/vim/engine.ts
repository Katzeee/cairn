// Purpose: Pure Vim modal state machine with unified host-key passthrough, two-phase execution commit, explicit line targets, visual span tracking, and dot repeat.

import { isComposingEvent, type KeyEventLike } from "../types.js";
import {
  appendCountDigit,
  applyCommandCount,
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
  resolveVimCommand,
} from "./grammar.js";
import { DEFAULT_VIM_REGISTER, isValidRegisterName } from "./registers.js";
import type {
  VimAction,
  VimExecutionOutcome,
  VimFindCharMotion,
  VimInputContext,
  VimItemTarget,
  VimMode,
  VimOperator,
  VimRepeatableCommand,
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
      ? { kind: "lines", anchor: 0, head: 0 }
      : mode === "visual"
        ? { kind: "chars", anchor: 0, head: 0 }
        : undefined;
  return cleanState(state, mode, { activeInsertEntry: undefined, visualSpan });
}

function finalizeCommandWithOutcome(
  command: VimRepeatableCommand,
  outcome: VimExecutionOutcome,
): VimRepeatableCommand {
  // Keep Visual origin intact (`:help visual-repeat`): only calibrate measured span, never collapse into a Normal command.
  if (command.kind === "visual-operator" || command.kind === "visual-paste") {
    const measured = command.linewise ? outcome.visualLineCount : outcome.visualCharCount;
    return measured !== undefined ? { ...command, spanCount: Math.max(1, measured) } : command;
  }
  return command;
}

/**
 * Confirms whether the host successfully resolved and applied the action staged by `stepVim`.
 * Failed motions/objects or rejected mode entries (`applied: false`) preserve prior mode and `.` repeat history.
 */
export function commitVimExecution(state: VimState, outcome: VimExecutionOutcome): VimState {
  const pending = state.pendingExecution;
  if (pending === undefined) {
    return state;
  }
  const base: VimState = { ...state, pendingExecution: undefined };
  if (pending.kind === "mode") {
    if (!outcome.applied) {
      return cleanState(base, pending.fallbackMode);
    }
    const visualSpan: VimVisualSpan = {
      kind: pending.targetMode === "visual-line" ? "lines" : "chars",
      anchor: 0,
      head: 0,
    };
    return cleanState(base, pending.targetMode, { visualSpan });
  }
  if (!outcome.applied) {
    return base;
  }
  const finalized = finalizeCommandWithOutcome(pending.command, outcome);

  if (pending.entersInsert) {
    if (outcome.insertedText !== undefined) {
      return cleanState(base, "normal", {
        lastChange: { command: finalized, insertedText: outcome.insertedText },
      });
    }
    return cleanState(base, "insert", { activeInsertEntry: finalized });
  }
  if (pending.recordsChange) {
    return cleanState(base, base.mode, {
      lastChange:
        pending.insertedText !== undefined
          ? { command: finalized, insertedText: pending.insertedText }
          : { command: finalized },
    });
  }
  return base;
}

/** Attaches text typed during the active or just-exited Insert session so `.` can replay insert-entering changes. */
export function commitVimInsertText(state: VimState, insertedText: string): VimState {
  if (state.activeInsertEntry !== undefined) {
    return {
      ...state,
      lastChange: { command: state.activeInsertEntry, insertedText },
      activeInsertEntry: undefined,
      awaitingInsertTextCommit: false,
    };
  }
  if (state.awaitingInsertTextCommit === true && state.lastChange !== undefined) {
    return {
      ...state,
      lastChange: { command: state.lastChange.command, insertedText },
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

function stageCommand(
  state: VimState,
  command: VimRepeatableCommand,
  options: Readonly<{ entersInsert: boolean; recordsChange: boolean; insertedText?: string }>,
): VimStepResult {
  const action = resolveVimCommand(command, options.insertedText);
  return emitResult(
    cleanState(state, "normal", {
      pendingExecution: {
        kind: "command",
        action,
        command,
        entersInsert: options.entersInsert,
        recordsChange: options.recordsChange,
        ...(options.insertedText !== undefined ? { insertedText: options.insertedText } : {}),
      },
    }),
    true,
    [action],
  );
}

function stageVisualEntry(
  state: VimState,
  linewise: boolean,
  fallbackMode: "normal" | "visual" | "visual-line",
): VimStepResult {
  const targetMode: "visual" | "visual-line" = linewise ? "visual-line" : "visual";
  const action: Extract<VimAction, { type: "enter-visual" }> = { type: "enter-visual", linewise };
  return emitResult(
    cleanState(state, fallbackMode, {
      pendingExecution: { kind: "mode", action, targetMode, fallbackMode },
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
  const command: VimRepeatableCommand = {
    kind: "text-operator",
    operator,
    motion,
    count: effectiveCount(base),
    register: base.pendingRegister ?? DEFAULT_VIM_REGISTER,
  };
  return stageCommand(base, command, {
    entersInsert: operator === "change",
    recordsChange: operator === "delete",
  });
}

function stageItemOperator(
  state: VimState,
  operator: VimOperator,
  target: VimItemTarget,
  context: VimInputContext,
): VimStepResult {
  if (context.readOnly === true && operator !== "yank") {
    return emitResult(cleanState(state, "normal"), true);
  }
  const command: VimRepeatableCommand = {
    kind: "item-operator",
    operator,
    target,
    explicitCount: hasExplicitCount(state) ? effectiveCount(state) : undefined,
    register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
  };
  return stageCommand(state, command, {
    entersInsert: operator === "change",
    recordsChange: operator !== "yank",
  });
}

function advanceVisualSpan(
  span: VimVisualSpan | undefined,
  expectedKind: "lines" | "chars",
  delta: number,
): VimVisualSpan | undefined {
  if (span?.kind !== expectedKind) {
    return span;
  }
  return { kind: span.kind, anchor: span.anchor, head: span.head + delta };
}

function swapVisualSpan(span: VimVisualSpan | undefined): VimVisualSpan | undefined {
  return span === undefined ? undefined : { kind: span.kind, anchor: span.head, head: span.anchor };
}

function visualSpanCount(span: VimVisualSpan | undefined): number {
  return span === undefined ? 1 : Math.abs(span.head - span.anchor) + 1;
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
    return stageCommand(
      state,
      { kind: "replace-char", char: event.key, count },
      { entersInsert: false, recordsChange: true },
    );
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
      return stageTextOperator(state, state.operator, object, context);
    }
    if (state.mode === "visual") {
      return emitResult(cleanState(state, "visual"), true, [{ type: "select-text-object", object, count }]);
    }
    return emitResult(cleanState(state, "normal"), true);
  }

  if (prefix === "g") {
    if (event.key === "g") {
      if (state.mode === "operator-pending" && state.operator !== undefined) {
        return stageItemOperator(state, state.operator, "first", context);
      }
      const extend = state.mode === "visual" || state.mode === "visual-line";
      const nextMode = extend ? state.mode : "normal";
      const action: VimAction = hasExplicitCount(state)
        ? { type: "goto-line", line: count, extend }
        : { type: "spatial-move", direction: "first", count: 1, extend };
      return emitResult(cleanState(state, nextMode), true, [action]);
    }
    if (event.key === "j" || event.key === "k") {
      if (state.mode === "operator-pending") {
        return emitResult(resetVimPending(state), true);
      }
      const extend = state.mode === "visual" || state.mode === "visual-line";
      const nextMode = extend ? state.mode : "normal";
      return emitResult(cleanState(state, nextMode), true, [
        { type: "display-vertical-move", direction: event.key === "j" ? "down" : "up", count, extend },
      ]);
    }
    if (event.key === "p") {
      if (state.mode === "operator-pending") {
        return emitResult(resetVimPending(state), true);
      }
      const extend = state.mode === "visual" || state.mode === "visual-line";
      const nextMode = extend ? state.mode : "normal";
      return emitResult(cleanState(state, nextMode), true, [{ type: "tree-move", motion: "parent", count, extend }]);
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
    return stageItemOperator(state, operator, key === "j" ? "down" : "up", context);
  }
  if (key === "G") {
    return stageItemOperator(state, operator, "last", context);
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
      ? stageVisualEntry(state, false, "visual-line")
      : emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
  }
  if (key === "V") {
    return linewise
      ? emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }])
      : stageVisualEntry(state, true, "visual");
  }
  if (key === "o") {
    return emitResult(cleanState(state, state.mode, { visualSpan: swapVisualSpan(state.visualSpan) }), true, [
      { type: "visual-swap-anchor" },
    ]);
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
    // Only shift operators (`>` / `<`) take an operator-level repeat count in Visual mode (`:help v_>`).
    const opCount = mappedOp === "indent" || mappedOp === "outdent" ? count : 1;
    const command: VimRepeatableCommand = {
      kind: "visual-operator",
      operator: mappedOp,
      linewise,
      spanCount: visualSpanCount(state.visualSpan),
      count: opCount,
      register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
    };
    return stageCommand(state, command, {
      entersInsert: mappedOp === "change",
      recordsChange: mappedOp !== "yank",
    });
  }

  if (key === "p" || key === "P") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true, [{ type: "clear-selection" }]);
    }
    const command: VimRepeatableCommand = {
      kind: "visual-paste",
      linewise,
      spanCount: visualSpanCount(state.visualSpan),
      count,
      register: state.pendingRegister ?? DEFAULT_VIM_REGISTER,
      preserveRegister: key === "P",
    };
    return stageCommand(state, command, { entersInsert: false, recordsChange: true });
  }

  if (key === "j" || key === "k") {
    const direction = key === "j" ? "down" : "up";
    const visualSpan = linewise
      ? advanceVisualSpan(state.visualSpan, "lines", direction === "down" ? count : -count)
      : state.visualSpan;
    return emitResult(cleanState(state, state.mode, { visualSpan }), true, [
      { type: "spatial-move", direction, count, extend: true },
    ]);
  }
  if (key === "G") {
    const action: VimAction = hasExplicitCount(state)
      ? { type: "goto-line", line: count, extend: true }
      : { type: "spatial-move", direction: "last", count: 1, extend: true };
    return emitResult(cleanState(state, state.mode), true, [action]);
  }
  if (key === "{" || key === "}") {
    return emitResult(cleanState(state, state.mode), true, [
      { type: "tree-move", motion: key === "{" ? "prev-sibling" : "next-sibling", count, extend: true },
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
      const visualSpan =
        textMotion === "right"
          ? advanceVisualSpan(state.visualSpan, "chars", count)
          : textMotion === "left"
            ? advanceVisualSpan(state.visualSpan, "chars", -count)
            : state.visualSpan;
      return emitResult(cleanState(state, "visual", { visualSpan }), true, [
        { type: "text-motion", motion: textMotion, count, extend: true },
      ]);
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
    return emitResult(cleanState(state, "normal"), true, [
      { type: "spatial-move", direction: key === "j" ? "down" : "up", count, extend: false },
    ]);
  }
  if (key === "G") {
    const action: VimAction = hasExplicitCount(state)
      ? { type: "goto-line", line: count, extend: false }
      : { type: "spatial-move", direction: "last", count: 1, extend: false };
    return emitResult(cleanState(state, "normal"), true, [action]);
  }
  if (key === "{" || key === "}") {
    return emitResult(cleanState(state, "normal"), true, [
      { type: "tree-move", motion: key === "{" ? "prev-sibling" : "next-sibling", count, extend: false },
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

  if (key === "v") {
    return stageVisualEntry(state, !context.hasTextEditable, "normal");
  }
  if (key === "V") {
    return stageVisualEntry(state, true, "normal");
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
    return stageCommand(
      state,
      { kind: "enter-insert", placement: insertPlacement, count },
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
    const command: VimRepeatableCommand = key === "~" ? { kind: "toggle-case", count } : { kind: "join-lines", count };
    return stageCommand(state, command, { entersInsert: false, recordsChange: true });
  }
  if (key === "p" || key === "P") {
    if (context.readOnly === true) {
      return emitResult(cleanState(state, "normal"), true);
    }
    return stageCommand(
      state,
      { kind: "paste", placement: key === "p" ? "after" : "before", count, register },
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
    // Replaying with an explicit count (e.g. `1.` on `dG`, `3.` on `x`) rebinds the command's count slot
    // via the same resolution path as initial execution and retains it for subsequent uncounted `.` repeats.
    const nextCommand = applyCommandCount(state.lastChange.command, state.count);
    return stageCommand(state, nextCommand, {
      entersInsert: false,
      recordsChange: true,
      insertedText: state.lastChange.insertedText,
    });
  }

  if (key === " ") {
    return emitResult(cleanState(state, "normal"), true, [{ type: "activate" }]);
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
