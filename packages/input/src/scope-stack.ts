// Purpose: Manages a hierarchical Focus Scope Stack and unified innermost-to-outermost keyboard and spatial-navigation dispatcher.

import {
  isComposingEvent,
  type CursorLocation,
  type KeyEventLike,
  type NavDirection,
  type SpatialNavigable,
} from "./types.js";

export type ScopeLayer = "surface" | "overlay";

export type ScopeDispatchContext<TData> = Readonly<{
  scope: FocusScope<TData>;
  activePath: readonly FocusScope<TData>[];
}>;

export type FocusScope<TData = unknown> = Readonly<{
  id: string;
  parentId?: string;
  layer?: ScopeLayer;
  /** Higher order overlays dispatch before lower order overlays. */
  order?: number;
  navigate?: SpatialNavigable;
  onKeyDown?: (event: KeyEventLike, context: ScopeDispatchContext<TData>) => boolean;
  /** Handles spatial navigation bubbled from a descendant scope that hit its local boundary. */
  onChildNavigate?: (direction: NavDirection, childScopeId: string, origin?: CursorLocation) => boolean;
  /** Handles range-selection expansion bubbled from a descendant scope that hit its local boundary. */
  onChildExpandSelection?: (direction: "up" | "down", childScopeId: string, origin?: CursorLocation) => boolean;
  /** Invoked when another non-ancestor, non-descendant surface becomes active. */
  onDeactivate?: (nextActiveId: string | undefined) => void;
  data?: TData;
}>;

/**
 * Maintains registered UI focus scopes, resolves the active overlay + surface dispatch chain,
 * and routes keyboard events and spatial boundary crossings without DOM heuristics.
 */
export class FocusScopeRegistry<TData = unknown> {
  readonly #scopes = new Map<string, FocusScope<TData>>();
  readonly #listeners = new Set<() => void>();
  #activeId: string | undefined;

  register(scope: FocusScope<TData>): () => void {
    this.#scopes.set(scope.id, scope);
    this.#emit();
    return () => {
      if (this.#scopes.get(scope.id) === scope) {
        this.#scopes.delete(scope.id);
        if (this.#activeId === scope.id) {
          this.#activeId = scope.parentId !== undefined && this.#scopes.has(scope.parentId) ? scope.parentId : undefined;
        }
        this.#emit();
      }
    };
  }

  get(scopeId: string): FocusScope<TData> | undefined {
    return this.#scopes.get(scopeId);
  }

  /** Returns all direct child scopes registered under `parentId`. */
  getChildren(parentId: string): readonly FocusScope<TData>[] {
    const children: FocusScope<TData>[] = [];
    for (const scope of this.#scopes.values()) {
      if (scope.parentId === parentId) {
        children.push(scope);
      }
    }
    return children;
  }

  getActiveId(): string | undefined {
    return this.#activeId;
  }

  getActiveScope(): FocusScope<TData> | undefined {
    return this.#activeId === undefined ? undefined : this.#scopes.get(this.#activeId);
  }

  /** Activates `scopeId`, notifying previously active scopes that are no longer on the active branch. */
  activate(scopeId: string): void {
    if (!this.#scopes.has(scopeId) || this.#activeId === scopeId) {
      return;
    }
    const previousBranch = this.#surfaceChainFrom(this.#activeId);
    const nextBranch = this.#surfaceChainFrom(scopeId);
    const nextIds = new Set(nextBranch.map((scope) => scope.id));
    this.#activeId = scopeId;
    for (const previous of previousBranch) {
      if (!nextIds.has(previous.id)) {
        previous.onDeactivate?.(scopeId);
      }
    }
    this.#emit();
  }

  deactivate(scopeId: string): void {
    if (this.#activeId !== scopeId) {
      return;
    }
    const scope = this.#scopes.get(scopeId);
    const fallback = scope?.parentId !== undefined && this.#scopes.has(scope.parentId) ? scope.parentId : undefined;
    this.#activeId = fallback;
    scope?.onDeactivate?.(fallback);
    this.#emit();
  }

  /** Returns active overlays (highest priority first) followed by the active surface chain (innermost to root). */
  getActivePath(): readonly FocusScope<TData>[] {
    const overlays: FocusScope<TData>[] = [];
    for (const scope of this.#scopes.values()) {
      if (scope.layer === "overlay") {
        overlays.push(scope);
      }
    }
    overlays.sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
    const surfaceChain = this.#surfaceChainFrom(this.#activeId);
    const seen = new Set(overlays.map((scope) => scope.id));
    const path: FocusScope<TData>[] = [...overlays];
    for (const scope of surfaceChain) {
      if (!seen.has(scope.id)) {
        seen.add(scope.id);
        path.push(scope);
      }
    }
    return path;
  }

  /** Single keyboard dispatch entry: guards IME composition and bubbles innermost-to-outermost. */
  dispatchKeyDown(event: KeyEventLike): boolean {
    if (event.defaultPrevented === true || isComposingEvent(event)) {
      return false;
    }
    const activePath = this.getActivePath();
    for (const scope of activePath) {
      if (scope.onKeyDown?.(event, { scope, activePath }) === true) {
        return true;
      }
    }
    return false;
  }

  /** Bubbles a boundary navigation request from a child scope up its ancestor chain until handled. */
  dispatchChildNavigate(fromScopeId: string, direction: NavDirection, origin?: CursorLocation): boolean {
    const visited = new Set<string>([fromScopeId]);
    let childId = fromScopeId;
    let current = this.#scopes.get(fromScopeId);
    while (current?.parentId !== undefined) {
      const parentId = current.parentId;
      if (visited.has(parentId)) {
        break;
      }
      visited.add(parentId);
      const parent = this.#scopes.get(parentId);
      if (parent === undefined) {
        break;
      }
      if (parent.onChildNavigate?.(direction, childId, origin) === true) {
        return true;
      }
      childId = parentId;
      current = parent;
    }
    return false;
  }

  /** Bubbles a boundary selection-expansion request from a child scope up its ancestor chain until handled. */
  dispatchChildExpandSelection(fromScopeId: string, direction: "up" | "down", origin?: CursorLocation): boolean {
    const visited = new Set<string>([fromScopeId]);
    let childId = fromScopeId;
    let current = this.#scopes.get(fromScopeId);
    while (current?.parentId !== undefined) {
      const parentId = current.parentId;
      if (visited.has(parentId)) {
        break;
      }
      visited.add(parentId);
      const parent = this.#scopes.get(parentId);
      if (parent === undefined) {
        break;
      }
      if (parent.onChildExpandSelection?.(direction, childId, origin) === true) {
        return true;
      }
      childId = parentId;
      current = parent;
    }
    return false;
  }

  /** Walks from the active scope (or given scope) upward to find the first registered payload matching `predicate`. */
  findInActivePath<TResult>(
    predicate: (scope: FocusScope<TData>) => TResult | undefined,
    startScopeId?: string,
  ): TResult | undefined {
    const chain = startScopeId === undefined ? this.getActivePath() : this.#surfaceChainFrom(startScopeId);
    for (const scope of chain) {
      const found = predicate(scope);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #surfaceChainFrom(startId: string | undefined): FocusScope<TData>[] {
    const chain: FocusScope<TData>[] = [];
    const visited = new Set<string>();
    let currentId = startId;
    while (currentId !== undefined && !visited.has(currentId)) {
      visited.add(currentId);
      const scope = this.#scopes.get(currentId);
      if (scope === undefined) {
        break;
      }
      chain.push(scope);
      currentId = scope.parentId;
    }
    return chain;
  }

  #emit(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
