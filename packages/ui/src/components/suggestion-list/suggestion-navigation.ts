// Purpose: Pure keyboard routing, active-item fallback, and viewport scroll math shared by suggestion lists, pickers, and command palettes.

export type SuggestionAction =
  | "accept"
  | "dismiss"
  | "next"
  | "previous"
  | "nextPage"
  | "previousPage"
  | "first"
  | "last";

export type SuggestionKeyBinding = Readonly<{
  action: SuggestionAction | null;
  key: string;
  alt?: boolean;
  control?: boolean;
  meta?: boolean;
  shift?: boolean;
}>;

export type SuggestionModifiers = Readonly<{
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}>;

export type SuggestionKeyboardEvent = SuggestionModifiers &
  Readonly<{
    key: string;
    isComposing: boolean;
  }>;

export type SuggestionCandidate = Readonly<{ id: string; disabled?: boolean }>;

export type SuggestionSelection = Readonly<{ sessionKey: string | null; id: string | null }>;

const NO_SUGGESTION_MODIFIERS: SuggestionModifiers = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
};

/** Extracts a plain modifier snapshot from a keyboard or pointer event. */
export function suggestionModifiers(event?: Partial<SuggestionModifiers>): SuggestionModifiers {
  return event === undefined
    ? NO_SUGGESTION_MODIFIERS
    : {
        altKey: Boolean(event.altKey),
        ctrlKey: Boolean(event.ctrlKey),
        metaKey: Boolean(event.metaKey),
        shiftKey: Boolean(event.shiftKey),
      };
}

export const defaultSuggestionKeyBindings: readonly SuggestionKeyBinding[] = [
  { key: "ArrowDown", action: "next" },
  { key: "ArrowUp", action: "previous" },
  { key: "PageDown", action: "nextPage" },
  { key: "PageUp", action: "previousPage" },
  { key: "Tab", action: "accept" },
  { key: "Enter", action: "accept" },
  { key: "Escape", action: "dismiss" },
];

/** Registered chords take precedence, including null bindings that return a key to the editor. */
export function suggestionAction(
  event: SuggestionKeyboardEvent,
  bindings: readonly SuggestionKeyBinding[] = [],
): SuggestionAction | null {
  if (event.isComposing) {
    return null;
  }
  return (
    [...bindings, ...defaultSuggestionKeyBindings].find(
      (binding) =>
        binding.key.toLowerCase() === event.key.toLowerCase() &&
        (binding.alt ?? false) === event.altKey &&
        (binding.control ?? false) === event.ctrlKey &&
        (binding.meta ?? false) === event.metaKey &&
        (binding.shift ?? false) === event.shiftKey,
    )?.action ?? null
  );
}

export function activeSuggestionId(
  items: readonly SuggestionCandidate[],
  preferredId: string | null,
  defaultId: string | null = null,
): string | null {
  const enabled = items.filter((item) => !item.disabled);
  if (preferredId !== null && enabled.some((item) => item.id === preferredId)) {
    return preferredId;
  }
  if (defaultId !== null && enabled.some((item) => item.id === defaultId)) {
    return defaultId;
  }
  return enabled[0]?.id ?? null;
}

/** Resolves the active item while keeping explicit user selection separate from the default highlight. */
export function resolveSuggestionSelection(
  selection: SuggestionSelection,
  sessionKey: string | null,
  items: readonly SuggestionCandidate[],
  defaultId: string | null = null,
): Readonly<{ activeId: string | null; nextSelection: SuggestionSelection }> {
  const explicitId = selection.sessionKey === sessionKey ? selection.id : null;
  const activeId = activeSuggestionId(items, explicitId, defaultId);
  const retainedId = explicitId !== null && explicitId === activeId ? explicitId : null;
  const nextSelection =
    selection.sessionKey === sessionKey && selection.id === retainedId
      ? selection
      : { sessionKey, id: retainedId };
  return { activeId, nextSelection };
}

/** Records an explicit user selection when the session is open and `id` is an enabled item. */
export function selectSuggestion(
  selection: SuggestionSelection,
  sessionKey: string | null,
  items: readonly SuggestionCandidate[],
  id: string,
): SuggestionSelection {
  if (
    sessionKey === null ||
    (selection.sessionKey === sessionKey && selection.id === id) ||
    !items.some((candidate) => candidate.id === id && !candidate.disabled)
  ) {
    return selection;
  }
  return { sessionKey, id };
}

export function stepSuggestionId(
  items: readonly SuggestionCandidate[],
  currentId: string | null,
  direction: -1 | 1,
): string | null {
  const enabled = items.filter((item) => !item.disabled);
  if (enabled.length === 0) {
    return null;
  }
  const index = enabled.findIndex((item) => item.id === currentId);
  if (index === -1) {
    return (direction === 1 ? enabled[0] : enabled[enabled.length - 1])!.id;
  }
  return enabled[(index + direction + enabled.length) % enabled.length]!.id;
}

export function edgeSuggestionId(
  items: readonly SuggestionCandidate[],
  edge: "first" | "last",
): string | null {
  const enabled = items.filter((item) => !item.disabled);
  if (enabled.length === 0) {
    return null;
  }
  return (edge === "first" ? enabled[0] : enabled[enabled.length - 1])!.id;
}

export type SuggestionRowGeometry = Readonly<{ id: string; top: number; height: number }>;

/** Page movement follows the measured viewport and row heights, including multiline suggestions. */
export function pageSuggestionId(
  rows: readonly SuggestionRowGeometry[],
  currentId: string,
  viewportHeight: number,
  direction: -1 | 1,
): string {
  const index = rows.findIndex((row) => row.id === currentId);
  const current = rows[index];
  if (current === undefined || rows.length === 0) {
    return currentId;
  }
  const destination = current.top + Math.max(current.height, viewportHeight) * direction;
  const candidates = rows.filter((_row, candidateIndex) =>
    direction === 1 ? candidateIndex > index : candidateIndex < index,
  );
  return (
    candidates.reduce<SuggestionRowGeometry | undefined>(
      (nearest, row) =>
        nearest === undefined || Math.abs(row.top - destination) < Math.abs(nearest.top - destination) ? row : nearest,
      undefined,
    )?.id ?? currentId
  );
}

export function revealSuggestionScrollTop(
  scrollTop: number,
  viewportHeight: number,
  row: SuggestionRowGeometry,
): number {
  if (row.top < scrollTop || row.height > viewportHeight) {
    return Math.max(0, row.top);
  }
  return row.top + row.height > scrollTop + viewportHeight
    ? Math.max(0, row.top + row.height - viewportHeight)
    : scrollTop;
}
