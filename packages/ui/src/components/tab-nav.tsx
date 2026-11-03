import { useLayoutEffect, useRef } from "react";

import type { ElementProps } from "./internal/element-props.js";

export type TabNavRootProps = ElementProps<"nav", "aria-label"> & Readonly<{ label: string }>;

// Links to the sibling pages of one subject, such as a record's overview and settings. Each link is
// its own page, so the list is a navigation landmark of links rather than a tab list: every link is a
// tab stop, opens in a new tab, and marks the page the user is on.
function Root({ label, children, ...props }: TabNavRootProps) {
  const list = useRef<HTMLDivElement>(null);
  // A long list scrolls sideways; the current page starts in view without moving the page itself.
  useLayoutEffect(() => {
    const element = list.current;
    const current = element?.querySelector<HTMLElement>("[aria-current='page']");
    if (element == null || current == null) return;
    const start = current.offsetLeft - element.offsetLeft;
    const end = start + current.offsetWidth;
    if (start < element.scrollLeft || end > element.scrollLeft + element.clientWidth) {
      element.scrollLeft = start - (element.clientWidth - current.offsetWidth) / 2;
    }
  }, []);
  return (
    <nav {...props} aria-label={label} className="cairn-TabNav">
      <div className="cairn-TabNavList" ref={list}>
        {children}
      </div>
    </nav>
  );
}

export type TabNavLinkProps = ElementProps<"a"> & Readonly<{ active?: boolean }>;

function Link({ active = false, ...props }: TabNavLinkProps) {
  return <a {...props} aria-current={active ? "page" : undefined} className="cairn-TabNavLink" />;
}

export const TabNav = { Root, Link };
