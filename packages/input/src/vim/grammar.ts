// Purpose: Pure key-classification and Vim grammar lookup helpers for operators, motions, text objects, folds, and counts.

import type { KeyEventLike } from "../types.js";
import type {
  VimAction,
  VimFindCharMotion,
  VimFoldAction,
  VimOperator,
  VimRegionDirection,
  VimRepeatableCommand,
  VimSimpleTextMotion,
  VimState,
  VimTextObjectTarget,
} from "./types.js";

export const MAX_VIM_COUNT = 10_000;

const MODIFIER_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "AltGraph",
]);

export function isModifierOnlyKey(key: string): boolean {
  return MODIFIER_KEYS.has(key);
}

export function isVimEscape(event: KeyEventLike): boolean {
  if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) {
    return true;
  }
  return event.ctrlKey && !event.metaKey && !event.altKey && event.key === "[";
}

export function isHostModifierChord(event: KeyEventLike): boolean {
  return event.ctrlKey || event.metaKey || event.altKey;
}

export function isPrintableSingleKey(event: KeyEventLike): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function parseSimpleTextMotion(key: string): VimSimpleTextMotion | undefined {
  switch (key) {
    case "h":
      return "left";
    case "l":
      return "right";
    case "0":
      return "line-start";
    case "^":
      return "first-non-blank";
    case "$":
      return "line-end";
    case "w":
      return "word-forward";
    case "e":
      return "word-end";
    case "b":
      return "word-backward";
    case "W":
      return "WORD-forward";
    case "E":
      return "WORD-end";
    case "B":
      return "WORD-backward";
    default:
      return undefined;
  }
}

export function parseTextObjectTarget(key: string): VimTextObjectTarget | undefined {
  switch (key) {
    case "w":
      return "word";
    case "W":
      return "WORD";
    case "(":
    case ")":
    case "b":
      return "parens";
    case "[":
    case "]":
      return "brackets";
    case "{":
    case "}":
    case "B":
      return "braces";
    case "<":
    case ">":
      return "angles";
    case "'":
      return "single-quote";
    case '"':
      return "double-quote";
    case "`":
      return "backtick";
    default:
      return undefined;
  }
}

export function parseOperatorKey(key: string): VimOperator | undefined {
  switch (key) {
    case "d":
      return "delete";
    case "c":
      return "change";
    case "y":
      return "yank";
    case ">":
      return "indent";
    case "<":
      return "outdent";
    default:
      return undefined;
  }
}

export function parseFoldSuffix(key: string): VimFoldAction | undefined {
  switch (key) {
    case "a":
      return "toggle";
    case "o":
      return "open";
    case "c":
      return "close";
    case "R":
      return "open-all";
    case "M":
      return "close-all";
    default:
      return undefined;
  }
}

export function parseRegionDirection(key: string): VimRegionDirection | undefined {
  switch (key) {
    case "w":
      return "next";
    case "W":
      return "previous";
    case "h":
      return "left";
    case "l":
      return "right";
    case "j":
      return "down";
    case "k":
      return "up";
    default:
      return undefined;
  }
}

export function repeatFindMotion(motion: VimFindCharMotion, reverse: boolean): VimFindCharMotion {
  return {
    kind: "find-char",
    direction: reverse ? (motion.direction === "forward" ? "backward" : "forward") : motion.direction,
    inclusive: motion.inclusive,
    char: motion.char,
    isRepeat: true,
  };
}

export function appendCountDigit(current: number | undefined, digit: number): number {
  const next = (current ?? 0) * 10 + digit;
  return Math.min(MAX_VIM_COUNT, next);
}

export function hasExplicitCount(state: VimState): boolean {
  return state.count !== undefined || state.operatorCount !== undefined;
}

export function effectiveCount(state: VimState): number {
  const raw = (state.operatorCount ?? 1) * (state.count ?? 1);
  return Math.max(1, Math.min(MAX_VIM_COUNT, raw));
}

