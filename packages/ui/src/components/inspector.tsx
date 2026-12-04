import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useCairnMessages } from "./internal/messages.js";
import { usePortalContainer } from "./internal/portal-container.js";
import { ResizeHandle, usePaneWidth, type PaneWidth, type ResizableProps } from "./internal/resize-handle.js";
import { ScrollRegion } from "./internal/scroll-region.js";
import { widthTierFor } from "./internal/width-tier.js";

// Beside the content where the region is expanded; over it, as a sheet from the bottom edge, where not.
type Layout = "side" | "sheet";

type InspectorState = Readonly<{ layout: Layout; open: boolean; setOpen: (open: boolean) => void }>;

const InspectorContext = createContext<InspectorState | null>(null);

function useInspector(part: string): InspectorState {
  const state = useContext(InspectorContext);
  if (state === null) throw new Error(`Inspector.${part} must be placed inside Inspector.Root.`);
  return state;
}

const panelWidth: PaneWidth = { initial: 300, min: 280, max: 560 };

export type InspectorRootProps = ResizableProps &
  Readonly<{
    children: ReactNode;
    // Whether the inspector shows. The application opens it, typically from an action in the page bar.
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
  }>;

// Content with secondary information about it, such as the properties of the selected item. The
// inspector fills the region it is given, as ListDetail does, and its two parts scroll on their own.
function Root({ children, open: controlledOpen, defaultOpen = false, onOpenChange, resizable = false, ...sizing }: InspectorRootProps) {
  const messages = useCairnMessages();
  const root = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>("side");
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const { width, resize } = usePaneWidth(panelWidth, sizing);
  const latest = useRef({ controlledOpen, onOpenChange });
  useLayoutEffect(() => {
    latest.current = { controlledOpen, onOpenChange };
  });
  const setOpen = useCallback((next: boolean) => {
    if (latest.current.controlledOpen === undefined) setUncontrolledOpen(next);
    latest.current.onOpenChange?.(next);
  }, []);

  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    const update = () => setLayout(widthTierFor(element.getBoundingClientRect().width) === "expanded" ? "side" : "sheet");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const beside = layout === "side" && open;
  return (
    <InspectorContext.Provider value={{ layout, open, setOpen }}>
      <div
        className="cairn-Inspector"
        data-beside={beside}
        ref={root}
        style={beside ? ({ "--inspector-width": `${width}px` } as CSSProperties) : undefined}
      >
        {children}
        {resizable && beside ? (
          <span className="cairn-InspectorEdge" style={{ right: width }}>
            <ResizeHandle edge="end" label={messages.resizeInspector} range={panelWidth} region={root} resize={resize} width={width} />
          </span>
        ) : null}
      </div>
    </InspectorContext.Provider>
  );
}

export type InspectorMainProps = Readonly<{ label?: string; children: ReactNode }>;

function Main({ label, children }: InspectorMainProps) {
  useInspector("Main");
  return <ScrollRegion render={<section aria-label={label} className="cairn-InspectorMain" />}>{children}</ScrollRegion>;
}

export type InspectorPanelProps = Readonly<{
  // Names the inspector region, or the sheet it becomes.
  label: string;
  children: ReactNode;
}>;

function Panel({ label, children }: InspectorPanelProps) {
  const { layout, open, setOpen } = useInspector("Panel");
  const { anchorRef, container } = usePortalContainer();
  const dock = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "cairn-InspectorPortal";
    return element;
  });

  // Move one portal, rather than rebuilding its contents, so application controls keep their state,
  // selection, and scroll position when the inspector changes presentation.
  useLayoutEffect(() => {
    const destination = layout === "side" ? dock.current : (container ?? document.body);
    if (destination === null) return;
    const active = document.activeElement;
    destination.appendChild(host);
    if (active instanceof HTMLElement && host.contains(active)) active.focus({ preventScroll: true });
  }, [container, host, layout]);
  useLayoutEffect(() => () => host.remove(), [host]);

  return (
    <>
      <span hidden ref={anchorRef} />
      <div className="cairn-InspectorDock" hidden={layout !== "side" || !open} ref={dock} />
      <BaseDialog.Root disablePointerDismissal={layout === "side"} modal={layout === "sheet"} onOpenChange={setOpen} open={open}>
        <BaseDialog.Portal className="cairn-InspectorPortal" container={host}>
          {layout === "sheet" ? <BaseDialog.Backdrop className="cairn-DialogBackdrop" /> : null}
          <BaseDialog.Popup
            aria-label={label}
            className={layout === "side" ? "cairn-InspectorPanel" : "cairn-InspectorSheet"}
            finalFocus={layout === "side" ? false : undefined}
            initialFocus={() => {
              if (layout === "side") return false;
              const active = document.activeElement;
              return active instanceof HTMLElement && panel.current?.contains(active) ? active : true;
            }}
            ref={panel}
            role={layout === "side" ? "complementary" : "dialog"}
          >
            <ScrollRegion render={<div className="cairn-InspectorContent" />}>{children}</ScrollRegion>
          </BaseDialog.Popup>
        </BaseDialog.Portal>
      </BaseDialog.Root>
    </>
  );
}

export const Inspector = { Root, Main, Panel };
