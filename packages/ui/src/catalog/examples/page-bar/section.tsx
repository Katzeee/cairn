// Purpose: Shows a page bar with a pane-aligned row and a large title on the page column.

import { useState } from "react";
import { Plus } from "lucide-react";
import { EmptyState, List, Page, PageBar, Tabs, toast } from "@cairn/ui";

const skills = [
  { name: "Export scene assets", owner: "yours" },
  { name: "Rebuild lighting", owner: "yours" },
  { name: "Publish animation", owner: "shared" },
  { name: "Clean up namespaces", owner: "shared" },
];

export default function PageBarSection() {
  const [query, setQuery] = useState("");
  const shown = (owner: string) =>
    skills.filter((skill) => skill.owner === owner && skill.name.toLowerCase().includes(query.toLowerCase()));
  return (
    // The tabs' panels live in the page's content, so Tabs.Root wraps the whole page.
    <Tabs.Root defaultValue="yours">
      <Page.Root>
        <PageBar.Root rowAlignment="pane" titleDisplay="large">
          <PageBar.Title>Skills</PageBar.Title>
          <PageBar.Search label="Search skills" onValueChange={setQuery} placeholder="Search skills" value={query} />
          <PageBar.Action icon={Plus} label="New skill" onSelect={() => toast({ title: "New skill" })} priority="primary" />
          <PageBar.TabList>
            <Tabs.Trigger value="yours">Your skills</Tabs.Trigger>
            <Tabs.Trigger value="shared">Shared with you</Tabs.Trigger>
          </PageBar.TabList>
        </PageBar.Root>
        <Page.Content>
          {["yours", "shared"].map((owner) => (
            <Tabs.Content key={owner} value={owner}>
              {shown(owner).length === 0 ? (
                <EmptyState>
                  <EmptyState.Title>No skills match “{query}”</EmptyState.Title>
                </EmptyState>
              ) : (
                <List.Section>
                  {shown(owner).map((skill) => (
                    <List.Item key={skill.name}>{skill.name}</List.Item>
                  ))}
                </List.Section>
              )}
            </Tabs.Content>
          ))}
        </Page.Content>
      </Page.Root>
    </Tabs.Root>
  );
}
