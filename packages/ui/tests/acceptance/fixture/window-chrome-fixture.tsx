// Purpose: Acceptance fixture exercising real Electron and Tauri drag-region adapters across AppShell, PageBar, and TitleBar.

import { electronDragRegion } from "@cairn/host-electron";
import { tauriDragRegion } from "@cairn/host-tauri";
import { AppWindow, RefreshCw } from "lucide-react";

import { AppShell, Button, Page, PageBar, TitleBar } from "../../../dist/index.js";

export type WindowChromeHost = "electron" | "tauri";
export type WindowChromeSurface = "shell" | "title-bar";

export function WindowChromeFixture({
  host,
  surface,
}: Readonly<{ host: WindowChromeHost; surface: WindowChromeSurface }>) {
  const dragRegion = host === "electron" ? electronDragRegion : tauriDragRegion;

  if (surface === "title-bar") {
    return (
      <TitleBar.Root {...dragRegion}>
        <TitleBar.Title>Flint</TitleBar.Title>
        <TitleBar.Trailing>
          <Button onClick={() => undefined} size="sm" variant="ghost">
            Settings
          </Button>
        </TitleBar.Trailing>
      </TitleBar.Root>
    );
  }

  return (
    <AppShell.Root scroll="panes" windowChrome={dragRegion}>
      <AppShell.Navigation collapsible>
        <AppShell.NavGroup label="Work">
          <AppShell.NavItem active href="#/workflows" icon={AppWindow} onClick={(event) => event.preventDefault()}>
            Workflows
          </AppShell.NavItem>
        </AppShell.NavGroup>
      </AppShell.Navigation>
      <AppShell.Main>
        <Page.Root>
          <PageBar.Root>
            <PageBar.Title>Workflows</PageBar.Title>
            <PageBar.Action icon={RefreshCw} label="Refresh" onSelect={() => undefined} />
          </PageBar.Root>
          <Page.Content>
            <div />
          </Page.Content>
        </Page.Root>
      </AppShell.Main>
    </AppShell.Root>
  );
}
