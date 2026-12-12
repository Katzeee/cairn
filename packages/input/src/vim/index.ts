// Purpose: Exposes the public @cairn/input/vim pure Vim modal engine, text-motion resolvers, typed registers, and controller.

export { VimController, type VimControllerOptions, type VimHandleResult } from "./controller.js";
export { commitVimInsertText, createVimState, forceVimMode, resetVimPending, stepVim } from "./engine.js";
export {
  BLACK_HOLE_REGISTER,
  createVimRegisters,
  DEFAULT_VIM_REGISTER,
  isValidRegisterName,
  readVimRegister,
  writeVimRegister,
  YANK_REGISTER,
} from "./registers.js";
export {
  clampNormalOffset,
  resolveTextMotion,
  resolveTextObject,
  type TextMotionResult,
  type TextRange,
} from "./text-motions.js";
export type {
  VimAction,
  VimFindCharMotion,
  VimFoldAction,
  VimInputContext,
  VimInsertPlacement,
  VimMode,
  VimOperator,
  VimPendingPrefix,
  VimRegionDirection,
  VimRegisterEntry,
  VimRegisterStore,
  VimRepeatableChange,
  VimSimpleTextMotion,
  VimState,
  VimStepResult,
  VimTextBoundaryHint,
  VimTextMotion,
  VimTextObject,
  VimTextObjectTarget,
  VimTextOperator,
} from "./types.js";
