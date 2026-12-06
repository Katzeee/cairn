// Purpose: Shows actions in detailed and compact inline notices.

import { Info, TriangleAlert } from "lucide-react";
import { Callout, Flex, Icon, toast } from "@cairn/ui";

export default function CalloutActions() {
  return (
    <Flex direction="column" gap="3">
      <Callout.Root tone="warning">
        <Callout.Icon>
          <Icon glyph={TriangleAlert} size="sm" />
        </Callout.Icon>
        <Callout.Body>
          <Callout.Title>Storage almost full</Callout.Title>
          <Callout.Text>New recordings stop when the disk is full.</Callout.Text>
        </Callout.Body>
        <Callout.Actions>
          <Callout.Action label="Free up space" onSelect={() => toast({ title: "Opening storage" })} priority="primary" />
          <Callout.Action label="Later" onSelect={() => toast({ title: "Reminder set" })} />
        </Callout.Actions>
      </Callout.Root>
      <Callout.Root>
        <Callout.Icon>
          <Icon glyph={Info} size="sm" />
        </Callout.Icon>
        <Callout.Body>
          <Callout.Text>This version is archived.</Callout.Text>
        </Callout.Body>
        <Callout.Actions>
          <Callout.Action label="Restore" onSelect={() => toast({ title: "Version restored" })} priority="primary" />
        </Callout.Actions>
      </Callout.Root>
    </Flex>
  );
}
