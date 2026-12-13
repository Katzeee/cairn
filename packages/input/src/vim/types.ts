// Purpose: Declares framework-agnostic Vim modes, operators, motions, text objects, typed registers, execution confirmation contracts, and emitted actions.

import type { NavDirection } from "../types.js";

export type VimMode = "normal" | "insert" | "visual" | "visual-line" | "operator-pending";

export type VimOperator = "delete" | "change" | "yank" | "indent" | "outdent";

export type VimTextOperator = "delete" | "change" | "yank";

export type VimFindCharMotion = Readonly<{
  kind: "find-char";
  direction: "forward" | "backward";
  inclusive: boolean;
  char: string;
  isRepeat?: boolean;
}>;

export type VimSimpleTextMotion =
  | "left"
  | "right"
  | "line-start"
  | "first-non-blank"
  | "line-end"
  | "word-forward"
  | "word-end"
  | "word-backward"
  | "WORD-forward"
  | "WORD-end"
  | "WORD-backward";

export type VimTextMotion = VimSimpleTextMotion | VimFindCharMotion;

export type VimTextObjectTarget =
  | "word"
  | "WORD"
  | "parens"
  | "brackets"
  | "braces"
  | "angles"
  | "single-quote"
  | "double-quote"
  | "backtick";

export type VimTextObject = Readonly<{
  kind: "text-object";
  scope: "inner" | "around";
  target: VimTextObjectTarget;
}>;

export type VimInsertPlacement = "before" | "after" | "line-start" | "line-end" | "open-below" | "open-above";

export type VimFoldAction = "toggle" | "open" | "close" | "open-all" | "close-all";

export type VimTreeMotion = "prev-sibling" | "next-sibling" | "parent";

export type VimRegionDirection = "next" | "previous" | "left" | "right" | "up" | "down";

export type VimRegisterEntry<TItemPayload = unknown> =
  | Readonly<{ kind: "text"; text: string; linewise?: boolean }>
  | Readonly<{ kind: "items"; payload: TItemPayload }>;

export type VimRegisterStore<TItemPayload = unknown> = Readonly<{
  unnamed?: VimRegisterEntry<TItemPayload>;
  yank?: VimRegisterEntry<TItemPayload>;
  named: Readonly<Record<string, VimRegisterEntry<TItemPayload>>>;
}>;

export type VimItemPayloadMerger<TItemPayload> = (existing: TItemPayload, incoming: TItemPayload) => TItemPayload;

export type VimTextBoundaryHint = Readonly<{
  up?: boolean;
  down?: boolean;
  start?: boolean;
  end?: boolean;
}>;

/** Live capability snapshot of the currently focused surface, supplied by the host on each key event. */
export type VimInputContext = Readonly<{
  /** True when keyboard focus sits inside a TextEditable surface; false for spatial-only views like a sidebar tree. */
  hasTextEditable: boolean;
  /** True when the focused surface rejects edits while still allowing motions and yank/visual selection. */
  readOnly?: boolean;
  /** True while an inline completion or suggestion popup is open (first Escape dismisses popup without leaving Insert). */
  hasActivePopup?: boolean;
  /** True when the outer surface currently holds a non-empty item or text selection in Normal mode. */
  hasSelection?: boolean;
  /** Optional text caret boundary hints for single-layer hybrid Normal dispatch. */
  textBoundary?: VimTextBoundaryHint;
}>;

export type VimItemMotion = "up" | "down" | "first" | "last" | "line";

export type VimItemTarget = "current" | "up" | "down" | "first" | "last";

