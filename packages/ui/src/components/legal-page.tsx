import { fontNotices } from "@cairn/design-tokens";

import { useCairnMessages } from "./internal/messages.js";
import { Page } from "./page.js";
import { PageBar } from "./page-bar.js";

export type LegalPageProps = Readonly<{
  // The step back to where the user came from, such as the settings page.
  backLabel?: string;
  onBack?: () => void;
}>;

const notices = [
  { title: "Inter Open Font License", notice: fontNotices.inter },
  { title: "Noto Sans SC Open Font License", notice: fontNotices.notoSansSc },
  { title: "HarmonyOS Sans Fonts License Agreement", notice: fontNotices.harmonyOsSans },
  { title: "JetBrains Mono Open Font License", notice: fontNotices.jetBrainsMono },
];

// The attribution and license text of the fonts Cairn bundles, as a page of the application.
export function LegalPage({ backLabel, onBack }: LegalPageProps) {
  const messages = useCairnMessages();
  return (
    <Page.Root width="reading">
      <PageBar.Root>
        {onBack === undefined ? null : <PageBar.Back label={backLabel ?? messages.back} onSelect={onBack} />}
        <PageBar.Title>{messages.licenses}</PageBar.Title>
      </PageBar.Root>
      <Page.Content>
        {notices.map(({ title, notice }) => (
          <section className="cairn-LegalSection" key={title}>
            <h2 className="cairn-LegalSectionTitle">{title}</h2>
            <p className="cairn-LegalAttribution">{notice.attribution}</p>
            <pre className="cairn-LegalLicense cairn-Focusable" tabIndex={0}>
              {notice.license}
            </pre>
          </section>
        ))}
      </Page.Content>
    </Page.Root>
  );
}
