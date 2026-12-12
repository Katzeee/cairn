// Purpose: Provides a framework-agnostic stateful VimController with subscribe support, typed registers, and region/overlay/blur lifecycle resets.

import type { KeyEventLike } from "../types.js";
import { commitVimInsertText, createVimState, forceVimMode, resetVimPending, stepVim } from "./engine.js";
import { createVimRegisters, readVimRegister, writeVimRegister } from "./registers.js";
import type {
  VimAction,
  VimInputContext,
  VimMode,
  VimRegisterEntry,
  VimRegisterStore,
  VimState,
} from "./types.js";

export type VimControllerOptions = Readonly<{
  enabled?: boolean;
  initialMode?: "normal" | "insert";
}>;

export type VimHandleResult = Readonly<{
  handled: boolean;
  actions: readonly VimAction[];
}>;

/** Stateful Vim facade suitable for `useSyncExternalStore`, managing enablement, registers, and lifecycle resets. */
export class VimController<TItemPayload = unknown> {
  #enabled: boolean;
  #state: VimState;
  #registers: VimRegisterStore<TItemPayload>;
  readonly #listeners = new Set<() => void>();

  constructor(options: VimControllerOptions = {}) {
    this.#enabled = options.enabled ?? false;
    this.#state = createVimState(options.initialMode ?? "normal");
    this.#registers = createVimRegisters<TItemPayload>();
  }

  get enabled(): boolean {
    return this.#enabled;
  }

  setEnabled(enabled: boolean): void {
    if (this.#enabled === enabled) {
      return;
    }
    this.#enabled = enabled;
    this.#state = createVimState("normal");
    this.#emit();
  }

  getState(): VimState {
    return this.#state;
  }

  getMode(): VimMode {
    return this.#state.mode;
  }

  getRegisters(): VimRegisterStore<TItemPayload> {
    return this.#registers;
  }

  handleKeyDown(event: KeyEventLike, context: VimInputContext): VimHandleResult {
    if (!this.#enabled) {
      return { handled: false, actions: [] };
    }
    const result = stepVim(this.#state, event, context);
    if (result.state !== this.#state) {
      this.#state = result.state;
      this.#emit();
    }
    return { handled: result.handled, actions: result.actions };
  }

  commitInsertText(insertedText: string): void {
    const next = commitVimInsertText(this.#state, insertedText);
    if (next !== this.#state) {
      this.#state = next;
      this.#emit();
    }
  }

  forceMode(mode: "normal" | "insert" | "visual" | "visual-line"): void {
    const next = forceVimMode(this.#state, mode);
    if (next !== this.#state) {
      this.#state = next;
      this.#emit();
    }
  }

  resetPending(options?: Readonly<{ exitToNormal?: boolean }>): void {
    const next = resetVimPending(this.#state, options);
    if (next !== this.#state) {
      this.#state = next;
      this.#emit();
    }
  }

  /** Resets pending state and returns to Normal when focus crosses between workspace regions (e.g. Main <-> Sidebar). */
  onRegionChange(): void {
    this.resetPending({ exitToNormal: true });
  }

  /** Clears pending operators/counts when a modal overlay (Search / Command Line) opens without forcing mode corruption. */
  onOverlayOpen(): void {
    this.resetPending({ exitToNormal: false });
  }

  /** Clears pending operators/counts when the window loses focus. */
  onBlur(): void {
    this.resetPending({ exitToNormal: false });
  }

  writeRegister(
    register: string,
    entry: VimRegisterEntry<TItemPayload>,
    source: "yank" | "delete" | "change",
  ): void {
    const next = writeVimRegister(this.#registers, register, entry, source);
    if (next !== this.#registers) {
      this.#registers = next;
      this.#emit();
    }
  }

  readRegister(register?: string): VimRegisterEntry<TItemPayload> | undefined {
    return readVimRegister(this.#registers, register);
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #emit(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
