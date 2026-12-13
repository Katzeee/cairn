// Purpose: Pure single-line Vim text motion and text-object range resolvers with grapheme-safe UTF-16 offsets and Neovim operator semantics.

import type { VimTextMotion, VimTextObject, VimTextObjectTarget, VimTextOperator } from "./types.js";

export type TextRange = Readonly<{
  from: number;
  to: number;
}>;

export type TextMotionResult = Readonly<{
  /** UTF-16 caret offset (always aligned to a complete grapheme boundary) after applying the motion in Normal mode. */
  offset: number;
  /** Half-open UTF-16 `[from, to)` range covered when combined with an operator (`d`, `c`, `y`). */
  range: TextRange;
}>;

export type VimWordMotion =
  | "word-forward"
  | "word-end"
  | "word-backward"
  | "WORD-forward"
  | "WORD-end"
  | "WORD-backward";

export type VimTextUnit = Readonly<{
  text: string;
  /** When true, an empty/blank unit acts as a stop for `w`/`W`/`b`/`B` (standard outliner/Vim empty-row navigation). */
  stopIfEmpty?: boolean;
}>;

export type MultiUnitWordMotionResult = Readonly<{
  unitIndex: number;
  offset: number;
}>;

export function isVimWordMotion(motion: VimTextMotion): motion is VimWordMotion {
  return (
    motion === "word-forward" ||
    motion === "word-end" ||
    motion === "word-backward" ||
    motion === "WORD-forward" ||
    motion === "WORD-end" ||
    motion === "WORD-backward"
  );
}

type GraphemeUnit = Readonly<{
  start: number;
  end: number;
  text: string;
}>;

type CharClass = "space" | "word" | "punct";

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function segmentGraphemes(text: string): readonly GraphemeUnit[] {
  const units: GraphemeUnit[] = [];
  for (const seg of GRAPHEME_SEGMENTER.segment(text)) {
    units.push({ start: seg.index, end: seg.index + seg.segment.length, text: seg.segment });
  }
  return units;
}

function unitIndexAt(units: readonly GraphemeUnit[], offset: number): number {
  if (units.length === 0 || offset <= 0) {
    return 0;
  }
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    if (offset < unit.end) {
      return i;
    }
  }
  return units.length - 1;
}

function classifyGrapheme(segment: string, bigWord: boolean): CharClass {
  if (/^\s+$/u.test(segment)) {
    return "space";
  }
  if (bigWord) {
    return "word";
  }
  return /[\p{L}\p{N}_]/u.test(segment) ? "word" : "punct";
}

/** Clamps and snaps a UTF-16 offset to a valid Normal-mode grapheme start position. */
export function clampNormalOffset(text: string, offset: number): number {
  const units = segmentGraphemes(text);
  if (units.length === 0) {
    return 0;
  }
  return units[unitIndexAt(units, offset)]!.start;
}

function firstNonBlankUnitIndex(units: readonly GraphemeUnit[]): number {
  for (let i = 0; i < units.length; i++) {
    if (!/^\s+$/u.test(units[i]!.text)) {
      return i;
    }
  }
  return 0;
}

function stepWordForwardUnit(units: readonly GraphemeUnit[], startIndex: number, bigWord: boolean): number {
  const len = units.length;
  let i = startIndex;
  if (i >= len) {
    return len;
  }
  const initial = classifyGrapheme(units[i]!.text, bigWord);
  if (initial !== "space") {
    while (i < len && classifyGrapheme(units[i]!.text, bigWord) === initial) {
      i++;
    }
  }
  while (i < len && classifyGrapheme(units[i]!.text, bigWord) === "space") {
    i++;
  }
  return i;
}

function stepWordEndUnit(units: readonly GraphemeUnit[], startIndex: number, bigWord: boolean): number {
  const len = units.length;
  if (len === 0) {
    return 0;
  }
  let i = Math.min(startIndex + 1, len - 1);
  while (i < len && classifyGrapheme(units[i]!.text, bigWord) === "space") {
    i++;
  }
  if (i >= len) {
    return len - 1;
  }
  const cls = classifyGrapheme(units[i]!.text, bigWord);
  while (i + 1 < len && classifyGrapheme(units[i + 1]!.text, bigWord) === cls) {
    i++;
  }
  return i;
}

