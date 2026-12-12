// Purpose: Declares framework-agnostic focus scope, key chord, spatial navigation, and three-state selection contracts.

export type NavDirection = "up" | "down" | "left" | "right" | "first" | "last";

export type KeyPlatform = "mac" | "other";

export type KeyChord = Readonly<{
  key: string;
  code?: string;
  mod?: boolean;
  alt?: boolean;
  shift?: boolean;
  ctrl?: boolean;
  meta?: boolean;
}>;

export type KeyEventLike = Readonly<{
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
  defaultPrevented?: boolean;
}>;

export type CursorLocation = Readonly<{
  itemKey: string;
  slot?: string;
}>;

export type SelectionDirection = "forward" | "backward";

export type TextSelectionState = Readonly<{
  kind: "text";
  itemKey: string;
  slot?: string;
  from: number;
  to: number;
}>;

export type ItemsSelectionState = Readonly<{
  kind: "items";
  keys: ReadonlySet<string>;
  anchorKey?: string;
  focusKey?: string;
  direction: SelectionDirection;
}>;

export type SelectionState = Readonly<{ kind: "none" }> | TextSelectionState | ItemsSelectionState;

/** Orthogonal three-state surface model separating navigation cursor, exclusive selection, and transient menu anchor. */
export type SurfaceSelectionState = Readonly<{
  cursor?: CursorLocation;
  selection: SelectionState;
  contextAnchor?: string;
}>;

export type SpatialNavigable = Readonly<{
  move: (from: CursorLocation, direction: NavDirection) => CursorLocation | undefined;
}>;

export type TextBoundary = "up" | "down" | "start" | "end";

export type TextEditable = Readonly<{
  atBoundary: (boundary: TextBoundary) => boolean;
  isSelectionEmpty: () => boolean;
  isAllSelected: () => boolean;
  isEmpty: () => boolean;
}>;

export function isComposingEvent(event: KeyEventLike): boolean {
  return event.isComposing === true || event.keyCode === 229;
}
