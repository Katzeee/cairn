import { useState } from "react";
import { Badge, Flex, Text } from "@cairn/ui";

export default function BadgeActions() {
  const [tags, setTags] = useState(["planning", "roadmap", "q4"]);
  const [selected, setSelected] = useState<string>();

  return (
    <Flex direction="column" gap="2">
      <Flex align="center" gap="1" wrap="wrap">
        {tags.map((tag) => (
          <Badge
            key={tag}
            onRemove={() => setTags((current) => current.filter((item) => item !== tag))}
            onSelect={() => setSelected(tag)}
            removeLabel={`Remove #${tag}`}
            size="sm"
          >
            #{tag}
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
