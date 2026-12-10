// Purpose: Provides the centered CommandPalette and trigger-anchored PickerPopover built on the shared suggestion listbox.

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";

import { Icon } from "../icon.js";
import { useCairnMessages } from "../internal/messages.js";
import { usePortalContainer } from "../internal/portal-container.js";
import {
  SuggestionListBody,
  useSuggestionList,
  type SuggestionItem,
} from "./suggestion-list.js";
import type { SuggestionKeyBinding } from "./suggestion-navigation.js";

const PALETTE_KEY_BINDINGS: readonly SuggestionKeyBinding[] = [{ key: "Tab", action: null }];

export type CommandPaletteProps<Item extends SuggestionItem> = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  query: string;
  onQueryChange: (value: string) => void;
  placeholder?: string;
  leading?: ReactNode;
  context?: ReactNode;
  status?: ReactNode;
  items: readonly Item[];
  emptyLabel?: string;
  size?: "sm" | "md";
  onSelect: (item: Item) => void;
  renderItem?: (item: Item, active: boolean) => ReactNode;
}>;

export function CommandPalette<Item extends SuggestionItem>({
  open,
  onOpenChange,
  label,
  query,
  onQueryChange,
  placeholder,
  leading,
  context,
  status,
  items,
  emptyLabel,
  size = "md",
  onSelect,
  renderItem,
}: CommandPaletteProps<Item>) {
  const messages = useCairnMessages();
  const { anchorRef, container } = usePortalContainer();
  const inputRef = useRef<HTMLInputElement>(null);

  const controller = useSuggestionList({
    items,
    sessionKey: open ? `palette:${query}` : null,
    keyBindings: PALETTE_KEY_BINDINGS,
    onAccept: onSelect,
    onDismiss: () => onOpenChange(false),
  });

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <>
      <span hidden ref={anchorRef} />
      <BaseDialog.Root onOpenChange={onOpenChange} open={open}>
        <BaseDialog.Portal container={container}>
          <BaseDialog.Backdrop className="cairn-DialogBackdrop" />
          <BaseDialog.Viewport className="cairn-DialogViewport" data-align="start">
            <BaseDialog.Popup
              aria-label={label}
              className="cairn-CommandPalette"
              data-size={size}
              initialFocus={inputRef}
            >
              <div className="cairn-PaletteHeader">
                <span aria-hidden className="cairn-PaletteHeaderIcon">
                  {leading ?? <Icon glyph={Search} size="sm" />}
                </span>
                <input
                  aria-activedescendant={
                    controller.activeId === null ? undefined : controller.optionId(controller.activeId)
                  }
                  aria-autocomplete="list"
                  aria-controls={controller.listId}
                  aria-expanded={open}
                  aria-label={label}
                  autoComplete="off"
                  className="cairn-PaletteInput"
                  onChange={(event) => onQueryChange(event.target.value)}
                  onKeyDown={(event) => {
                    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
                    if (
                      controller.handleKeyDown({
                        key,
                        altKey,
                        ctrlKey,
                        metaKey,
                        shiftKey,
                        isComposing: event.nativeEvent.isComposing,
                      })
                    ) {
                      event.preventDefault();
                    }
                  }}
                  placeholder={placeholder}
                  ref={inputRef}
                  role="combobox"
                  type="text"
                  value={query}
                />
                {context == null ? null : <span className="cairn-PaletteContext">{context}</span>}
              </div>
              {status == null ? null : (
                <div className="cairn-PaletteStatus" role="status">
                  {status}
                </div>
              )}
              <div className="cairn-PaletteBody">
                <SuggestionListBody
                  controller={controller}
                  emptyLabel={emptyLabel ?? messages.noMatchesFound}
                  items={items}
                  label={label}
                  renderItem={renderItem}
                />
              </div>
            </BaseDialog.Popup>
          </BaseDialog.Viewport>
        </BaseDialog.Portal>
      </BaseDialog.Root>
    </>
  );
}

