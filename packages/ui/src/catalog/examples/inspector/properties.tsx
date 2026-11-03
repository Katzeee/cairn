import { useState } from "react";
import { PanelRight, X } from "lucide-react";
import { AppShell, Badge, Code, Field, FieldLabel, Inspector, List, Page, PageBar, TextField } from "@cairn/ui";

const scenes = [
  { name: "forest_shot_010.ma", frames: "1001–1120", state: "Rendering" },
  { name: "forest_shot_020.ma", frames: "1001–1096", state: "Queued" },
  { name: "forest_shot_030.ma", frames: "1001–1240", state: "Done" },
];

export default function InspectorProperties() {
  const [open, setOpen] = useState(true);
  const [selected, setSelected] = useState(scenes[0]!.name);
  const scene = scenes.find(({ name }) => name === selected)!;
  return (
    <AppShell.Root scroll="panes">
      <AppShell.Main>
        <Inspector.Root onOpenChange={setOpen} open={open} resizable>
          <Inspector.Main label="Scenes">
            <Page.Root>
              <PageBar.Root>
                <PageBar.Title>Render queue</PageBar.Title>
                <PageBar.Action icon={PanelRight} label={open ? "Hide inspector" : "Show inspector"} onSelect={() => setOpen(!open)} />
              </PageBar.Root>
              <Page.Content>
                <List.Section>
                  {scenes.map(({ name, state }) => (
                    <List.Item key={name} onClick={() => setSelected(name)} selected={name === selected} trailing={<Badge>{state}</Badge>}>
                      {name}
                    </List.Item>
                  ))}
                </List.Section>
              </Page.Content>
            </Page.Root>
          </Inspector.Main>
          <Inspector.Panel label="Scene properties">
            <Page.Root width="full">
              <PageBar.Root>
                <PageBar.Title>Properties</PageBar.Title>
                <PageBar.Action icon={X} label="Close inspector" onSelect={() => setOpen(false)} />
              </PageBar.Root>
              <Page.Content>
                <List.Section>
                  <List.Item trailing={<Code>{scene.name}</Code>}>Scene</List.Item>
                  <List.Item trailing={scene.frames}>Frames</List.Item>
                  <List.Item trailing={scene.state}>State</List.Item>
                </List.Section>
                <Field>
                  <FieldLabel>Notes</FieldLabel>
                  <TextField.Root />
                </Field>
              </Page.Content>
            </Page.Root>
          </Inspector.Panel>
        </Inspector.Root>
      </AppShell.Main>
    </AppShell.Root>
  );
}
