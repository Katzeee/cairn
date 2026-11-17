import { useState } from "react";
import { Callout, Code, List, Page, PageBar, Select, Status, Switch } from "@cairn/ui";

export default function PageSettings() {
  const [theme, setTheme] = useState("system");
  return (
    <Page.Root width="reading">
      <PageBar.Root titleDisplay="large">
        <PageBar.Title>Settings</PageBar.Title>
      </PageBar.Root>
      <Page.Content>
        <Callout.Root tone="warning">
          <Callout.Body>
            <Callout.Text>An update is waiting; it installs when the application restarts.</Callout.Text>
          </Callout.Body>
        </Callout.Root>
        <List.Section title="Appearance">
          <List.Item
            control={
              <Select.Root onValueChange={setTheme} value={theme}>
                <Select.Trigger />
                <Select.Content>
                  <Select.Item value="system">System</Select.Item>
                  <Select.Item value="light">Light</Select.Item>
                  <Select.Item value="dark">Dark</Select.Item>
                </Select.Content>
              </Select.Root>
            }
          >
            Theme
          </List.Item>
          <List.Item control={<Switch defaultChecked />}>Run in background</List.Item>
        </List.Section>
        <List.Section title="Service">
          <List.Item trailing={<Status tone="success">Running</Status>}>Status</List.Item>
          <List.Item trailing={<Code>127.0.0.1:47100</Code>}>Address</List.Item>
        </List.Section>
      </Page.Content>
    </Page.Root>
  );
}
