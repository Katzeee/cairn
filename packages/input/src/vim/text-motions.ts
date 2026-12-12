// Purpose: Pure single-line Vim text motion and text-object range resolvers with Unicode word classes and Neovim operator semantics.

import type { VimTextMotion, VimTextObject, VimTextObjectTarget, VimTextOperator } from "./types.js";

export type TextRange = Readonly<{
  from: number;
  to: number;
}>;

export type TextMotionResult = Readonly<{
  /** Caret offset after applying the motion in Normal mode. */
  offset: number;
  /** Half-open `[from, to)` range covered when combined with an operator (`d`, `c`, `y`). */
  range: TextRange;
}>;

type CharClass = "space" | "word" | "punct";

function classifyChar(ch: string, bigWord: boolean): CharClass {
  if (/\s/u.test(ch)) {
    return "space";
  }
  if (bigWord) {
    return "word";
  }
  return /[\p{L}\p{N}_]/u.test(ch) ? "word" : "punct";
}

/** Clamps a UTF-16 offset to valid Normal-mode character positions (`[0, max(0, len - 1)]`). */
export function clampNormalOffset(text: string, offset: number): number {
  if (text.length === 0) {
    return 0;
  }
  return Math.max(0, Math.min(text.length - 1, offset));
}

function firstNonBlankOffset(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (!/\s/u.test(text[i]!)) {
      return i;
    }
  }
  return 0;
}

function stepWordForward(text: string, start: number, bigWord: boolean): number {
  const len = text.length;
  let i = start;
  if (i >= len) {
    return len;
  }
  const initial = classifyChar(text[i]!, bigWord);
  if (initial !== "space") {
    while (i < len && classifyChar(text[i]!, bigWord) === initial) {
      i++;
    }
  }
  while (i < len && classifyChar(text[i]!, bigWord) === "space") {
    i++;
  }
  return i;
}

function stepWordEnd(text: string, start: number, bigWord: boolean): number {
  const len = text.length;
  if (len === 0) {
    return 0;
  }
  let i = Math.min(start + 1, len - 1);
  while (i < len && classifyChar(text[i]!, bigWord) === "space") {
    i++;
  }
  if (i >= len) {
    return len - 1;
  }
  const cls = classifyChar(text[i]!, bigWord);
  while (i + 1 < len && classifyChar(text[i + 1]!, bigWord) === cls) {
    i++;
  }
  return i;
}

function stepWordBackward(text: string, start: number, bigWord: boolean): number {
  if (start <= 0) {
    return 0;
  }
  let i = Math.min(start, text.length) - 1;
  while (i > 0 && classifyChar(text[i]!, bigWord) === "space") {
    i--;
  }
  const cls = classifyChar(text[i]!, bigWord);
  while (i > 0 && classifyChar(text[i - 1]!, bigWord) === cls) {
    i--;
  }
  return i;
}

function resolveFindChar(
  text: string,
  origin: number,
  direction: "forward" | "backward",
  inclusive: boolean,
  char: string,
  count: number,
  isRepeat = false,
): TextMotionResult | undefined {
  let pos = origin;
  const step = direction === "forward" ? 1 : -1;
  // Repeating till-char (`;` / `,` after `t` / `T`) skips an immediately adjacent match so cursor advances like Neovim.
  if (!inclusive && isRepeat && text[pos + step] === char) {
    pos += step;
  }
  for (let n = 0; n < count; n++) {
    let found = -1;
    for (let i = pos + step; i >= 0 && i < text.length; i += step) {
      if (text[i] === char) {
        found = i;
        break;
      }
    }
    if (found < 0) {
      return undefined;
    }
    pos = found;
  }
  const target = inclusive ? pos : direction === "forward" ? pos - 1 : pos + 1;
  if (direction === "forward") {
    return { offset: clampNormalOffset(text, target), range: { from: origin, to: Math.min(text.length, target + 1) } };
  }
  return { offset: clampNormalOffset(text, target), range: { from: Math.max(0, target), to: origin } };
}