function stepWordBackwardUnit(units: readonly GraphemeUnit[], startIndex: number, bigWord: boolean): number {
  if (startIndex <= 0) {
    return 0;
  }
  let i = Math.min(startIndex, units.length) - 1;
  while (i > 0 && classifyGrapheme(units[i]!.text, bigWord) === "space") {
    i--;
  }
  const cls = classifyGrapheme(units[i]!.text, bigWord);
  while (i > 0 && classifyGrapheme(units[i - 1]!.text, bigWord) === cls) {
    i--;
  }
  return i;
}

function resolveFindChar(
  units: readonly GraphemeUnit[],
  originIdx: number,
  direction: "forward" | "backward",
  inclusive: boolean,
  char: string,
  count: number,
  isRepeat: boolean,
): TextMotionResult | undefined {
  if (units.length === 0) {
    return undefined;
  }
  let pos = originIdx;
  const step = direction === "forward" ? 1 : -1;
  // Repeating till-char (`;` / `,` after `t` / `T`) skips an immediately adjacent match so cursor advances like Neovim.
  if (!inclusive && isRepeat && units[pos + step]?.text === char) {
    pos += step;
  }
  for (let n = 0; n < count; n++) {
    let found = -1;
    for (let i = pos + step; i >= 0 && i < units.length; i += step) {
      if (units[i]!.text === char) {
        found = i;
        break;
      }
    }
    if (found < 0) {
      return undefined;
    }
    pos = found;
  }
  const targetIdx = Math.max(0, Math.min(units.length - 1, inclusive ? pos : pos - step));
  const originStart = units[originIdx]!.start;
  const targetUnit = units[targetIdx]!;
  if (direction === "forward") {
    return { offset: targetUnit.start, range: { from: originStart, to: targetUnit.end } };
  }
  return { offset: targetUnit.start, range: { from: targetUnit.start, to: originStart } };
}