export type PickerPopoverProps<Item extends SuggestionItem> = Readonly<{
  trigger: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  label: string;
  items: readonly Item[];
  searchable?: boolean;
  query?: string;
  onQueryChange?: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  size?: "sm" | "md";
  onSelect: (item: Item) => void;
  renderItem?: (item: Item, active: boolean) => ReactNode;
}>;

export function PickerPopover<Item extends SuggestionItem>({
  trigger,
  open: controlledOpen,
  onOpenChange,
  label,
  items,
  searchable = true,
  query: controlledQuery,
  onQueryChange,
  placeholder,
  emptyLabel,
  align = "start",
  side = "bottom",
  size = "sm",
  onSelect,
  renderItem,
}: PickerPopoverProps<Item>) {
  const messages = useCairnMessages();
  const { anchorRef, container } = usePortalContainer();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [uncontrolledQuery, setUncontrolledQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const open = controlledOpen ?? uncontrolledOpen;
  const query = controlledQuery ?? uncontrolledQuery;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    if (!next) {
      if (controlledQuery === undefined) {
        setUncontrolledQuery("");
      } else {
        onQueryChange?.("");
      }
    }
    onOpenChange?.(next);
  };

  const setQuery = (next: string) => {
    if (controlledQuery === undefined) {
      setUncontrolledQuery(next);
    }
    onQueryChange?.(next);
  };

  const filteredItems = useMemo(() => {
    if (!searchable || controlledQuery !== undefined) {
      return items;
    }
    const needle = query.trim().toLowerCase();
    if (needle === "") {
      return items;
    }
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) ||
        (item.description !== undefined && item.description.toLowerCase().includes(needle)),
    );
  }, [searchable, controlledQuery, items, query]);

  const controller = useSuggestionList({
    items: filteredItems,
    sessionKey: open ? `picker:${query}` : null,
    keyBindings: PALETTE_KEY_BINDINGS,
    onAccept: (item) => {
      setOpen(false);
      onSelect(item);
    },
    onDismiss: () => setOpen(false),
  });

  useEffect(() => {
    if (!open || !searchable) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, searchable]);

  return (
    <>
      <span hidden ref={anchorRef} />
      <BasePopover.Root onOpenChange={setOpen} open={open}>
        <BasePopover.Trigger render={trigger} />
        <BasePopover.Portal container={container}>
          <BasePopover.Positioner align={align} className="cairn-Positioner" side={side} sideOffset={6}>
            <BasePopover.Popup
              aria-label={label}
              className="cairn-Popup cairn-PickerPopup"
              data-size={size}
              initialFocus={searchable ? inputRef : undefined}
            >
              {searchable ? (
                <div className="cairn-PaletteHeader cairn-PickerHeader">
                  <span aria-hidden className="cairn-PaletteHeaderIcon">
                    <Icon glyph={Search} size="xs" />
                  </span>
                  <input
                    aria-activedescendant={
                      controller.activeId === null ? undefined : controller.optionId(controller.activeId)
                    }
                    aria-autocomplete="list"
                    aria-controls={controller.listId}
                    aria-expanded={open}
                    aria-label={label}
                    autoComplete="off"
                    className="cairn-PaletteInput"
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
                      if (
                        controller.handleKeyDown({
                          key,
                          altKey,
                          ctrlKey,
                          metaKey,
                          shiftKey,
                          isComposing: event.nativeEvent.isComposing,
                        })
                      ) {
                        event.preventDefault();
                      }
                    }}
                    placeholder={placeholder}
                    ref={inputRef}
                    role="combobox"
                    type="text"
                    value={query}
                  />
                </div>
              ) : null}
              <div className="cairn-PickerBody">
                <SuggestionListBody
                  controller={controller}
                  emptyLabel={emptyLabel ?? messages.noMatchesFound}
                  items={filteredItems}
                  label={label}
                  renderItem={renderItem}
                />
              </div>
            </BasePopover.Popup>
          </BasePopover.Positioner>
        </BasePopover.Portal>
      </BasePopover.Root>
    </>
  );
}
