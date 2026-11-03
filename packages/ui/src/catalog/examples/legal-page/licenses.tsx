import { LegalPage, toast } from "@cairn/ui";

export default function LegalPageLicenses() {
  return <LegalPage backLabel="Back to settings" onBack={() => toast({ title: "Back to settings" })} />;
}