/**
 * Resolves a single-line Vim text motion from UTF-16 `offset` with `count`, aligned strictly to grapheme boundaries.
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
  const units = segmentGraphemes(text);
  const len = units.length;
  const originIdx = unitIndexAt(units, offset);
  const originStart = len === 0 ? 0 : units[originIdx]!.start;

  if (typeof motion !== "string") {
    return resolveFindChar(
      units,
      originIdx,
      motion.direction,
      motion.inclusive,
      motion.char,
      safeCount,
      motion.isRepeat === true,
    );
  }

  if (len === 0) {
    return { offset: 0, range: { from: 0, to: 0 } };
  }

  switch (motion) {
    case "left": {
      const targetIdx = Math.max(0, originIdx - safeCount);
      const targetStart = units[targetIdx]!.start;
      return { offset: targetStart, range: { from: targetStart, to: originStart } };
    }
    case "right": {
      const endUnitIdx = Math.min(len, originIdx + safeCount);
      const to = endUnitIdx >= len ? text.length : units[endUnitIdx]!.start;
      const nextOffset = units[Math.min(len - 1, originIdx + safeCount)]!.start;
      return { offset: nextOffset, range: { from: originStart, to } };
    }
    case "line-start":
      return { offset: 0, range: { from: 0, to: originStart } };
    case "first-non-blank": {
      const targetStart = units[firstNonBlankUnitIndex(units)]!.start;
      return {
        offset: targetStart,
        range: targetStart <= originStart ? { from: targetStart, to: originStart } : { from: originStart, to: targetStart },
      };
    }
    case "line-end":
      return { offset: units[len - 1]!.start, range: { from: originStart, to: text.length } };
    case "word-forward":
    case "WORD-forward": {
      const big = motion === "WORD-forward";
      // Classic Vim/Neovim `cw` / `cW` rule: when starting on non-whitespace, change stops at word end without eating trailing spaces.
      if (operator === "change" && classifyGrapheme(units[originIdx]!.text, big) !== "space") {
        let endIdx = originIdx;
        for (let n = 0; n < safeCount; n++) {
          if (n === 0) {
            const cls = classifyGrapheme(units[endIdx]!.text, big);
            while (endIdx + 1 < len && classifyGrapheme(units[endIdx + 1]!.text, big) === cls) {
              endIdx++;
            }
          } else {
            endIdx = stepWordEndUnit(units, endIdx, big);
          }
        }
        return { offset: units[endIdx]!.start, range: { from: originStart, to: units[endIdx]!.end } };
      }
      let posIdx = originIdx;
      for (let n = 0; n < safeCount; n++) {
        posIdx = stepWordForwardUnit(units, posIdx, big);
      }
      const to = posIdx >= len ? text.length : units[posIdx]!.start;
      const nextOffset = units[Math.min(len - 1, posIdx)]!.start;
      return { offset: nextOffset, range: { from: originStart, to } };
    }
    case "word-end":
    case "WORD-end": {
      const big = motion === "WORD-end";
      let posIdx = originIdx;
      for (let n = 0; n < safeCount; n++) {
        posIdx = stepWordEndUnit(units, posIdx, big);
      }
      return { offset: units[posIdx]!.start, range: { from: originStart, to: units[posIdx]!.end } };
    }
    case "word-backward":
    case "WORD-backward": {
      const big = motion === "WORD-backward";
      let posIdx = originIdx;
      for (let n = 0; n < safeCount; n++) {
        posIdx = stepWordBackwardUnit(units, posIdx, big);
      }
      const targetStart = units[posIdx]!.start;
      return { offset: targetStart, range: { from: targetStart, to: originStart } };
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

function resolveWordObject(
  units: readonly GraphemeUnit[],
  textLength: number,
  originIdx: number,
  bigWord: boolean,
  around: boolean,
  count: number,
): TextRange | undefined {
  const len = units.length;
  if (len === 0) {
    return undefined;
  }
  const initialCls = classifyGrapheme(units[originIdx]!.text, bigWord);
  let fromIdx = originIdx;
  let toIdx = originIdx + 1;
  while (fromIdx > 0 && classifyGrapheme(units[fromIdx - 1]!.text, bigWord) === initialCls) {
    fromIdx--;
  }
  while (toIdx < len && classifyGrapheme(units[toIdx]!.text, bigWord) === initialCls) {
    toIdx++;
  }

  if (!around) {
    for (let n = 1; n < count; n++) {
      if (toIdx >= len) {
        return undefined;
      }
      const nextCls = classifyGrapheme(units[toIdx]!.text, bigWord);
      while (toIdx < len && classifyGrapheme(units[toIdx]!.text, bigWord) === nextCls) {
        toIdx++;
      }
    }
    return {
      from: units[fromIdx]!.start,
      to: toIdx >= len ? textLength : units[toIdx]!.start,
    };
  }

  // `aw` / `aW`: each counted unit covers one non-space run plus its accompanying whitespace (trailing preferred, else leading).
  const consumeAroundUnit = (startIdx: number): { nextTo: number; hadTrailingSpace: boolean } | undefined => {
    if (startIdx >= len) {
      return undefined;
    }
    let cur = startIdx;
    const cls = classifyGrapheme(units[cur]!.text, bigWord);
    if (cls === "space") {
      while (cur < len && classifyGrapheme(units[cur]!.text, bigWord) === "space") {
        cur++;
      }
      if (cur >= len) {
        return undefined;
      }
      const wordCls = classifyGrapheme(units[cur]!.text, bigWord);
      while (cur < len && classifyGrapheme(units[cur]!.text, bigWord) === wordCls) {
        cur++;
      }
      return { nextTo: cur, hadTrailingSpace: true };
    }
    while (cur < len && classifyGrapheme(units[cur]!.text, bigWord) === cls) {
      cur++;
    }
    const wordEnd = cur;
    while (cur < len && classifyGrapheme(units[cur]!.text, bigWord) === "space") {
      cur++;
    }
    return { nextTo: cur, hadTrailingSpace: cur > wordEnd };
  };

  const firstUnit = consumeAroundUnit(fromIdx);
  if (firstUnit === undefined) {
    return undefined;
  }
  let hadTrailingSpace = firstUnit.hadTrailingSpace;
  toIdx = firstUnit.nextTo;
  for (let n = 1; n < count; n++) {
    const step = consumeAroundUnit(toIdx);
    if (step === undefined) {
      return undefined;
    }
    toIdx = step.nextTo;
    hadTrailingSpace = step.hadTrailingSpace;
  }
  if (!hadTrailingSpace && initialCls !== "space") {
    while (fromIdx > 0 && classifyGrapheme(units[fromIdx - 1]!.text, bigWord) === "space") {
      fromIdx--;
    }
  }
  return {
    from: units[fromIdx]!.start,
    to: toIdx >= len ? textLength : units[toIdx]!.start,
  };
}

function resolvePairObject(
  units: readonly GraphemeUnit[],
  originStart: number,
  openChar: string,
  closeChar: string,
  around: boolean,
  count: number,
): TextRange | undefined {
  const stack: GraphemeUnit[] = [];
  const pairs: Readonly<{ open: GraphemeUnit; close: GraphemeUnit }>[] = [];
  for (const unit of units) {
    if (unit.text === openChar) {
      stack.push(unit);
    } else if (unit.text === closeChar && stack.length > 0) {
      pairs.push({ open: stack.pop()!, close: unit });
    }
  }
  const enclosing = pairs
    .filter((pair) => pair.open.start <= originStart && originStart <= pair.close.start)
    .sort((a, b) => a.close.start - a.open.start - (b.close.start - b.open.start));
  let chosen = enclosing[count - 1];
  if (chosen === undefined && enclosing.length === 0) {
    const ahead = pairs.filter((pair) => pair.open.start > originStart).sort((a, b) => a.open.start - b.open.start);
    chosen = ahead[0];
  }
  if (chosen === undefined) {
    return undefined;
  }
  return around
    ? { from: chosen.open.start, to: chosen.close.end }
    : { from: chosen.open.end, to: chosen.close.start };
}

function resolveQuoteObject(
  units: readonly GraphemeUnit[],
  originStart: number,
  quote: string,
  around: boolean,
): TextRange | undefined {
  const quoteUnits: GraphemeUnit[] = [];
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    if (unit.text === quote && (i === 0 || units[i - 1]!.text !== "\\")) {
      quoteUnits.push(unit);
    }
  }
  const pairs: Readonly<{ open: GraphemeUnit; close: GraphemeUnit }>[] = [];
  for (let i = 0; i + 1 < quoteUnits.length; i += 2) {
    pairs.push({ open: quoteUnits[i]!, close: quoteUnits[i + 1]! });
  }
  const chosen =
    pairs.find((pair) => pair.open.start <= originStart && originStart <= pair.close.start) ??
    pairs.find((pair) => pair.open.start > originStart);
  if (chosen === undefined) {
    return undefined;
  }
  return around
    ? { from: chosen.open.start, to: chosen.close.end }
    : { from: chosen.open.end, to: chosen.close.start };
}

/** Resolves a Vim text object (`iw`, `aw`, `iW`, `aW`, `i(`, `a(`, `i"`, `a"`, etc.) to a grapheme-aligned `[from, to)` UTF-16 range. */
export function resolveTextObject(
  text: string,
  offset: number,
  object: VimTextObject,
  count = 1,
): TextRange | undefined {
  const units = segmentGraphemes(text);
  if (units.length === 0) {
    return undefined;
  }
  const originIdx = unitIndexAt(units, offset);
  const originStart = units[originIdx]!.start;
  const around = object.scope === "around";
  const target: VimTextObjectTarget = object.target;
  if (target === "word" || target === "WORD") {
    return resolveWordObject(units, text.length, originIdx, target === "WORD", around, Math.max(1, count));
  }
  const pair = DELIMITER_PAIRS[target];
  if (pair !== undefined) {
    return resolvePairObject(units, originStart, pair[0], pair[1], around, Math.max(1, count));
  }
  const quote = QUOTE_CHARS[target];
  return quote === undefined ? undefined : resolveQuoteObject(units, originStart, quote, around);
}

