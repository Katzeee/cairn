import { useState } from "react";
import { Pencil, Search } from "lucide-react";
import { AppShell, Flex, Icon, IconButton, Page, PageBar, Text, toast, Tooltip } from "@cairn/ui";

const groups: readonly { label: string; pages: readonly (readonly [id: string, label: string])[] }[] = [
  { label: "Get started", pages: [["introduction", "Introduction"], ["installation", "Installation"]] },
  { label: "Components", pages: [["buttons", "Buttons"], ["forms", "Forms"], ["tables", "Tables"]] },
  { label: "Project", pages: [["changelog", "Changelog"]] },
];

export default function AppShellWeb() {
  const [active, setActive] = useState("introduction");
  const title = groups.flatMap((group) => group.pages).find(([id]) => id === active)?.[1];
  return (
    <AppShell.Root>
      <AppShell.Header>
        <AppShell.NavigationToggle />
        <Text weight="semibold">Acme Docs</Text>
        <Flex flexGrow="1" justify="end">
          <Tooltip content="Search">
            <IconButton aria-label="Search" variant="ghost">
              <Icon glyph={Search} />
            </IconButton>
          </Tooltip>
        </Flex>
      </AppShell.Header>
      <AppShell.Navigation>
        {groups.map((group) => (
          <AppShell.NavGroup key={group.label} label={group.label}>
            {group.pages.map(([id, label]) => (
              <AppShell.NavItem
                active={id === active}
                href={`#/${id}`}
                key={id}
                onClick={(event) => {
                  event.preventDefault();
                  setActive(id);
                }}
              >
                {label}
              </AppShell.NavItem>
            ))}
          </AppShell.NavGroup>
        ))}
      </AppShell.Navigation>
      <AppShell.Main>
        <Page.Root>
          <PageBar.Root>
            <PageBar.Title>{title}</PageBar.Title>
            <PageBar.Action icon={Pencil} label="Edit on GitHub" onSelect={() => toast({ title: "Opening the source" })} />
          </PageBar.Root>
          <Page.Content>
            <Text as="p" tone="muted">
              The sidebar stays in place while it fits. Below 840 pixels a menu button in the header opens it above the page.
            </Text>
          </Page.Content>
        </Page.Root>
      </AppShell.Main>
    </AppShell.Root>
  );
}
