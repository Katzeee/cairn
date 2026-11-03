import { useState } from "react";
import { Page, PageBar, TabNav, Text } from "@cairn/ui";

const pages = [
  { path: "overview", label: "Overview", summary: "Connection state, version, and recent activity." },
  { path: "configuration", label: "Configuration", summary: "Server address, credentials, and startup options." },
  { path: "tools", label: "Tools", summary: "The commands this connector exposes to scripts." },
  { path: "history", label: "History", summary: "Every change made to this connector." },
];

export default function TabNavPages() {
  // A router would read the current page from the address; the links stay real links either way.
  const [current, setCurrent] = useState("overview");
  const summary = pages.find(({ path }) => path === current)?.summary;
  return (
    <Page.Root>
      <PageBar.Root>
        <PageBar.Title>Maya connector</PageBar.Title>
        <PageBar.TabNav label="Connector pages">
          {pages.map(({ path, label }) => (
            <TabNav.Link
              active={path === current}
              href={`#/connectors/maya/${path}`}
              key={path}
              onClick={(event) => {
                event.preventDefault();
                setCurrent(path);
              }}
            >
              {label}
            </TabNav.Link>
          ))}
        </PageBar.TabNav>
      </PageBar.Root>
      <Page.Content>
        <Text as="p" tone="muted">
          {summary}
        </Text>
      </Page.Content>
    </Page.Root>
  );
}
