// Purpose: Demonstrates PickerPopover anchored to a trigger with built-in filtering.

import { useState } from "react";
import { Button, Icon, PickerPopover, type SuggestionItem } from "@cairn/ui";
import { Check, ChevronDown } from "lucide-react";

const statuses = ["Backlog", "In progress", "In review", "Done"] as const;

export default function PickerPopoverOptions() {
  const [selected, setSelected] = useState<string>("In progress");

  const items: readonly SuggestionItem[] = statuses.map((status) => ({
    id: status,
    label: status,
    trailing: status === selected ? <Icon glyph={Check} size="xs" /> : undefined,
  }));

  return (
    <PickerPopover
      items={items}
      label="Choose status"
      onSelect={(item) => setSelected(item.id)}
      placeholder="Filter status…"
      trigger={
        <Button size="sm" variant="secondary">
          {selected}
          <Icon glyph={ChevronDown} size="xs" />
        </Button>
      }
    />
  );
}