/**
 * Resolves a single-line Vim text motion from `offset` with `count`.
 * Pass `operator` so inclusive/exclusive rules and Vim's `cw` word-end rule apply accurately.
 */
export function resolveTextMotion(
  text: string,
  offset: number,
  motion: VimTextMotion,
  count = 1,
  operator?: VimTextOperator,
): TextMotionResult | undefined {
  const safeCount = Math.max(1, count);
  const len = text.length;
  const origin = len === 0 ? 0 : Math.max(0, Math.min(len - 1, offset));

  if (typeof motion !== "string") {
    return resolveFindChar(
      text,
      origin,
      motion.direction,
      motion.inclusive,
      motion.char,
      safeCount,
      motion.isRepeat === true,
    );
  }

  switch (motion) {
    case "left": {
      const target = Math.max(0, origin - safeCount);
      return { offset: target, range: { from: target, to: origin } };
    }
    case "right": {
      const to = Math.min(len, origin + safeCount);
      const nextOffset = clampNormalOffset(text, origin + safeCount);
      return { offset: nextOffset, range: { from: origin, to } };
    }
    case "line-start":
      return { offset: 0, range: { from: 0, to: origin } };
    case "first-non-blank": {
      const target = firstNonBlankOffset(text);
      return {
        offset: target,
        range: target <= origin ? { from: target, to: origin } : { from: origin, to: target },
      };
    }
    case "line-end": {
      const target = clampNormalOffset(text, len - 1);
      return { offset: target, range: { from: origin, to: len } };
    }
    case "word-forward":
    case "WORD-forward": {
      const big = motion === "WORD-forward";
      // Classic Vim/Neovim `cw` / `cW` rule: when starting on non-whitespace, change stops at word end without eating trailing spaces.
      if (operator === "change" && len > 0 && classifyChar(text[origin]!, big) !== "space") {
        let end = origin;
        for (let n = 0; n < safeCount; n++) {
          if (n === 0) {
            const cls = classifyChar(text[end]!, big);
            while (end + 1 < len && classifyChar(text[end + 1]!, big) === cls) {
              end++;
            }
          } else {
            end = stepWordEnd(text, end, big);
          }
        }
        return { offset: end, range: { from: origin, to: Math.min(len, end + 1) } };
      }
      let pos = origin;
      for (let n = 0; n < safeCount; n++) {
        pos = stepWordForward(text, pos, big);
      }
      return { offset: clampNormalOffset(text, pos), range: { from: origin, to: pos } };
    }
    case "word-end":
    case "WORD-end": {
      const big = motion === "WORD-end";
      let pos = origin;
      for (let n = 0; n < safeCount; n++) {
        pos = stepWordEnd(text, pos, big);
      }
      return { offset: pos, range: { from: origin, to: Math.min(len, pos + 1) } };
    }
    case "word-backward":
    case "WORD-backward": {
      const big = motion === "WORD-backward";
      let pos = origin;
      for (let n = 0; n < safeCount; n++) {
        pos = stepWordBackward(text, pos, big);
      }
      return { offset: pos, range: { from: pos, to: origin } };
    }
  }
}

const DELIMITER_PAIRS: Readonly<Record<string, readonly [string, string]>> = {
  parens: ["(", ")"],
  brackets: ["[", "]"],
  braces: ["{", "}"],
  angles: ["<", ">"],
};

const QUOTE_CHARS: Readonly<Record<string, string>> = {
  "single-quote": "'",
  "double-quote": '"',
  backtick: "`",
};

