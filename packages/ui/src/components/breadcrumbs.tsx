import { ChevronRight } from "lucide-react";
import { Fragment } from "react";

import { Icon } from "./icon.js";
import { useCairnMessages } from "./internal/messages.js";

export type BreadcrumbItem = Readonly<{
  label: string;
  href?: string;
  onSelect?: () => void;
  current?: boolean;
}>;

export function Breadcrumbs({ items }: Readonly<{ items: readonly BreadcrumbItem[] }>) {
  const messages = useCairnMessages();
  return (
    <nav aria-label={messages.breadcrumb} className="cairn-Breadcrumbs">
      <ol>
        {items.map((item, index) => (
          <Fragment key={`${item.label}-${String(index)}`}>
            {index === 0 ? null : (
              <li aria-hidden className="cairn-BreadcrumbsSeparator">
                <Icon glyph={ChevronRight} size="xs" />
              </li>
            )}
            <li className="cairn-BreadcrumbsItem">
              <Crumb current={item.current ?? index === items.length - 1} item={item} />
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

function Crumb({ current, item }: Readonly<{ current: boolean; item: BreadcrumbItem }>) {
  if (!current && item.href !== undefined) {
    return (
      <a className="cairn-BreadcrumbsLink cairn-Focusable" href={item.href} title={item.label}>
        {item.label}
      </a>
    );
  }
  if (!current && item.onSelect !== undefined) {
    return (
      <button className="cairn-BreadcrumbsLink cairn-Focusable" onClick={item.onSelect} title={item.label} type="button">
        {item.label}
      </button>
    );
  }
  return (
    <span aria-current={current ? "page" : undefined} className="cairn-BreadcrumbsCurrent" title={item.label}>
      {item.label}
    </span>
  );
}