export type VimAction =
  | Readonly<{ type: "text-motion"; motion: VimTextMotion; count: number; extend: boolean }>
  | Readonly<{ type: "select-text-object"; object: VimTextObject; count: number }>
  | Readonly<{ type: "hybrid-vertical-move"; direction: "up" | "down"; count: number; extend: boolean }>
  | Readonly<{ type: "spatial-move"; direction: NavDirection; count: number; extend: boolean }>
  | Readonly<{ type: "tree-move"; motion: VimTreeMotion; count: number; extend: boolean }>
  | Readonly<{ type: "goto-line"; line: number; extend: boolean }>
  | Readonly<{ type: "enter-insert"; placement: VimInsertPlacement; count: number; replayText?: string }>
  | Readonly<{ type: "exit-insert" }>
  | Readonly<{ type: "dismiss-popup" }>
  | Readonly<{ type: "clear-selection" }>
  | Readonly<{ type: "enter-visual"; linewise: boolean }>
  | Readonly<{ type: "visual-swap-anchor" }>
  | Readonly<{
      type: "text-operator";
      operator: VimTextOperator;
      motion: VimTextMotion | VimTextObject;
      count: number;
      register: string;
      replayText?: string;
    }>
  | Readonly<{
      type: "item-operator";
      operator: VimOperator;
      scope: "current" | "motion";
      motion?: VimItemMotion;
      line?: number;
      count: number;
      register: string;
      replayText?: string;
    }>
  | Readonly<{
      type: "visual-operator";
      operator: VimOperator;
      linewise: boolean;
      lineCount?: number;
      charCount?: number;
      count: number;
      register: string;
      replayText?: string;
    }>
  | Readonly<{
      type: "visual-paste";
      linewise: boolean;
      lineCount?: number;
      charCount?: number;
      count: number;
      register: string;
      preserveRegister: boolean;
    }>
  | Readonly<{ type: "replace-char"; char: string; count: number }>
  | Readonly<{ type: "toggle-case"; count: number }>
  | Readonly<{ type: "join-lines"; count: number }>
  | Readonly<{ type: "paste"; placement: "after" | "before"; count: number; register: string }>
  | Readonly<{ type: "undo"; count: number }>
  | Readonly<{ type: "redo"; count: number }>
  | Readonly<{ type: "fold"; action: VimFoldAction }>
  | Readonly<{ type: "region-focus"; direction: VimRegionDirection }>;

export type VimPendingPrefix =
  | "g"
  | "z"
  | "r"
  | "f"
  | "F"
  | "t"
  | "T"
  | "i"
  | "a"
  | "quote"
  | "ctrl-w";

/** Relative anchor/head coordinates for pure Visual-Line and Visual-Char area tracking (overridden by host measurement on commit). */
export type VimVisualSpan = Readonly<{
  kind: "lines" | "chars";
  anchor: number;
  head: number;
}>;

/** Unlowered command intent shared by initial execution and `.` replay so count semantics (repeat vs absolute line) stay lossless. */
export type VimRepeatableCommand =
  | Readonly<{
      kind: "text-operator";
      operator: VimTextOperator;
      motion: VimTextMotion | VimTextObject;
      count: number;
      register: string;
    }>
  | Readonly<{
      kind: "item-operator";
      operator: VimOperator;
      target: VimItemTarget;
      explicitCount?: number;
      register: string;
    }>
  | Readonly<{
      kind: "visual-operator";
      operator: VimOperator;
      linewise: boolean;
      spanCount: number;
      count: number;
      register: string;
    }>
  | Readonly<{
      kind: "visual-paste";
      linewise: boolean;
      spanCount: number;
      count: number;
      register: string;
      preserveRegister: boolean;
    }>
  | Readonly<{
      kind: "enter-insert";
      placement: VimInsertPlacement;
      count: number;
    }>
  | Readonly<{ kind: "replace-char"; char: string; count: number }>
  | Readonly<{ kind: "toggle-case"; count: number }>
  | Readonly<{ kind: "join-lines"; count: number }>
  | Readonly<{ kind: "paste"; placement: "after" | "before"; count: number; register: string }>;

export type VimPendingExecution =
  | Readonly<{
      kind: "command";
      action: VimAction;
      command: VimRepeatableCommand;
      entersInsert: boolean;
      recordsChange: boolean;
      insertedText?: string;
    }>
  | Readonly<{
      kind: "mode";
      action: Extract<VimAction, { type: "enter-visual" }>;
      targetMode: "visual" | "visual-line";
      fallbackMode: "normal" | "visual" | "visual-line";
    }>;

export type VimExecutionOutcome = Readonly<{
  /** True when the host resolved and applied the emitted action; false when no range matched or the edit was aborted. */
  applied: boolean;
  /** Exact number of lines covered by a visual-line operation when measured by the host (e.g., after V + G or V99j). */
  visualLineCount?: number;
  /** Exact number of graphemes covered by a characterwise visual operation when measured by the host (e.g., after v + f) or v + iw). */
  visualCharCount?: number;
  /** Optional text inserted when confirming an insert-entering edit. */
  insertedText?: string;
}>;

export type VimRepeatableChange = Readonly<{
  command: VimRepeatableCommand;
  insertedText?: string;
}>;

export type VimState = Readonly<{
  mode: VimMode;
  count?: number;
  operator?: VimOperator;
  operatorCount?: number;
  pendingPrefix?: VimPendingPrefix;
  pendingRegister?: string;
  visualSpan?: VimVisualSpan;
  pendingExecution?: VimPendingExecution;
  lastFind?: VimFindCharMotion;
  lastChange?: VimRepeatableChange;
  activeInsertEntry?: VimRepeatableCommand;
  awaitingInsertTextCommit?: boolean;
}>;

export type VimStepResult = Readonly<{
  state: VimState;
  handled: boolean;
  actions: readonly VimAction[];
}>;
