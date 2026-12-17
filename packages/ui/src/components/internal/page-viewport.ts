import { createContext } from "react";

// Signals to direct viewport-capable children (such as CodeBlock) that Page.Viewport owns their height.
export const PageViewportContext = createContext(false);