function stepMultiUnitWordOnce(
  unitCount: number,
  readUnit: (index: number) => VimTextUnit | undefined,
  unitIndex: number,
  offset: number,
  motion: VimWordMotion,
): MultiUnitWordMotionResult {
  const big = motion === "WORD-forward" || motion === "WORD-end" || motion === "WORD-backward";
  const current = readUnit(unitIndex);
  const currentUnits = current === undefined ? [] : segmentGraphemes(current.text);
  const len = currentUnits.length;

  if (motion === "word-forward" || motion === "WORD-forward") {
    if (len > 0) {
      const originIdx = unitIndexAt(currentUnits, offset);
      const nextIdx = stepWordForwardUnit(currentUnits, originIdx, big);
      if (nextIdx < len) {
        return { unitIndex, offset: currentUnits[nextIdx]!.start };
      }
    }
    for (let nextUnit = unitIndex + 1; nextUnit < unitCount; nextUnit++) {
      const candidate = readUnit(nextUnit);
      if (candidate === undefined) {
        continue;
      }
      const units = segmentGraphemes(candidate.text);
      let firstNonSpace = 0;
      while (firstNonSpace < units.length && classifyGrapheme(units[firstNonSpace]!.text, big) === "space") {
        firstNonSpace++;
      }
      if (firstNonSpace < units.length) {
        return { unitIndex: nextUnit, offset: units[firstNonSpace]!.start };
      }
      if (candidate.stopIfEmpty === true) {
        return { unitIndex: nextUnit, offset: 0 };
      }
    }
    return { unitIndex, offset: len === 0 ? 0 : currentUnits[len - 1]!.start };
  }

  if (motion === "word-end" || motion === "WORD-end") {
    if (len > 0) {
      const originIdx = unitIndexAt(currentUnits, offset);
      let i = originIdx + 1;
      while (i < len && classifyGrapheme(currentUnits[i]!.text, big) === "space") {
        i++;
      }
      if (i < len) {
        const cls = classifyGrapheme(currentUnits[i]!.text, big);
        while (i + 1 < len && classifyGrapheme(currentUnits[i + 1]!.text, big) === cls) {
          i++;
        }
        return { unitIndex, offset: currentUnits[i]!.start };
      }
    }
    for (let nextUnit = unitIndex + 1; nextUnit < unitCount; nextUnit++) {
      const candidate = readUnit(nextUnit);
      if (candidate === undefined) {
        continue;
      }
      const units = segmentGraphemes(candidate.text);
      let i = 0;
      while (i < units.length && classifyGrapheme(units[i]!.text, big) === "space") {
        i++;
      }
      if (i < units.length) {
        const cls = classifyGrapheme(units[i]!.text, big);
        while (i + 1 < units.length && classifyGrapheme(units[i + 1]!.text, big) === cls) {
          i++;
        }
        return { unitIndex: nextUnit, offset: units[i]!.start };
      }
    }
    return { unitIndex, offset: len === 0 ? 0 : currentUnits[len - 1]!.start };
  }

  // Backward (`b` / `B`).
  if (len > 0) {
    const originIdx = unitIndexAt(currentUnits, offset);
    if (originIdx > 0) {
      let i = originIdx - 1;
      while (i >= 0 && classifyGrapheme(currentUnits[i]!.text, big) === "space") {
        i--;
      }
      if (i >= 0) {
        const cls = classifyGrapheme(currentUnits[i]!.text, big);
        while (i > 0 && classifyGrapheme(currentUnits[i - 1]!.text, big) === cls) {
          i--;
        }
        return { unitIndex, offset: currentUnits[i]!.start };
      }
    }
  }
  for (let prevUnit = unitIndex - 1; prevUnit >= 0; prevUnit--) {
    const candidate = readUnit(prevUnit);
    if (candidate === undefined) {
      continue;
    }
    const units = segmentGraphemes(candidate.text);
    let i = units.length - 1;
    while (i >= 0 && classifyGrapheme(units[i]!.text, big) === "space") {
      i--;
    }
    if (i >= 0) {
      const cls = classifyGrapheme(units[i]!.text, big);
      while (i > 0 && classifyGrapheme(units[i - 1]!.text, big) === cls) {
        i--;
      }
      return { unitIndex: prevUnit, offset: units[i]!.start };
    }
    if (candidate.stopIfEmpty === true) {
      return { unitIndex: prevUnit, offset: 0 };
    }
  }
  return { unitIndex, offset: 0 };
}

/**
 * Resolves Vim word motions (`w`/`W`/`e`/`E`/`b`/`B`) continuously across an ordered sequence of text units,
 * sharing the exact same grapheme and character-class rules as single-line `resolveTextMotion`.
 */
export function resolveMultiUnitWordMotion(
  unitCount: number,
  readUnit: (index: number) => VimTextUnit | undefined,
  startUnit: number,
  startOffset: number,
  motion: VimWordMotion,
  count = 1,
): MultiUnitWordMotionResult | undefined {
  if (unitCount <= 0 || startUnit < 0 || startUnit >= unitCount) {
    return undefined;
  }
  const safeCount = Math.max(1, count);
  let unitIndex = startUnit;
  let offset = startOffset;
  for (let step = 0; step < safeCount; step++) {
    const next = stepMultiUnitWordOnce(unitCount, readUnit, unitIndex, offset, motion);
    if (next.unitIndex === unitIndex && next.offset === offset) {
      break;
    }
    unitIndex = next.unitIndex;
    offset = next.offset;
  }
  return { unitIndex, offset };
}