export function hasPendingBuffer(state: VimState): boolean {
  return (
    state.mode === "operator-pending" ||
    state.count !== undefined ||
    state.operator !== undefined ||
    state.operatorCount !== undefined ||
    state.pendingPrefix !== undefined ||
    state.pendingRegister !== undefined
  );
}

/**
 * Applies an explicit count override (e.g., `1.` or `5.`) according to Vim grammar rules:
 * - Normal commands replace and retain their count slot (absolute line for `G`/`gg`, repeat count otherwise).
 * - Visual commands ignore any count passed to `.` (`:help visual-repeat`), preserving both measured span and operator count.
 */
export function applyCommandCount(
  command: VimRepeatableCommand,
  overrideCount: number | undefined,
): VimRepeatableCommand {
  if (overrideCount === undefined) {
    return command;
  }
  switch (command.kind) {
    case "visual-operator":
    case "visual-paste":
      return command;
    case "item-operator":
      return { ...command, explicitCount: overrideCount };
    case "text-operator":
    case "enter-insert":
    case "replace-char":
    case "toggle-case":
    case "join-lines":
    case "paste":
      return { ...command, count: overrideCount };
  }
}

/** Lowers an unlowered Vim command intent into its emitted `VimAction`; shared identically by first execution and `.` replay. */
export function resolveVimCommand(command: VimRepeatableCommand, insertedText?: string): VimAction {
  switch (command.kind) {
    case "text-operator":
      return insertedText === undefined
        ? {
            type: "text-operator",
            operator: command.operator,
            motion: command.motion,
            count: command.count,
            register: command.register,
          }
        : {
            type: "text-operator",
            operator: command.operator,
            motion: command.motion,
            count: command.count,
            register: command.register,
            replayText: insertedText,
          };
    case "item-operator": {
      const base: VimAction =
        command.target === "current"
          ? {
              type: "item-operator",
              operator: command.operator,
              scope: "current",
              count: command.explicitCount ?? 1,
              register: command.register,
            }
          : command.target === "first" || command.target === "last"
            ? command.explicitCount !== undefined
              ? {
                  type: "item-operator",
                  operator: command.operator,
                  scope: "motion",
                  motion: "line",
                  line: command.explicitCount,
                  count: 1,
                  register: command.register,
                }
              : {
                  type: "item-operator",
                  operator: command.operator,
                  scope: "motion",
                  motion: command.target,
                  count: 1,
                  register: command.register,
                }
            : {
                type: "item-operator",
                operator: command.operator,
                scope: "motion",
                motion: command.target,
                count: command.explicitCount ?? 1,
                register: command.register,
              };
      return insertedText === undefined ? base : { ...base, replayText: insertedText };
    }
    case "visual-operator": {
      const base: VimAction = command.linewise
        ? {
            type: "visual-operator",
            operator: command.operator,
            linewise: true,
            lineCount: command.spanCount,
            count: command.count,
            register: command.register,
          }
        : {
            type: "visual-operator",
            operator: command.operator,
            linewise: false,
            charCount: command.spanCount,
            count: command.count,
            register: command.register,
          };
      return insertedText === undefined ? base : { ...base, replayText: insertedText };
    }
    case "visual-paste":
      return command.linewise
        ? {
            type: "visual-paste",
            linewise: true,
            lineCount: command.spanCount,
            count: command.count,
            register: command.register,
            preserveRegister: command.preserveRegister,
          }
        : {
            type: "visual-paste",
            linewise: false,
            charCount: command.spanCount,
            count: command.count,
            register: command.register,
            preserveRegister: command.preserveRegister,
          };
    case "enter-insert":
      return insertedText === undefined
        ? { type: "enter-insert", placement: command.placement, count: command.count }
        : { type: "enter-insert", placement: command.placement, count: command.count, replayText: insertedText };
    case "replace-char":
      return { type: "replace-char", char: command.char, count: command.count };
    case "toggle-case":
      return { type: "toggle-case", count: command.count };
    case "join-lines":
      return { type: "join-lines", count: command.count };
    case "paste":
      return {
        type: "paste",
        placement: command.placement,
        count: command.count,
        register: command.register,
      };
  }
}
