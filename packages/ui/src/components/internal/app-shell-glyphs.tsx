// Purpose: Draws the compact sidebar and history controls on a shared optical grid.

import type { ReactNode } from "react";
import type { IconGlyphProps } from "../icon.js";

function ChromeGlyph({ children, ...props }: IconGlyphProps & { children: ReactNode }) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} viewBox="0 0 16 16" {...props}>
      {children}
    </svg>
  );
}

export function SidebarGlyph(props: IconGlyphProps) {
  return (
    <ChromeGlyph {...props}>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M6 3v10" />
    </ChromeGlyph>
  );
}

export function HistoryBackGlyph(props: IconGlyphProps) {
  return (
    <ChromeGlyph {...props}>
      <path d="m9.75 4-4.5 4 4.5 4" />
    </ChromeGlyph>
  );
}

export function HistoryForwardGlyph(props: IconGlyphProps) {
  return (
    <ChromeGlyph {...props}>
      <path d="m6.25 4 4.5 4-4.5 4" />
    </ChromeGlyph>
  );
}
