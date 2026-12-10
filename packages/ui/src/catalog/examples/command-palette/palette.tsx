// Purpose: Demonstrates CommandPalette with grouped commands, shortcuts, and live filtering.

import { useState } from "react";
import { Button, CommandPalette, Flex, Icon, Kbd, Text, type SuggestionItem } from "@cairn/ui";
import { FilePlus, Search, Settings, Terminal } from "lucide-react";

type DemoCommand = SuggestionItem & Readonly<{ id: string }>;

const commands: readonly DemoCommand[] = [
  { id: "new-doc", label: "New document", group: "Document", leading: <Icon glyph={FilePlus} size="xs" />, trailing: <Kbd>Ctrl+N</Kbd> },
  { id: "search", label: "Search workspace", group: "Navigation", leading: <Icon glyph={Search} size="xs" />, trailing: <Kbd>Ctrl+P</Kbd> },
  { id: "settings", label: "Open settings", group: "Application", leading: <Icon glyph={Settings} size="xs" />, trailing: <Kbd>Ctrl+,</Kbd> },
];

export default function CommandPaletteDemo() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [lastRun, setLastRun] = useState("None");

  const items = commands.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Flex align="center" gap="3">
      <Button onClick={() => setOpen(true)} size="sm" variant="secondary">
        <Icon glyph={Terminal} size="xs" />
        Open palette
      </Button>
      <Text size="label" tone="muted">
        Last action: {lastRun}
      </Text>
      <CommandPalette
        emptyLabel="No matching commands"
        items={items}
        label="Command palette"
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        onQueryChange={setQuery}
        onSelect={(item) => {
          setLastRun(item.label);
          setOpen(false);
          setQuery("");
        }}
        open={open}
        placeholder="Type a command…"
        query={query}
      />
    </Flex>
  );
}
