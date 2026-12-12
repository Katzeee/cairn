// Purpose: Matches single-chord and multi-chord key sequences with platform-aware modifier resolution.

import type { KeyChord, KeyEventLike, KeyPlatform } from "./types.js";

export type KeySequenceBinding<TAction> = Readonly<{
  sequence: readonly KeyChord[];
  action: TAction;
}>;

export type SequenceMatchResult<TAction> =
  | Readonly<{ status: "matched"; action: TAction }>
  | Readonly<{ status: "pending"; buffer: readonly KeyEventLike[] }>
  | Readonly<{ status: "none" }>;

export function matchesKeyChord(event: KeyEventLike, chord: KeyChord, platform: KeyPlatform): boolean {
  const expectedCtrl = chord.ctrl ?? (chord.mod === true && platform === "other");
  const expectedMeta = chord.meta ?? (chord.mod === true && platform === "mac");
  const expectedAlt = chord.alt ?? false;
  const expectedShift = chord.shift ?? false;
  if (
    event.ctrlKey !== expectedCtrl ||
    event.metaKey !== expectedMeta ||
    event.altKey !== expectedAlt ||
    event.shiftKey !== expectedShift
  ) {
    return false;
  }
  const keyMatches =
    event.key.length === 1 ? event.key.toLowerCase() === chord.key.toLowerCase() : event.key === chord.key;
  return keyMatches || (chord.code !== undefined && event.code === chord.code);
}

/** Stateful multi-key sequence matcher supporting single-chord shortcuts and prefix-buffered sequences. */
export class KeySequenceMatcher<TAction> {
  #buffer: KeyEventLike[] = [];

  get pendingCount(): number {
    return this.#buffer.length;
  }

  reset(): void {
    this.#buffer = [];
  }

  feed(
    event: KeyEventLike,
    bindings: readonly KeySequenceBinding<TAction>[],
    platform: KeyPlatform,
  ): SequenceMatchResult<TAction> {
    const attempt = [...this.#buffer, event];
    const resolved = matchSequence(attempt, bindings, platform);
    if (resolved.status === "matched") {
      this.#buffer = [];
      return resolved;
    }
    if (resolved.status === "pending") {
      this.#buffer = attempt;
      return { status: "pending", buffer: attempt };
    }
    if (this.#buffer.length > 0) {
      this.#buffer = [];
      const fresh = matchSequence([event], bindings, platform);
      if (fresh.status === "pending") {
        this.#buffer = [event];
      }
      return fresh;
    }
    return { status: "none" };
  }
}

function matchSequence<TAction>(
  events: readonly KeyEventLike[],
  bindings: readonly KeySequenceBinding<TAction>[],
  platform: KeyPlatform,
): SequenceMatchResult<TAction> {
  let hasPrefix = false;
  for (const binding of bindings) {
    const seq = binding.sequence;
    if (seq.length < events.length) {
      continue;
    }
    let prefixMatches = true;
    for (let i = 0; i < events.length; i++) {
      if (!matchesKeyChord(events[i]!, seq[i]!, platform)) {
        prefixMatches = false;
        break;
      }
    }
    if (!prefixMatches) {
      continue;
    }
    if (seq.length === events.length) {
      return { status: "matched", action: binding.action };
    }
    hasPrefix = true;
  }
  return hasPrefix ? { status: "pending", buffer: events } : { status: "none" };
}
