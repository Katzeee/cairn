import { createContext, useContext } from "react";

import type { ElementProps } from "./internal/element-props.js";
import { PageViewportContext } from "./internal/page-viewport.js";

export type PageWidth = "reading" | "standard" | "wide" | "full";
export type PageLayout = "flow" | "viewport";

export type PageRootProps = ElementProps<"div"> &
  Readonly<{
    // The measure of the page's column: reading for prose and settings, standard for most pages,
    // wide for dashboards, full for content that uses every pixel.
    width?: PageWidth;
    // Flow scrolls inside the enclosing pane; viewport pins PageBar and gives remaining height to Page.Viewport.
    layout?: PageLayout;
  }>;

const PageContext = createContext(false);

// The page bar lives on a page's column, so it asks for one.
export function usePage(part: string) {
  if (!useContext(PageContext)) throw new Error(`${part} must be placed inside Page.Root.`);
}

// One destination's content: its PageBar, then its content. The region around the page, such as
// AppShell.Main or a ListDetail pane, scrolls; the page lays out its column, gutter, and rhythm.
function Root({ width = "standard", layout = "flow", ...props }: PageRootProps) {
  return (
    <PageContext.Provider value>
      <div
        {...props}
        className="cairn-Page"
        data-layout={layout === "flow" ? undefined : layout}
        data-width={width}
      />
    </PageContext.Provider>
  );
}

export type PageContentSpacing = "default" | "compact";

export type PageContentProps = ElementProps<"div"> &
  Readonly<{
    spacing?: PageContentSpacing;
  }>;

// The page's blocks, on its column and spaced by the theme. Content that fills the page edge to
// edge, such as the rows of a pane's list, sits in Page.Root after the bar instead.
function Content({ spacing = "default", ...props }: PageContentProps) {
  usePage("Page.Content");
  return <div {...props} className="cairn-PageContent" data-spacing={spacing === "default" ? undefined : spacing} />;
}

export type PageViewportProps = ElementProps<"div">;

// Fills the remaining height of a viewport-layout page so its direct child owns the single scroll region.
function Viewport(props: PageViewportProps) {
  usePage("Page.Viewport");
  return (
    <PageViewportContext.Provider value>
      <div {...props} className="cairn-PageViewport" />
    </PageViewportContext.Provider>
  );
}

export const Page = { Root, Content, Viewport };
