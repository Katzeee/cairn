import { useState } from "react";
import { Badge, Outline } from "@cairn/ui";

export default function OutlineBasic() {
  const [expanded, setExpanded] = useState(true);
  const [items, setItems] = useState(["Capture ideas as nested nodes", "Click a bullet to focus a branch"]);

  return (
    <Outline.Root label="Project outline">
      <Outline.Item
        content="Workspace roadmap"
        depth={0}
        expanded={expanded}
        hasChildren
        onToggleExpand={() => setExpanded((open) => !open)}
        trailing={<Badge hue="violet">Project</Badge>}
      >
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
