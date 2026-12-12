// Purpose: Provides the shared keyboard-driven suggestion list hook, listbox renderer, and caret-anchored popup.

import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { usePortalContainer } from "../internal/portal-container.js";
import {
  edgeSuggestionId,
  pageSuggestionId,
  resolveSuggestionSelection,
  revealSuggestionScrollTop,
  selectSuggestion,
  stepSuggestionId,
  suggestionAction,
  suggestionModifiers,
  type SuggestionKeyBinding,
  type SuggestionKeyboardEvent,
  type SuggestionModifiers,
  type SuggestionRowGeometry,
  type SuggestionSelection,
} from "./suggestion-navigation.js";

export type SuggestionItem = Readonly<{
  id: string;
  label: string;
  description?: string;
  group?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  disabled?: boolean;
}>;

export type SuggestionOptions<Item extends SuggestionItem> = Readonly<{
  items: readonly Item[];
  sessionKey: string | null;
  /** Item id highlighted by default until the user moves selection explicitly. */
  defaultActiveId?: string | null;
  keyBindings?: readonly SuggestionKeyBinding[];
  canAccept?: (item: Item) => boolean;
  /** Invoked when the user accepts an item via keyboard or pointer, with active modifier flags. */
  onAccept: (item: Item, modifiers: SuggestionModifiers) => void;
  onDismiss: () => void;
}>;

export function useSuggestionList<Item extends SuggestionItem>(options: SuggestionOptions<Item>) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<SuggestionSelection>({
    sessionKey: null,
    id: null,
  });
  const { activeId, nextSelection } = resolveSuggestionSelection(
    selection,
    options.sessionKey,
    options.items,
    options.defaultActiveId ?? null,
  );
  const current = useRef({ ...options, activeId, selection: nextSelection });
  current.current = { ...options, activeId, selection: nextSelection };
  const optionId = (id: string) => `${listId}-${encodeURIComponent(id)}`;

  useLayoutEffect(() => {
    if (nextSelection !== selection) {
      setSelection(nextSelection);
    }
  }, [nextSelection, selection]);

  const rowGeometry = (): SuggestionRowGeometry[] => {
    const list = listRef.current;
    if (list === null) {
      return [];
    }
    const top = list.getBoundingClientRect().top + list.clientTop;
    return current.current.items.flatMap((item) => {
      if (item.disabled) {
        return [];
      }
      const element = list.ownerDocument.getElementById(optionId(item.id));
      if (element === null || !list.contains(element)) {
        return [];
      }
      const bounds = element.getBoundingClientRect();
      return [
        {
          id: item.id,
          top: bounds.top - top + list.scrollTop,
          height: bounds.height,
        },
      ];
    });
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = rowGeometry().find((item) => item.id === activeId);
    if (list !== null && row !== undefined && options.sessionKey !== null) {
      // Only scroll the popup; native scrollIntoView may also move the surrounding document.
      list.scrollTop = revealSuggestionScrollTop(list.scrollTop, list.clientHeight, row);
    }
  }, [activeId, options.items, options.sessionKey]);

  const accept = (item: Item, modifiers?: Partial<SuggestionModifiers>) => {
    const state = current.current;
    const latest = state.items.find((candidate) => candidate.id === item.id);
    if (state.sessionKey !== null && latest !== undefined && !latest.disabled && state.canAccept?.(latest) !== false) {
      state.onAccept(latest, suggestionModifiers(modifiers));
    }
  };
  const select = (id: string) => {
    const state = current.current;
    const next = selectSuggestion(state.selection, state.sessionKey, state.items, id);
    if (next === state.selection) {
      return;
    }
    state.selection = next;
    state.activeId = next.id;
    setSelection(next);
  };
  const handleKeyDown = (event: SuggestionKeyboardEvent): boolean => {
    const state = current.current;
    if (state.sessionKey === null) {
      return false;
    }
    const action = suggestionAction(event, state.keyBindings);
    if (action === null) {
      return false;
    }
    if (action === "dismiss") {
      state.onDismiss();
      return true;
    }
    const item = state.items.find((candidate) => candidate.id === state.activeId && !candidate.disabled);
    if (item === undefined) {
      if (action === "accept") {
        return true;
      }
      state.onDismiss();
      return false;
    }
    switch (action) {
      case "accept":
        accept(item, event);
        break;
      case "next":
      case "previous": {
        const nextId = stepSuggestionId(state.items, item.id, action === "next" ? 1 : -1);
        if (nextId !== null) select(nextId);
        break;
      }
      case "first":
      case "last": {
        const edgeId = edgeSuggestionId(state.items, action);
        if (edgeId !== null) select(edgeId);
        break;
      }
      case "nextPage":
      case "previousPage":
        select(
          pageSuggestionId(rowGeometry(), item.id, listRef.current?.clientHeight ?? 0, action === "nextPage" ? 1 : -1),
        );
        break;
    }
    return true;
  };
  return { activeId, selectedId: nextSelection.id, accept, select, handleKeyDown, listId, listRef, optionId };
}

