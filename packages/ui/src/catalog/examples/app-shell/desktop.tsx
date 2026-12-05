import { useState } from "react";
import { AppWindow, History, ListTree, Plus, RefreshCw, Settings } from "lucide-react";
import { AppShell, type IconGlyph, Page, PageBar, Status, Text, toast } from "@cairn/ui";

type Page = readonly [id: string, label: string, icon: IconGlyph, count?: number];

const groups: readonly { label: string; pages: readonly Page[] }[] = [
  {
    label: "Work",
    pages: [
      ["workflows", "Workflows", ListTree, 12],
      ["instances", "Instances", AppWindow, 3],
    ],
  },
  { label: "Records", pages: [["history", "History", History]] },
];

export default function AppShellDesktop() {
  const [history, setHistory] = useState(["workflows"]);
  const [index, setIndex] = useState(0);
  const active = history[index] ?? "workflows";
  const navigate = (id: string) => {
    if (id === active) return;
    setHistory((current) => [...current.slice(0, index + 1), id]);
    setIndex((current) => current + 1);
  };
  const title = groups.flatMap((group) => group.pages).find(([id]) => id === active)?.[1];
  return (
    <AppShell.Root scroll="panes" windowChrome={{}}>
      <AppShell.History
        canBack={index > 0}
        canForward={index < history.length - 1}
        onBack={() => setIndex((current) => Math.max(0, current - 1))}
        onForward={() => setIndex((current) => Math.min(history.length - 1, current + 1))}
      />
      <AppShell.Navigation collapsible>
        {groups.map((group) => (
          <AppShell.NavGroup key={group.label} label={group.label}>
            {group.pages.map(([id, label, icon, count]) => (
              <AppShell.NavItem
                active={id === active}
                href={`#/${id}`}
                icon={icon}
                key={id}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(id);
                }}
                badge={count}
              >
                {label}
              </AppShell.NavItem>
            ))}
          </AppShell.NavGroup>
        ))}
        <AppShell.NavGroup placement="end">
          <AppShell.NavAction icon={Settings} onClick={() => toast({ title: "Settings open in their own window." })}>
            Settings
          </AppShell.NavAction>
        </AppShell.NavGroup>
        <AppShell.NavFooter>
          <Status tone="success">Sync running</Status>
        </AppShell.NavFooter>
      </AppShell.Navigation>
      <AppShell.Main>
        <Page.Root>
          <PageBar.Root titleDisplay="large">
            <PageBar.Title>{title}</PageBar.Title>
            <PageBar.Action icon={RefreshCw} label="Refresh" onSelect={() => toast({ title: "Refreshed" })} />
            <PageBar.Action icon={Plus} label="New workflow" onSelect={() => toast({ title: "New workflow" })} priority="primary" />
          </PageBar.Root>
          <Page.Content>
            <Text as="p" tone="muted">
              The window's top row holds the sidebar toggle and this page's bar. Hiding the sidebar gives this pane the full width; a narrow window shows the destinations as a rail.
            </Text>
          </Page.Content>
        </Page.Root>
      </AppShell.Main>
    </AppShell.Root>
  );
}
