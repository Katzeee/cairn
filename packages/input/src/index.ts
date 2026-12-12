// Purpose: Exposes the public @cairn/input contracts, key sequence matcher, selection state machine, and Focus Scope Stack.

export { KeySequenceMatcher, matchesKeyChord, type KeySequenceBinding, type SequenceMatchResult } from "./keymap.js";
export {
  FocusScopeRegistry,
  type FocusScope,
  type ScopeDispatchContext,
  type ScopeLayer,
} from "./scope-stack.js";
export {
  clearSelection,
  EMPTY_SELECTION_STATE,
  EMPTY_SURFACE_STATE,
  hasItemSelection,
  isItemExplicitlySelected,
  pruneSurfaceSelection,
  selectedItemKeys,
  selectItemRange,
  selectSingleItem,
  setContextAnchor,
  setCursor,
  setItemSelection,
  setTextSelection,
  stepItemSelection,
  toggleItemSelection,
  type StepSelectionOptions,
} from "./selection.js";
export {
  isComposingEvent,
  type CursorLocation,
  type ItemsSelectionState,
  type KeyChord,
  type KeyEventLike,
  type KeyPlatform,
  type NavDirection,
  type SelectionDirection,
  type SelectionState,
  type SpatialNavigable,
  type SurfaceSelectionState,
  type TextBoundary,
  type TextEditable,
  type TextSelectionState,
} from "./types.js";