function resolveWordObject(text: string, origin: number, bigWord: boolean, around: boolean, count: number): TextRange | undefined {
  const len = text.length;
  if (len === 0) {
    return undefined;
  }
  const cls = classifyChar(text[origin]!, bigWord);
  let from = origin;
  let to = origin + 1;
  while (from > 0 && classifyChar(text[from - 1]!, bigWord) === cls) {
    from--;
  }
  while (to < len && classifyChar(text[to]!, bigWord) === cls) {
    to++;
  }
  if (around) {
    if (cls !== "space") {
      let after = to;
      while (after < len && classifyChar(text[after]!, bigWord) === "space") {
        after++;
      }
      if (after > to) {
        to = after;
      } else {
        while (from > 0 && classifyChar(text[from - 1]!, bigWord) === "space") {
          from--;
        }
      }
    } else if (to < len) {
      const nextCls = classifyChar(text[to]!, bigWord);
      while (to < len && classifyChar(text[to]!, bigWord) === nextCls) {
        to++;
      }
    }
  }
  for (let n = 1; n < count && to < len; n++) {
    const nextCls = classifyChar(text[to]!, bigWord);
    while (to < len && classifyChar(text[to]!, bigWord) === nextCls) {
      to++;
    }
  }
  return { from, to };
}

function resolvePairObject(
  text: string,
  origin: number,
  openChar: string,
  closeChar: string,
  around: boolean,
  count: number,
): TextRange | undefined {
  const stack: number[] = [];
  const pairs: TextRange[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === openChar) {
      stack.push(i);
    } else if (text[i] === closeChar && stack.length > 0) {
      pairs.push({ from: stack.pop()!, to: i });
    }
  }
  // Enclosing pairs ordered innermost -> outermost (sorted by span length ascending).
  const enclosing = pairs
    .filter((pair) => pair.from <= origin && origin <= pair.to)
    .sort((a, b) => a.to - a.from - (b.to - b.from));
  let chosen = enclosing[count - 1];
  if (chosen === undefined && enclosing.length === 0) {
    // Neovim behavior: if not inside a pair, seek forward on the line for the next pair.
    const ahead = pairs.filter((pair) => pair.from > origin).sort((a, b) => a.from - b.from);
    chosen = ahead[0];
  }
  if (chosen === undefined) {
    return undefined;
  }
  return around ? { from: chosen.from, to: chosen.to + 1 } : { from: chosen.from + 1, to: chosen.to };
}

function resolveQuoteObject(text: string, origin: number, quote: string, around: boolean): TextRange | undefined {
  const indices: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === quote && (i === 0 || text[i - 1] !== "\\")) {
      indices.push(i);
    }
  }
  const pairs: TextRange[] = [];
  for (let i = 0; i + 1 < indices.length; i += 2) {
    pairs.push({ from: indices[i]!, to: indices[i + 1]! });
  }
  const chosen =
    pairs.find((pair) => pair.from <= origin && origin <= pair.to) ?? pairs.find((pair) => pair.from > origin);
  if (chosen === undefined) {
    return undefined;
  }
  return around ? { from: chosen.from, to: chosen.to + 1 } : { from: chosen.from + 1, to: chosen.to };
}

/** Resolves a Vim text object (`iw`, `aw`, `iW`, `aW`, `i(`, `a(`, `i"`, `a"`, etc.) to a `[from, to)` range. */
export function resolveTextObject(
  text: string,
  offset: number,
  object: VimTextObject,
  count = 1,
): TextRange | undefined {
  if (text.length === 0) {
    return undefined;
  }
  const origin = clampNormalOffset(text, offset);
  const around = object.scope === "around";
  const target: VimTextObjectTarget = object.target;
  if (target === "word" || target === "WORD") {
    return resolveWordObject(text, origin, target === "WORD", around, Math.max(1, count));
  }
  const pair = DELIMITER_PAIRS[target];
  if (pair !== undefined) {
    return resolvePairObject(text, origin, pair[0], pair[1], around, Math.max(1, count));
  }
  const quote = QUOTE_CHARS[target];
  return quote === undefined ? undefined : resolveQuoteObject(text, origin, quote, around);
}
