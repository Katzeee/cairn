import { Copy, Pencil, Share2, Trash2 } from "lucide-react";
import { Card, Page, PageBar, Text, toast } from "@cairn/ui";

export default function PageBarActions() {
  const notify = (title: string) => () => toast({ title });
  return (
    <Page.Root>
      <PageBar.Root>
        <PageBar.Back label="Back to invoices" onSelect={notify("Back")} />
        <PageBar.Title>Invoice 1024</PageBar.Title>
        <PageBar.Subtitle>Due October 12</PageBar.Subtitle>
        <PageBar.Action icon={Share2} label="Share" onSelect={notify("Shared")} />
        <PageBar.Action icon={Copy} label="Duplicate" onSelect={notify("Duplicated")} />
        <PageBar.Action icon={Pencil} label="Edit" onSelect={notify("Editing")} priority="primary" />
        <PageBar.Action icon={Trash2} label="Delete" onSelect={notify("Deleted")} priority="secondary" />
      </PageBar.Root>
      <Page.Content>
        <Card>
          <Text as="p" tone="muted">
            Narrow the preview: Edit drops its label, then Duplicate and Share move into More, and only then does the
            title truncate. Delete always lives in More.
          </Text>
        </Card>
      </Page.Content>
    </Page.Root>
  );
}
