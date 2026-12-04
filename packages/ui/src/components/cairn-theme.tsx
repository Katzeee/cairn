import { useEffect, useMemo, type ReactNode } from "react";

import {
  CairnMessagesContext,
  defaultCairnMessages,
  useCairnMessages,
  type CairnMessages,
} from "./internal/messages.js";

export type CairnAppearance = "inherit" | "light" | "dark";
export type { CairnMessages };

export type CairnThemeProps = Readonly<{
  appearance?: CairnAppearance;
  messages?: Partial<CairnMessages>;
  children?: ReactNode;
}>;

// Appearance lives on the document root so portaled layers resolve the same light-dark() values.
export function CairnTheme({ appearance = "inherit", messages, children }: CairnThemeProps) {
  const inherited = useCairnMessages();
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.cairnAppearance;
    if (appearance === "inherit") delete root.dataset.cairnAppearance;
    else root.dataset.cairnAppearance = appearance;
    return () => {
      if (previous === undefined) delete root.dataset.cairnAppearance;
      else root.dataset.cairnAppearance = previous;
    };
  }, [appearance]);
  const merged = useMemo<CairnMessages>(
    () => (messages === undefined ? inherited : { ...defaultCairnMessages, ...inherited, ...messages }),
    [inherited, messages],
  );
  return <CairnMessagesContext.Provider value={merged}>{children}</CairnMessagesContext.Provider>;
}
