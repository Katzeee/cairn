// Purpose: Shows a removable chip alongside body text.

import { useState } from "react";
import { Chip, Text } from "@cairn/ui";

export default function ChipInline() {
  const [tagged, setTagged] = useState(true);

  return (
    <Text as="p">
      Review the quarterly roadmap
      {tagged ? (
        <>
          {" "}
          <Chip hue="violet" inline onRemove={() => setTagged(false)} prefix="#" removeLabel="Remove #planning">
            planning
          </Chip>
        </>
      ) : null}{" "}
      before sharing it with both teams.
    </Text>
  );
}
