// Purpose: Shows an outline with nested rows and actions attached to the parent row.

import { useState } from "react";
import { Badge, ContextMenu, Outline } from "@cairn/ui";

export default function OutlineBasic() {
  const [expanded, setExpanded] = useState(true);
  const [items, setItems] = useState(["Click a bullet to focus a branch"]);
  const toggle = () => setExpanded((open) => !open);

  return (
    <Outline.Root label="Project outline">
      <Outline.Item
        content="Workspace roadmap"
        contextMenu={<ContextMenu.Item onSelect={toggle}>{expanded ? "Collapse" : "Expand"}</ContextMenu.Item>}
        depth={0}
        expanded={expanded}
        hasChildren
        onToggleExpand={toggle}
        trailing={<Badge hue="violet">Project</Badge>}
      >
        <Outline.Item
          content="Capture ideas as nested nodes so a long description can wrap while its category stays next to the last words."
          depth={1}
          tags={
            <>
              <Badge hue="teal" prefix="#" variant="subtle">
                Planning
              </Badge>
              <Badge hue="violet" prefix="#" variant="subtle">
                Roadmap
              </Badge>
            </>
          }
        />
        {items.map((text, index) => (
          <Outline.Item content={text} depth={1} key={index} />
        ))}
        <Outline.Item content="Shared design reference" depth={1} reference />
      </Outline.Item>
      <Outline.Placeholder
        label="Add item"
        onActivate={() => setItems((current) => [...current, `Item ${current.length + 1}`])}
      />
    </Outline.Root>
  );
}
