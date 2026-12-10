import { createContext, useContext } from "react";

export type CairnMessages = Readonly<{
  skipToContent: string;
  hideSidebar: string;
  showSidebar: string;
  closeNavigation: string;
  openNavigation: string;
  primaryNavigation: string;
  moreActions: string;
  breadcrumb: string;
  showMoreBreadcrumbs: (count: number) => string;
  openOptions: string;
  noMatchesFound: string;
  resizeInspector: string;
  resizeList: string;
  details: string;
  back: string;
  forward: string;
  backTo: (label: string) => string;
  dismissNotification: string;
  licenses: string;
  outlineOpenItem: string;
  outlineExpand: string;
  outlineCollapse: string;
  outlineAddItem: string;
}>;

export const defaultCairnMessages: CairnMessages = {
  skipToContent: "Skip to content",
  hideSidebar: "Hide sidebar",
  showSidebar: "Show sidebar",
  closeNavigation: "Close navigation",
  openNavigation: "Open navigation",
  primaryNavigation: "Primary",
  moreActions: "More actions",
  breadcrumb: "Breadcrumb",
  showMoreBreadcrumbs: (count) => `Show ${count} more`,
  openOptions: "Open options",
  noMatchesFound: "No matches found.",
  resizeInspector: "Resize inspector",
  resizeList: "Resize list",
  details: "Details",
  back: "Back",
  forward: "Forward",
  backTo: (label) => `Back to ${label}`,
  dismissNotification: "Dismiss notification",
  licenses: "Licenses",
  outlineOpenItem: "Open item",
  outlineExpand: "Expand",
  outlineCollapse: "Collapse",
  outlineAddItem: "Add item",
};

export const CairnMessagesContext = createContext<CairnMessages>(defaultCairnMessages);

export function useCairnMessages(): CairnMessages {
  return useContext(CairnMessagesContext);
}
