// Purpose: Shows Outline.Property key-value rows composed inside Outline.Item's content slot.

import { useState } from "react";
import { Badge, Checkbox, Icon, Outline } from "@cairn/ui";
import { AlertTriangle } from "lucide-react";

export default function OutlinePropertyExample() {
  const [verified, setVerified] = useState(true);

  return (
    <Outline.Root label="Record properties">
      <Outline.Item
        content={
          <Outline.Property label="Status">
            <Badge hue="teal">In progress</Badge>
          </Outline.Property>
        }
        depth={0}
      />
      <Outline.Item
        content={
          <Outline.Property label="Verified">
            <Checkbox aria-label="Verified" checked={verified} onCheckedChange={setVerified} size="sm" />
          </Outline.Property>
        }
        depth={0}
      />
      <Outline.Item
        content={
          <Outline.Property label="Due date" trailing={<Icon glyph={AlertTriangle} size="xs" />}>
            <Outline.Root inset="inline">
              <Outline.Item content="2026-12-15" depth={0} />
            </Outline.Root>
          </Outline.Property>
        }
        depth={0}
      />
    </Outline.Root>
  );
}
