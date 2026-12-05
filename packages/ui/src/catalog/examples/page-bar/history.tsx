import { useState } from "react";
import { Card, Page, PageBar, Text } from "@cairn/ui";

const pages = ["Overview", "Quarterly plan", "Release notes"];

export default function PageBarHistory() {
  const [index, setIndex] = useState(1);
  return (
    <Page.Root>
      <PageBar.Root titleDisplay="large">
        <PageBar.History
          backLabel="Back"
          canBack={index > 0}
          canForward={index < pages.length - 1}
          forwardLabel="Forward"
          onBack={() => setIndex((current) => Math.max(0, current - 1))}
          onForward={() => setIndex((current) => Math.min(pages.length - 1, current + 1))}
        />
        <PageBar.Title>{pages[index]}</PageBar.Title>
      </PageBar.Root>
      <Page.Content>
        <Card>
          <Text as="p" tone="muted">
            Page {index + 1} of {pages.length}. Use the leading history buttons to step backward or forward.
          </Text>
        </Card>
      </Page.Content>
    </Page.Root>
  );
}
