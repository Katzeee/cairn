// Purpose: Demonstrates choosing and removing subtle category badges.

import { useState } from "react";
import { Badge, Flex, Text } from "@cairn/ui";

const INITIAL = [
  { name: "planning", hue: "blue" as const },
  { name: "roadmap", hue: "violet" as const },
  { name: "q4", hue: "teal" as const },
];

export default function BadgeActions() {
  const [tags, setTags] = useState(INITIAL);
  const [selected, setSelected] = useState<string>();

  return (
    <Flex direction="column" gap="2">
      <Flex align="center" gap="1" wrap="wrap">
        {tags.map((tag) => (
          <Badge
            hue={tag.hue}
            key={tag.name}
            onRemove={() => setTags((current) => current.filter((item) => item.name !== tag.name))}
            onSelect={() => setSelected(tag.name)}
            prefix="#"
            removeLabel={`Remove #${tag.name}`}
            variant="subtle"
          >
            {tag.name}
          </Badge>
        ))}
      </Flex>
      {selected !== undefined ? (
        <Text size="caption" tone="muted">
          Selected #{selected}
        </Text>
      ) : null}
    </Flex>
  );
}
