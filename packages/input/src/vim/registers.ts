// Purpose: Implements pure, payload-typed Vim registers supporting unnamed, yank, named, append (text and item payloads), and black-hole registers.

import type { VimItemPayloadMerger, VimRegisterEntry, VimRegisterStore } from "./types.js";

export const DEFAULT_VIM_REGISTER = '"';
export const BLACK_HOLE_REGISTER = "_";
export const YANK_REGISTER = "0";

export function createVimRegisters<TItemPayload = unknown>(): VimRegisterStore<TItemPayload> {
  return { named: {} };
}

export function isValidRegisterName(key: string): boolean {
  return (
    key === DEFAULT_VIM_REGISTER ||
    key === BLACK_HOLE_REGISTER ||
    key === YANK_REGISTER ||
    /^[a-zA-Z]$/u.test(key)
  );
}

/** Writes a typed entry (`text` or `items`) to the requested register following Vim unnamed/yank/append/black-hole semantics. */
export function writeVimRegister<TItemPayload>(
  store: VimRegisterStore<TItemPayload>,
  register: string,
  entry: VimRegisterEntry<TItemPayload>,
  source: "yank" | "delete" | "change",
  mergeItems?: VimItemPayloadMerger<TItemPayload>,
): VimRegisterStore<TItemPayload> {
  if (register === BLACK_HOLE_REGISTER) {
    return store;
  }

  let nextNamed = store.named;
  let storedEntry = entry;

  if (/^[A-Z]$/u.test(register)) {
    const slot = register.toLowerCase();
    const existing = store.named[slot];
    if (existing?.kind === "text" && entry.kind === "text") {
      storedEntry = {
        kind: "text",
        text: existing.text + entry.text,
        linewise: existing.linewise === true || entry.linewise === true,
      };
    } else if (existing?.kind === "items" && entry.kind === "items") {
      if (mergeItems !== undefined) {
        storedEntry = { kind: "items", payload: mergeItems(existing.payload, entry.payload) };
      } else if (Array.isArray(existing.payload) && Array.isArray(entry.payload)) {
        storedEntry = { kind: "items", payload: [...existing.payload, ...entry.payload] as TItemPayload };
      }
    }
    nextNamed = { ...store.named, [slot]: storedEntry };
  } else if (/^[a-z]$/u.test(register)) {
    nextNamed = { ...store.named, [register]: entry };
  }

  const nextYank =
    source === "yank" && (register === DEFAULT_VIM_REGISTER || register === YANK_REGISTER)
      ? storedEntry
      : store.yank;

  return {
    unnamed: storedEntry,
    yank: nextYank,
    named: nextNamed,
  };
}

/** Reads a typed register entry (`""` default, `"0` yank, `"a`–`"z` / `"A`–`"Z` named, `"_` always undefined). */
export function readVimRegister<TItemPayload>(
  store: VimRegisterStore<TItemPayload>,
  register: string = DEFAULT_VIM_REGISTER,
): VimRegisterEntry<TItemPayload> | undefined {
  if (register === BLACK_HOLE_REGISTER) {
    return undefined;
  }
  if (register === DEFAULT_VIM_REGISTER || register === "") {
    return store.unnamed;
  }
  if (register === YANK_REGISTER) {
    return store.yank;
  }
  if (/^[a-zA-Z]$/u.test(register)) {
    return store.named[register.toLowerCase()];
  }
  return undefined;
}
