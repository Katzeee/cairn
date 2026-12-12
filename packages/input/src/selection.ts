// Purpose: Implements pure, framework-agnostic state transitions for cursor, exclusive text/item selection, and transient context anchors.

import type {
  CursorLocation,
  ItemsSelectionState,
  SelectionDirection,
  SurfaceSelectionState,
} from "./types.js";

export const EMPTY_SELECTION_STATE: Readonly<{ kind: "none" }> = { kind: "none" };

export const EMPTY_SURFACE_STATE: SurfaceSelectionState = {
  selection: EMPTY_SELECTION_STATE,
};

export function hasItemSelection(state: SurfaceSelectionState): boolean {
  return state.selection.kind === "items" && state.selection.keys.size > 0;
}

export function selectedItemKeys(state: SurfaceSelectionState): ReadonlySet<string> {
  return state.selection.kind === "items" ? state.selection.keys : EMPTY_KEYS;
}

const EMPTY_KEYS: ReadonlySet<string> = new Set<string>();

export function isItemExplicitlySelected(state: SurfaceSelectionState, key: string): boolean {
  return state.selection.kind === "items" && state.selection.keys.has(key);
}

export function setCursor(state: SurfaceSelectionState, cursor: CursorLocation | undefined): SurfaceSelectionState {
  if (state.cursor?.itemKey === cursor?.itemKey && state.cursor?.slot === cursor?.slot) {
    return state;
  }
  return { ...state, cursor };
}

/** Updates the transient menu anchor without disturbing cursor or batch selection. */
export function setContextAnchor(state: SurfaceSelectionState, itemKey: string | undefined): SurfaceSelectionState {
  if (state.contextAnchor === itemKey) {
    return state;
  }
  return { ...state, contextAnchor: itemKey };
}

export function clearSelection(state: SurfaceSelectionState): SurfaceSelectionState {
  if (state.selection.kind === "none") {
    return state;
  }
  return { ...state, selection: EMPTY_SELECTION_STATE };
}

export function setTextSelection(
  state: SurfaceSelectionState,
  itemKey: string,
  from: number,
  to: number,
  slot?: string,
): SurfaceSelectionState {
  return {
    ...state,
    cursor: { itemKey, slot },
    selection: from === to ? EMPTY_SELECTION_STATE : { kind: "text", itemKey, slot, from, to },
  };
}

export function selectSingleItem(state: SurfaceSelectionState, itemKey: string): SurfaceSelectionState {
  return {
    ...state,
    cursor: { itemKey },
    selection: {
      kind: "items",
      keys: new Set([itemKey]),
      anchorKey: itemKey,
      focusKey: itemKey,
      direction: "forward",
    },
  };
}

export function setItemSelection(
  state: SurfaceSelectionState,
  keys: readonly string[],
  direction: SelectionDirection = "forward",
  anchorKey?: string,
  focusKey?: string,
): SurfaceSelectionState {
  if (keys.length === 0) {
    return clearSelection(state);
  }
  const unique = new Set(keys);
  const resolvedAnchor = anchorKey !== undefined && unique.has(anchorKey) ? anchorKey : keys[0];
  const resolvedFocus = focusKey !== undefined && unique.has(focusKey) ? focusKey : keys.at(-1);
  return {
    ...state,
    cursor: resolvedFocus === undefined ? state.cursor : { itemKey: resolvedFocus },
    selection: {
      kind: "items",
      keys: unique,
      anchorKey: resolvedAnchor,
      focusKey: resolvedFocus,
      direction,
    },
  };
}

export function toggleItemSelection(state: SurfaceSelectionState, itemKey: string): SurfaceSelectionState {
  const existing: ItemsSelectionState | undefined = state.selection.kind === "items" ? state.selection : undefined;
  const next = new Set(existing?.keys);
  if (next.has(itemKey)) {
    next.delete(itemKey);
    if (next.size === 0) {
      return { ...state, cursor: { itemKey }, selection: EMPTY_SELECTION_STATE };
    }
    const last = [...next].at(-1);
    return {
      ...state,
      cursor: { itemKey },
      selection: {
        kind: "items",
        keys: next,
        anchorKey: existing?.anchorKey === itemKey ? last : existing?.anchorKey,
        focusKey: existing?.focusKey === itemKey ? last : existing?.focusKey,
        direction: existing?.direction ?? "forward",
      },
    };
  }
  next.add(itemKey);
  return {
    ...state,
    cursor: { itemKey },
    selection: {
      kind: "items",
      keys: next,
      anchorKey: existing?.anchorKey ?? itemKey,
      focusKey: itemKey,
      direction: existing?.direction ?? "forward",
    },
  };
}

