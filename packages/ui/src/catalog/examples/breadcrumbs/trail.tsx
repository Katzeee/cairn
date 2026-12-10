import { useState } from "react";
import { Breadcrumbs, Flex, Text } from "@cairn/ui";

const trail = ["Workspace", "Projects", "Design System", "Cairn", "Components", "Roadmap"];

export default function BreadcrumbsTrail() {
  const [current, setCurrent] = useState("Roadmap");
  return (
    <Flex direction="column" gap="3">
      <Breadcrumbs
        collapseFromEnd={2}
        collapseFromStart={1}
        items={trail.map((label) => ({ label, current: label === current, onSelect: () => setCurrent(label) }))}
      />
      <Text as="p" aria-live="polite">{current}</Text>
    </Flex>
  );
}
