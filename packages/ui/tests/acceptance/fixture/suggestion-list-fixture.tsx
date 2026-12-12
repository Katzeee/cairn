// Purpose: Test-only harness exercising useSuggestionList defaultActiveId, explicit selection, async refresh, and modifiers.

import { useRef, useState } from "react";

import {
  SuggestionList,
  useSuggestionList,
  type SuggestionItem,
  type SuggestionKeyBinding,
  type SuggestionModifiers,
} from "../../../dist/index.js";

const INITIAL_ITEMS: readonly SuggestionItem[] = [
  { id: "create", label: "Create" },
  { id: "alice", label: "Alice" },
  { id: "bob", label: "Bob" },
];

const REFRESHED_ITEMS: readonly SuggestionItem[] = [
  { id: "create", label: "Create" },
  { id: "andrew", label: "Andrew" },
  { id: "alice", label: "Alice" },
  { id: "bob", label: "Bob" },
];

const KEY_BINDINGS: readonly SuggestionKeyBinding[] = [
  { key: "Enter", shift: true, action: "accept" },
  { key: "Enter", control: true, action: "accept" },
  { key: "Enter", meta: true, action: "accept" },
];

export function SuggestionListFixture() {
  const [sessionIndex, setSessionIndex] = useState(0);
  const [refreshed, setRefreshed] = useState(false);
  const [accepted, setAccepted] = useState<Readonly<{ id: string; modifiers: SuggestionModifiers }> | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const items = refreshed ? REFRESHED_ITEMS : INITIAL_ITEMS;
  const defaultActiveId = refreshed ? "andrew" : "alice";
  const controller = useSuggestionList({
    items,
    sessionKey: `session-${sessionIndex}`,
    defaultActiveId,
    keyBindings: KEY_BINDINGS,
    onAccept: (item, modifiers) => setAccepted({ id: item.id, modifiers }),
    onDismiss: () => undefined,
  });

  return (
    <div>
      <input
        aria-label="Suggestion input"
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
        type="text"
      />
      <button onClick={() => setRefreshed(true)} type="button">
        Refresh results
      </button>
      <button onClick={() => controller.select("alice")} type="button">
        Select Alice
      </button>
      <button
        onClick={() => {
          setSessionIndex((count) => count + 1);
          setRefreshed(false);
          setAccepted(null);
        }}
        type="button"
      >
        Reset session
      </button>
      <pre data-testid="selected-id">{controller.selectedId ?? ""}</pre>
      <pre data-testid="accepted">{accepted === null ? "" : JSON.stringify(accepted)}</pre>
      <SuggestionList
        controller={controller}
        emptyLabel="Empty"
        items={items}
        label="Test suggestions"
        panelRef={panelRef}
      />
    </div>
  );
}