export type SuggestionListController<Item extends SuggestionItem> = ReturnType<typeof useSuggestionList<Item>>;

export type SuggestionListBodyProps<Item extends SuggestionItem> = Readonly<{
  controller: SuggestionListController<Item>;
  items: readonly Item[];
  label: string;
  emptyLabel: string;
  renderItem?: (item: Item, active: boolean) => ReactNode;
}>;

/** Shared overlay-scrolled listbox rendered by SuggestionList, PickerPopover, and CommandPalette. */
export function SuggestionListBody<Item extends SuggestionItem>({
  controller,
  items,
  label,
  emptyLabel,
  renderItem,
}: SuggestionListBodyProps<Item>) {
  const lastPointer = useRef<Readonly<{ x: number; y: number }>>({ x: -1, y: -1 });

  const handlePointerMove = (item: Item) => (event: PointerEvent<HTMLButtonElement>) => {
    if (item.disabled) return;
    if (lastPointer.current.x === event.clientX && lastPointer.current.y === event.clientY) return;
    lastPointer.current = { x: event.clientX, y: event.clientY };
    controller.select(item.id);
  };

  return (
    <div
      aria-label={label}
      className="cairn-SuggestionList"
      id={controller.listId}
      ref={controller.listRef}
      role="listbox"
    >
      {items.length === 0 ? (
        <div className="cairn-SuggestionEmpty" role="status">
          {emptyLabel}
        </div>
      ) : (
        items.map((item, index) => {
          const active = !item.disabled && item.id === controller.activeId;
          const previousGroup = index > 0 ? items[index - 1]?.group : undefined;
          const showGroup = item.group !== undefined && item.group !== previousGroup;
          return (
            <Fragment key={item.id}>
              {showGroup ? (
                <div className="cairn-SuggestionGroup" role="presentation">
                  {item.group}
                </div>
              ) : null}
              <button
                aria-disabled={item.disabled || undefined}
                aria-selected={active}
                className="cairn-PopupItem cairn-SuggestionItem"
                data-disabled={item.disabled ? "" : undefined}
                data-highlighted={active ? "" : undefined}
                disabled={item.disabled}
                id={controller.optionId(item.id)}
                onClick={(event) => controller.accept(item, event)}
                onMouseDown={(event) => event.preventDefault()}
                onPointerMove={handlePointerMove(item)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                {renderItem?.(item, active) ?? (
                  <>
                    {item.leading === undefined ? null : (
                      <span aria-hidden className="cairn-SuggestionLeading" data-ui="suggestion-leading">
                        {item.leading}
                      </span>
                    )}
                    <span className="cairn-SuggestionText">
                      <span className="cairn-SuggestionLabel">{item.label}</span>
                      {item.description === undefined ? null : (
                        <span className="cairn-SuggestionDescription">{item.description}</span>
                      )}
                    </span>
                    {item.trailing === undefined ? null : (
                      <span className="cairn-SuggestionTrailing">{item.trailing}</span>
                    )}
                  </>
                )}
              </button>
            </Fragment>
          );
        })
      )}
    </div>
  );
}

export type SuggestionListProps<Item extends SuggestionItem> = Readonly<{
  controller: SuggestionListController<Item>;
  emptyLabel: string;
  heading?: string;
  items: readonly Item[];
  label: string;
  size?: "sm" | "md";
  panelRef: RefObject<HTMLDivElement | null>;
  renderItem?: (item: Item, active: boolean) => ReactNode;
}>;

export function SuggestionList<Item extends SuggestionItem>({
  controller,
  emptyLabel,
  heading,
  items,
  label,
  size = "sm",
  panelRef,
  renderItem,
}: SuggestionListProps<Item>) {
  const { anchorRef, container } = usePortalContainer();
  return (
    <>
      <span hidden ref={anchorRef} />
      {createPortal(
        <div
          className="cairn-SuggestionPopup"
          data-size={size}
          onMouseDown={(event) => event.preventDefault()}
          ref={panelRef}
        >
          {heading === undefined || heading === "" ? null : <div className="cairn-SuggestionHeading">{heading}</div>}
          <SuggestionListBody
            controller={controller}
            emptyLabel={emptyLabel}
            items={items}
            label={label}
            renderItem={renderItem}
          />
        </div>,
        container ?? document.body,
      )}
    </>
  );
}