export function selectItemRange(
  state: SurfaceSelectionState,
  orderedKeys: readonly string[],
  anchorKey: string,
  targetKey: string,
): SurfaceSelectionState {
  const anchorIndex = orderedKeys.indexOf(anchorKey);
  const targetIndex = orderedKeys.indexOf(targetKey);
  if (anchorIndex < 0 || targetIndex < 0) {
    return targetIndex >= 0 ? selectSingleItem(state, targetKey) : clearSelection(state);
  }
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  const keys = new Set<string>();
  for (let i = start; i <= end; i++) {
    keys.add(orderedKeys[i]!);
  }
  return {
    ...state,
    cursor: { itemKey: targetKey },
    selection: {
      kind: "items",
      keys,
      anchorKey,
      focusKey: targetKey,
      direction: targetIndex >= anchorIndex ? "forward" : "backward",
    },
  };
}

export type StepSelectionOptions = Readonly<{
  /** When true (matches reference Shift+Arrow entry), the first step from an empty selection selects only the anchor item. */
  selectCurrentFirst?: boolean;
}>;

export function stepItemSelection(
  state: SurfaceSelectionState,
  orderedKeys: readonly string[],
  fallbackKey: string,
  direction: "up" | "down",
  options: StepSelectionOptions = {},
): SurfaceSelectionState {
  if (orderedKeys.length === 0) {
    return clearSelection(state);
  }
  const delta = direction === "down" ? 1 : -1;
  if (!hasItemSelection(state)) {
    const startIndex = orderedKeys.indexOf(fallbackKey);
    if (startIndex < 0) {
      return clearSelection(state);
    }
    if (options.selectCurrentFirst === true) {
      return selectSingleItem(state, orderedKeys[startIndex]!);
    }
    const nextIndex = Math.max(0, Math.min(orderedKeys.length - 1, startIndex + delta));
    return selectItemRange(state, orderedKeys, orderedKeys[startIndex]!, orderedKeys[nextIndex]!);
  }
  const existing = state.selection as ItemsSelectionState;
  const anchorKey = existing.anchorKey ?? fallbackKey;
  const focusKey = existing.focusKey ?? fallbackKey;
  const focusIndex = orderedKeys.indexOf(focusKey);
  if (focusIndex < 0) {
    return selectSingleItem(state, fallbackKey);
  }
  const nextIndex = Math.max(0, Math.min(orderedKeys.length - 1, focusIndex + delta));
  if (nextIndex === focusIndex && existing.anchorKey === anchorKey && existing.focusKey === focusKey) {
    return state;
  }
  return selectItemRange(state, orderedKeys, anchorKey, orderedKeys[nextIndex]!);
}

export function pruneSurfaceSelection(
  state: SurfaceSelectionState,
  liveOrderedKeys: readonly string[],
): SurfaceSelectionState {
  const live = new Set(liveOrderedKeys);
  const nextContextAnchor =
    state.contextAnchor !== undefined && live.has(state.contextAnchor) ? state.contextAnchor : undefined;
  let nextSelection = state.selection;
  if (state.selection.kind === "items") {
    let changed = false;
    const nextKeys = new Set<string>();
    for (const key of state.selection.keys) {
      if (live.has(key)) {
        nextKeys.add(key);
      } else {
        changed = true;
      }
    }
    if (changed) {
      if (nextKeys.size === 0) {
        nextSelection = EMPTY_SELECTION_STATE;
      } else {
        const remaining = liveOrderedKeys.filter((key) => nextKeys.has(key));
        nextSelection = {
          kind: "items",
          keys: nextKeys,
          anchorKey:
            state.selection.anchorKey !== undefined && nextKeys.has(state.selection.anchorKey)
              ? state.selection.anchorKey
              : remaining[0],
          focusKey:
            state.selection.focusKey !== undefined && nextKeys.has(state.selection.focusKey)
              ? state.selection.focusKey
              : remaining.at(-1),
          direction: state.selection.direction,
        };
      }
    }
  } else if (state.selection.kind === "text" && !live.has(state.selection.itemKey)) {
    nextSelection = EMPTY_SELECTION_STATE;
  }
  if (nextSelection === state.selection && nextContextAnchor === state.contextAnchor) {
    return state;
  }
  return { ...state, selection: nextSelection, contextAnchor: nextContextAnchor };
}
