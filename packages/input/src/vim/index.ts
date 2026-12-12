// Purpose: Exposes the public @cairn/input/vim pure Vim modal engine, execution confirmation, text-motion resolvers, typed registers, and controller.

export {
  VimController,
  type VimActionExecutor,
  type VimControllerOptions,
  type VimHandleResult,
} from "./controller.js";
export {
  commitVimExecution,
  commitVimInsertText,
  createVimState,
  forceVimMode,
  resetVimPending,
  stepVim,
} from "./engine.js";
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
  VimExecutionOutcome,
  VimFindCharMotion,
  VimFoldAction,
  VimInputContext,
  VimInsertPlacement,
  VimItemMotion,
  VimItemPayloadMerger,
  VimItemTarget,
  VimMode,
  VimOperator,
  VimPendingExecution,
  VimPendingPrefix,
  VimRegionDirection,
  VimRegisterEntry,
  VimRegisterStore,
  VimRepeatableChange,
  VimRepeatableCommand,
  VimSimpleTextMotion,
  VimState,
  VimStepResult,
  VimTextBoundaryHint,
  VimTextMotion,
  VimTextObject,
  VimTextObjectTarget,
  VimTextOperator,
  VimVisualSpan,
} from "./types.js";
