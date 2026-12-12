// Purpose: Provides a framework-agnostic stateful VimController with subscribe support, execution confirmation, typed registers, and lifecycle resets.

import type { KeyEventLike } from "../types.js";
import {
  commitVimExecution,
  commitVimInsertText,
  createVimState,
  forceVimMode,
  resetVimPending,
  stepVim,
} from "./engine.js";
import { createVimRegisters, readVimRegister, writeVimRegister } from "./registers.js";
import type {
  VimAction,
  VimExecutionOutcome,
  VimInputContext,
  VimItemPayloadMerger,
  VimMode,
  VimRegisterEntry,
  VimRegisterStore,
  VimState,
} from "./types.js";

export type VimControllerOptions<TItemPayload = unknown> = Readonly<{
  enabled?: boolean;
  initialMode?: "normal" | "insert";
  mergeItemPayloads?: VimItemPayloadMerger<TItemPayload>;
}>;

export type VimHandleResult = Readonly<{
  handled: boolean;
  actions: readonly VimAction[];
}>;

export type VimActionExecutor = (action: VimAction) => boolean | VimExecutionOutcome | void;

/** Stateful Vim facade suitable for `useSyncExternalStore`, managing enablement, confirmation, registers, and lifecycle resets. */
export class VimController<TItemPayload = unknown> {
  #enabled: boolean;
  #state: VimState;
  #registers: VimRegisterStore<TItemPayload>;
  readonly #mergeItemPayloads?: VimItemPayloadMerger<TItemPayload>;
  readonly #listeners = new Set<() => void>();

  constructor(options: VimControllerOptions<TItemPayload> = {}) {
    this.#enabled = options.enabled ?? false;
    this.#state = createVimState(options.initialMode ?? "normal");
    this.#registers = createVimRegisters<TItemPayload>();
    this.#mergeItemPayloads = options.mergeItemPayloads;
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

  /**
   * Processes one key event. When `execute` is provided, each emitted action runs synchronously and
   * its boolean/`VimExecutionOutcome` result commits mode transitions and `.` repeat history atomically.
   */
  handleKeyDown(event: KeyEventLike, context: VimInputContext, execute?: VimActionExecutor): VimHandleResult {
    if (!this.#enabled) {
      return { handled: false, actions: [] };
    }
    const prevState = this.#state;
    const result = stepVim(this.#state, event, context);
    this.#state = result.state;
    if (execute !== undefined && result.actions.length > 0) {
      for (const action of result.actions) {
        const execResult = execute(action);
        if (this.#state.pendingExecution !== undefined) {
          const outcome: VimExecutionOutcome =
            typeof execResult === "boolean"
              ? { applied: execResult }
              : execResult === undefined
                ? { applied: true }
                : execResult;
          this.#state = commitVimExecution(this.#state, outcome);
        }
      }
    }
    if (this.#state !== prevState) {
      this.#emit();
    }
    return { handled: result.handled, actions: result.actions };
  }

  commitExecution(outcome: VimExecutionOutcome): void {
    const next = commitVimExecution(this.#state, outcome);
    if (next !== this.#state) {
      this.#state = next;
      this.#emit();
    }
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

  /** Clears pending operators/counts when a modal overlay (Search / Command Line) opens without corrupting Insert mode. */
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
    const next = writeVimRegister(this.#registers, register, entry, source, this.#mergeItemPayloads);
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
