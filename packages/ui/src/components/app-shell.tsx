// Purpose: Composes application navigation, window chrome, and the main content region.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEventHandler,
  type KeyboardEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import { ChevronDown, ChevronRight, Menu } from "lucide-react";

import { IconButton } from "./button.js";
import { ContextMenuAnchor } from "./context-menu.js";
import { Icon, type IconGlyph } from "./icon.js";
import { HistoryBackGlyph, HistoryForwardGlyph, SidebarGlyph } from "./internal/app-shell-glyphs.js";
import type { ElementProps } from "./internal/element-props.js";
import { useCairnMessages } from "./internal/messages.js";
import { ScrollRegion } from "./internal/scroll-region.js";
import { useWindowActive } from "./internal/window-active.js";
import type { ControlSize } from "./internal/variants.js";
import { widthTierFor, type WidthTier as Tier } from "./internal/width-tier.js";
import { Tooltip } from "./tooltip.js";

// The vertical tier follows the shell's shape, height over width: short below 0.8 (a phone on its
// side, a half-open foldable), square up to 1.2 (a wide foldable's cover screen), tall beyond.
type HeightTier = "compact" | "medium" | "expanded";
const heightTierFor = (width: number, height: number): HeightTier => {
  const ratio = height / width;
  return ratio < 0.8 ? "compact" : ratio < 1.2 ? "medium" : "expanded";
};

type NavigationState = Readonly<{
  id: string;
  collapsible: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  // A few destinations, each with an icon, fit a bar; more take a drawer.
  fitsBar: boolean;
}>;

// An expanded shell docks or collapses its sidebar. A narrower shell uses a bar or a drawer.
export type AppShellNavigationPresentation = "docked" | "collapsed" | "overlay" | "hidden" | "bar";
type Presentation = AppShellNavigationPresentation;

export type AppShellNavigationHandle = Readonly<{
  presentation: () => AppShellNavigationPresentation;
  open: () => void;
  close: () => void;
}>;

// Material's navigation bar holds three to five destinations.
const barCapacity = 5;

type ShellAction = "toggleNavigation";

// Default key table: Control-Command-S, the macOS Show/Hide Sidebar command.
function navigationShortcut(event: globalThis.KeyboardEvent): ShellAction | undefined {
  const chord = event.ctrlKey && event.metaKey && !event.altKey && !event.shiftKey;
  return chord && event.key.toLowerCase() === "s" ? "toggleNavigation" : undefined;
}

function presentationFor(tier: Tier, navigation: NavigationState, requested: boolean): Presentation {
  if (tier === "expanded") return !navigation.collapsible || navigation.open || requested ? "docked" : "collapsed";
  if (navigation.fitsBar) return "bar";
  return requested ? "overlay" : "hidden";
}

type HistoryRegistration = Readonly<{
  backLabel?: string;
  forwardLabel?: string;
  canBack: boolean;
  canForward: boolean;
  disabled: boolean;
  handlers: RefObject<Readonly<{ onBack: () => void; onForward: () => void }>>;
}>;

type ShellState = Readonly<{
  tier: Tier;
  navigation: NavigationState | undefined;
  registerNavigation: (navigation: NavigationState | undefined) => void;
  registerHistory: (history: HistoryRegistration | undefined) => void;
  desktopWindow: boolean;
  presentation: Presentation;
  overlayOpen: boolean;
  openNavigation: () => void;
  toggleNavigation: () => void;
  closeOverlay: () => void;
  toggle: RefObject<HTMLButtonElement | null>;
  mainId: string;
  scroll: "page" | "panes";
}>;

const ShellContext = createContext<ShellState | null>(null);

function useShell(part: string): ShellState {
  const shell = useContext(ShellContext);
  if (shell === null) throw new Error(`AppShell.${part} must be placed inside AppShell.Root.`);
  return shell;
}

// Attributes a host adapter puts on elements that move the window, such as Tauri's drag region.
export type AppShellDragRegion = Readonly<Record<`data-${string}`, string>>;

// Given to the page bars when they form the window's top row.
export const WindowChrome = createContext<AppShellDragRegion | null>(null);

export type AppShellRootProps = Readonly<{
  children: ReactNode;
  // A page scrolls the document under a sticky header; panes fill the viewport and scroll themselves.
  scroll?: "page" | "panes";
  // The window's top row is the shell's own: the navigation toggle over the sidebar and each page bar
  // over its pane, clear of the system window controls. Every page then starts with a PageBar. Pass
  // the host adapter's drag region (such as tauriDragRegion or electronDragRegion), or {} for
  // layout-only chrome without host window dragging.
  windowChrome?: AppShellDragRegion;
  // A separate title bar row above the shell, for apps that keep window chrome apart from pages.
  titleBar?: ReactNode;
}>;

function Root({ children, scroll = "page", windowChrome, titleBar }: AppShellRootProps) {
  const messages = useCairnMessages();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const mainId = useId();
  const [tier, setTier] = useState<Tier>("expanded");
  const [heightTier, setHeightTier] = useState<HeightTier>("expanded");
  const [navigation, registerNavigation] = useState<NavigationState>();
  const [history, registerHistory] = useState<HistoryRegistration>();
  const [overlayRequested, setOverlayRequested] = useState(false);
  const windowActive = useWindowActive();

  // A shell with window chrome is a desktop window, so it marks the document, popups included,
  // while the window is in the background; a theme may dim its accent there.
  const desktopWindow = windowChrome !== undefined;
  useEffect(() => {
    if (!desktopWindow) return;
    const element = document.documentElement;
    element.dataset.windowActive = String(windowActive);
    return () => {
      delete element.dataset.windowActive;
    };
  }, [desktopWindow, windowActive]);

  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    // A page-scrolling shell grows with its content, so its visible height is the viewport's.
    const update = () => {
      const { width, height } = element.getBoundingClientRect();
      setTier(widthTierFor(width));
      setHeightTier(heightTierFor(width, Math.min(height, window.innerHeight)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const presentation = navigation === undefined ? "hidden" : presentationFor(tier, navigation, overlayRequested);
  const drawer = navigation !== undefined && tier !== "expanded" && !navigation.fitsBar;

  // An overlay the user opened stays shown, docked, once the shell is wide enough.
  useLayoutEffect(() => {
    if (!overlayRequested || drawer) return;
    // Clear the request only once the navigation reports open, so no render in between hides it.
    if (tier === "expanded" && navigation?.collapsible && !navigation.open) navigation.setOpen(true);
    else setOverlayRequested(false);
  }, [overlayRequested, drawer, navigation, tier]);

  const overlayOpen = presentation === "overlay";
  // A bar leaves the bottom edge for a rail beside the content where the shell is not compact, or is
  // too short to spare a row for it.
  const bar = presentation !== "bar" ? undefined : tier !== "compact" || heightTier === "compact" ? "rail" : "bottom";
  const column = presentation === "docked" ? "sidebar" : bar === "rail" ? "rail" : "none";

  const openNavigation = useCallback(() => {
    if (navigation === undefined) return;
    if (drawer) setOverlayRequested(true);
    else if (tier === "expanded" && navigation.collapsible) navigation.setOpen(true);
  }, [navigation, drawer, tier]);
  const toggleNavigation = useCallback(() => {
    if (navigation === undefined) return;
    if (drawer) setOverlayRequested((open) => !open);
    else if (tier === "expanded" && navigation.collapsible) navigation.setOpen(!navigation.open);
  }, [navigation, drawer, tier]);
  const closeOverlay = useCallback(() => setOverlayRequested(false), []);
  // A bar always shows its destinations, so only a sidebar or a drawer has a toggle.
  const toggleAvailable = navigation !== undefined && (drawer || (tier === "expanded" && navigation.collapsible));

  // Show or hide the navigation from anywhere in the window. Keys the table does not name propagate.
  useEffect(() => {
    if (!toggleAvailable) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (navigationShortcut(event) !== "toggleNavigation") return;
      event.preventDefault();
      toggleNavigation();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleAvailable, toggleNavigation]);

  const shellContext = useMemo<ShellState>(
    () => ({
      tier,
      navigation,
      registerNavigation,
      registerHistory,
      desktopWindow,
      presentation,
      overlayOpen,
      openNavigation,
      toggleNavigation,
      closeOverlay,
      toggle,
      mainId,
      scroll,
    }),
    [
      tier,
      navigation,
      desktopWindow,
      presentation,
      overlayOpen,
      openNavigation,
      toggleNavigation,
      closeOverlay,
      mainId,
      scroll,
    ],
  );

  return (
    <ShellContext.Provider value={shellContext}>
      <div
        className="cairn-AppShell"
        data-bar={bar}
        data-chrome-history={windowChrome !== undefined && history !== undefined ? "" : undefined}
        data-chrome-toggle={windowChrome !== undefined && toggleAvailable ? "" : undefined}
        data-column={column}
        data-height-tier={heightTier}
        data-scroll={scroll}
        data-tier={tier}
        data-ui="app-shell"
        data-window-chrome={windowChrome === undefined ? undefined : ""}
        onKeyDown={(event) => {
          if (overlayOpen && event.key === "Escape") {
            event.stopPropagation();
            closeOverlay();
          }
        }}
        ref={root}
      >
        {/* Focus moves by script, so hash routers never read the link as navigation. */}
        <a
          className="cairn-AppShellSkipLink cairn-Focusable"
          href={`#${mainId}`}
          onClick={(event) => {
            event.preventDefault();
            document.getElementById(mainId)?.focus();
          }}
        >
          {messages.skipToContent}
        </a>
        <div className="cairn-AppShellFrame">
          {titleBar === undefined ? null : <div className="cairn-AppShellTitleBar">{titleBar}</div>}
          <WindowChrome.Provider value={windowChrome ?? null}>{children}</WindowChrome.Provider>
        </div>
        {windowChrome === undefined ? null : (
          <ChromeStrip dragRegion={windowChrome} history={history} toggle={toggleAvailable} />
        )}
        <div aria-hidden className="cairn-AppShellBackdrop" data-open={overlayOpen} onClick={closeOverlay} />
      </div>
    </ShellContext.Provider>
  );
}

function HistoryControls({
  backLabel,
  forwardLabel,
  canBack,
  canForward,
  disabled,
  onBack,
  onForward,
}: Readonly<{
  backLabel?: string;
  forwardLabel?: string;
  canBack: boolean;
  canForward: boolean;
  disabled: boolean;
  onBack: () => void;
  onForward: () => void;
}>) {
  const messages = useCairnMessages();
  const resolvedBackLabel = backLabel ?? messages.back;
  const resolvedForwardLabel = forwardLabel ?? messages.forward;
  return (
    <span className="cairn-AppShellHistory">
      <Tooltip content={resolvedBackLabel}>
        <IconButton
          aria-label={resolvedBackLabel}
          disabled={disabled || !canBack}
          onClick={onBack}
          size="sm"
          variant="ghost"
        >
          <Icon glyph={HistoryBackGlyph} size="sm" />
        </IconButton>
      </Tooltip>
      <Tooltip content={resolvedForwardLabel}>
        <IconButton
          aria-label={resolvedForwardLabel}
          disabled={disabled || !canForward}
          onClick={onForward}
          size="sm"
          variant="ghost"
        >
          <Icon glyph={HistoryForwardGlyph} size="sm" />
        </IconButton>
      </Tooltip>
    </span>
  );
}

export type AppShellHistoryProps = Readonly<{
  backLabel?: string;
  forwardLabel?: string;
  canBack: boolean;
  canForward: boolean;
  disabled?: boolean;
  onBack: () => void;
  onForward: () => void;
}>;

// Window-level back and forward controls. With window chrome they anchor beside the sidebar toggle
// in the fixed top-left strip so collapsing the sidebar never shifts them.
function History({
  backLabel,
  forwardLabel,
  canBack,
  canForward,
  disabled = false,
  onBack,
  onForward,
}: AppShellHistoryProps) {
  const { desktopWindow, registerHistory } = useShell("History");
  const handlers = useRef({ onBack, onForward });
  useLayoutEffect(() => {
    handlers.current = { onBack, onForward };
  });
  useLayoutEffect(() => {
    if (!desktopWindow) return;
    registerHistory({ backLabel, forwardLabel, canBack, canForward, disabled, handlers });
  }, [desktopWindow, registerHistory, backLabel, forwardLabel, canBack, canForward, disabled]);
  useLayoutEffect(() => {
    if (!desktopWindow) return;
    return () => registerHistory(undefined);
  }, [desktopWindow, registerHistory]);
  if (desktopWindow) return null;
  return (
    <HistoryControls
      backLabel={backLabel}
      canBack={canBack}
      canForward={canForward}
      disabled={disabled}
      forwardLabel={forwardLabel}
      onBack={onBack}
      onForward={onForward}
    />
  );
}

// Above the sidebar the top row is the window's own: a drag region holding the sidebar toggle and
// optional navigation history controls, which keep their place while the sidebar docks or hides.
function ChromeStrip({
  dragRegion,
  toggle,
  history,
}: Readonly<{
  dragRegion: AppShellDragRegion;
  toggle: boolean;
  history: HistoryRegistration | undefined;
}>) {
  const active = useWindowActive();
  const chrome = { ...dragRegion, "data-window-active": active, "data-window-drag-region": "" };
  return (
    <>
      <div {...chrome} className="cairn-AppShellChrome" />
      {toggle || history !== undefined ? (
        <div {...chrome} className="cairn-AppShellChromeToggle">
          {toggle ? <NavigationToggle size="sm" /> : null}
          {history === undefined ? null : (
            <HistoryControls
              backLabel={history.backLabel}
              canBack={history.canBack}
              canForward={history.canForward}
              disabled={history.disabled}
              forwardLabel={history.forwardLabel}
              onBack={() => history.handlers.current.onBack()}
              onForward={() => history.handlers.current.onForward()}
            />
          )}
        </div>
      ) : null}
    </>
  );
}

// The header and title bar stay usable above an open overlay, so the toggle that opened it closes it.
function Header(props: ElementProps<"header">) {
  useShell("Header");
  return <header {...props} className="cairn-AppShellHeader" />;
}

function Main(props: ElementProps<"main", "id">) {
  const shell = useShell("Main");
  if (shell.scroll === "page") {
    return <main {...props} className="cairn-AppShellMain" id={shell.mainId} inert={shell.overlayOpen} tabIndex={-1} />;
  }
  const { children, ...rest } = props;
  return (
    <ScrollRegion render={<main {...rest} className="cairn-AppShellMain" inert={shell.overlayOpen} />} viewportId={shell.mainId}>
      {children}
    </ScrollRegion>
  );
}

export type AppShellNavigationProps = Readonly<{
  children: ReactNode;
  label?: string;
  // Where it has room, the navigation docks as a sidebar; a collapsible one can be hidden there too.
  // Narrower shells show a few destinations as a bar and more as a drawer opened on request.
  collapsible?: boolean;
  // Whether a collapsible sidebar is shown where it has room to dock.
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  navRef?: RefObject<HTMLElement | null>;
  handleRef?: RefObject<AppShellNavigationHandle | null>;
  onFocusCapture?: FocusEventHandler<HTMLElement>;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
}>;

type Destination = Readonly<{ icon: boolean }>;

// Given to the navigation's parts: how it appears, and where destinations register.
const NavigationContext = createContext<Readonly<{
  presentation: Presentation;
  register: (key: string, destination: Destination) => () => void;
}> | null>(null);

function useNavigation(part: string) {
  const navigation = useContext(NavigationContext);
  if (navigation === null) throw new Error(`AppShell.${part} must be placed inside AppShell.Navigation.`);
  return navigation;
}

function Navigation({
  children,
  label,
  collapsible = false,
  open: controlledOpen,
  defaultOpen = true,
  onOpenChange,
  navRef,
  handleRef,
  onFocusCapture,
  onKeyDown,
}: AppShellNavigationProps) {
  const messages = useCairnMessages();
  const resolvedLabel = label ?? messages.primaryNavigation;
  const { registerNavigation, presentation, openNavigation, closeOverlay, toggle } = useShell("Navigation");
  const closed = presentation === "collapsed" || presentation === "hidden";
  const id = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const latest = useRef({ controlledOpen, onOpenChange, presentation });
  useLayoutEffect(() => {
    latest.current = { controlledOpen, onOpenChange, presentation };
  });
  const setOpen = useCallback((next: boolean) => {
    if (latest.current.controlledOpen === undefined) setUncontrolledOpen(next);
    latest.current.onOpenChange?.(next);
  }, []);
  useLayoutEffect(() => {
    if (handleRef === undefined) return;
    handleRef.current = {
      presentation: () => latest.current.presentation,
      open: openNavigation,
      close: () => {
        if (latest.current.presentation === "overlay") closeOverlay();
        else if (collapsible) setOpen(false);
      },
    };
    return () => {
      handleRef.current = null;
    };
  }, [closeOverlay, collapsible, handleRef, openNavigation, setOpen]);

  const [destinations, setDestinations] = useState<ReadonlyMap<string, Destination>>(new Map());
  const register = useCallback((key: string, destination: Destination) => {
    setDestinations((current) => new Map(current).set(key, destination));
    return () =>
      setDestinations((current) => {
        const next = new Map(current);
        next.delete(key);
        return next;
      });
  }, []);
  const fitsBar =
    destinations.size > 0 && destinations.size <= barCapacity && [...destinations.values()].every(({ icon }) => icon);

  useLayoutEffect(() => {
    registerNavigation({ id, collapsible, open, setOpen, fitsBar });
  }, [registerNavigation, id, collapsible, open, setOpen, fitsBar]);
  useLayoutEffect(() => () => registerNavigation(undefined), [registerNavigation]);

  const element = useRef<HTMLElement>(null);
  // Whether the user's focus is in the navigation. A destination that unmounts while focused leaves
  // no blur behind, so this still holds when the focus has fallen to the body.
  const focused = useRef(false);
  const previous = useRef(presentation);
  useLayoutEffect(() => {
    const navigation = element.current;
    const from = previous.current;
    previous.current = presentation;
    if (navigation === null || from === presentation) return;
    if (presentation === "overlay") {
      const current = navigation.querySelector<HTMLElement>("[aria-current='page']");
      (current ?? navigation.querySelector<HTMLElement>("a[href], button:not(:disabled)"))?.focus();
      return;
    }
    // Focus stays where the navigation stays; a drawer or sidebar that leaves with the user's focus
    // hands it to the toggle. Resizing the window never moves focus that was elsewhere.
    if (closed && focused.current && toggle.current?.checkVisibility()) toggle.current.focus();
  }, [closed, presentation, toggle]);

  const context = useMemo(() => ({ presentation, register }), [presentation, register]);
  return (
    <nav
      aria-label={resolvedLabel}
      className="cairn-AppShellNavigation"
      data-presentation={presentation}
      id={id}
      inert={closed}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focused.current = false;
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onFocusCapture={onFocusCapture}
      onKeyDown={onKeyDown}
      ref={(node) => {
        element.current = node;
        if (navRef !== undefined) navRef.current = node;
      }}
    >
      <NavigationContext.Provider value={context}>
        {/* A bar never scrolls, so only a sidebar or a drawer is a scroll region. */}
        {presentation === "bar" ? (
          <div className="cairn-AppShellNavigationContent">{children}</div>
        ) : (
          <ScrollRegion constrainInline contentClassName="cairn-AppShellNavigationContent">
            {children}
          </ScrollRegion>
        )}
      </NavigationContext.Provider>
    </nav>
  );
}

// Content that is not a destination, such as a brand or a status. A sidebar or a drawer shows it; a
// bar holds destinations only, so nothing here may be the only place the user can reach it.
function NavHeader(props: ElementProps<"div">) {
  useNavigation("NavHeader");
  return <div {...props} className="cairn-AppShellNavHeader" />;
}

function NavFooter(props: ElementProps<"div">) {
  useNavigation("NavFooter");
  return <div {...props} className="cairn-AppShellNavFooter" />;
}

// Place it in the header on the web or in a separate title bar; a shell with window chrome places
// its own. A collapsible sidebar's toggle shows or hides it at every width; otherwise it is a menu
// button that appears only where the destinations take a drawer.
function NavigationToggle({ size = "md" }: Readonly<{ size?: ControlSize }>) {
  const messages = useCairnMessages();
  const { navigation, presentation, tier, toggleNavigation, toggle } = useShell("NavigationToggle");
  if (navigation === undefined || presentation === "bar") return null;
  if (presentation === "docked" && !navigation.collapsible) return null;
  const sidebar = tier === "expanded" && navigation.collapsible;
  const shown = presentation === "docked" || presentation === "overlay";
  const label = sidebar
    ? shown
      ? messages.hideSidebar
      : messages.showSidebar
    : shown
      ? messages.closeNavigation
      : messages.openNavigation;
  return (
    <Tooltip content={label}>
      <IconButton
        aria-controls={navigation.id}
        aria-expanded={shown}
        aria-label={label}
        onClick={toggleNavigation}
        ref={toggle}
        size={size}
        variant="ghost"
      >
        <Icon glyph={sidebar ? SidebarGlyph : Menu} size={size === "sm" ? "sm" : "md"} />
      </IconButton>
    </Tooltip>
  );
}

export type AppShellNavGroupProps = Readonly<{
  // Names the group where the navigation has room for it.
  label?: string;
  // Lets the user collapse or expand the group in a sidebar or drawer.
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // A quiet action on the group header, such as adding an item to the section.
  action?: ReactNode;
  // Groups at the end sit at the bottom of a sidebar, as settings do, and last in a bar.
  placement?: "start" | "end";
  children: ReactNode;
}>;

function NavGroup({
  label,
  collapsible = false,
  open: controlledOpen,
  defaultOpen = true,
  onOpenChange,
  action,
  placement = "start",
  children,
}: AppShellNavGroupProps) {
  useNavigation("NavGroup");
  const id = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = collapsible ? (controlledOpen ?? uncontrolledOpen) : true;
  const toggle = () => {
    const next = !open;
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  return (
    <div
      aria-labelledby={label === undefined ? undefined : id}
      className="cairn-AppShellNavGroup"
      data-open={collapsible ? open : undefined}
      data-placement={placement}
      role={label === undefined ? undefined : "group"}
    >
      {label === undefined ? null : (
        <div className={collapsible ? "cairn-NavItem cairn-AppShellNavGroupHeader" : "cairn-AppShellNavGroupHeader"}>
          {collapsible ? (
            <button
              aria-expanded={open}
              className="cairn-NavSectionLabel cairn-AppShellNavGroupLabel cairn-AppShellNavGroupToggle cairn-Focusable"
              id={id}
              onClick={toggle}
              type="button"
            >
              <span>{label}</span>
              <span aria-hidden className="cairn-AppShellNavGroupChevron">
                <Icon glyph={ChevronDown} size="xs" />
              </span>
            </button>
          ) : (
            <div className="cairn-NavSectionLabel cairn-AppShellNavGroupLabel" id={id}>
              {label}
            </div>
          )}
          {action == null ? null : <span className="cairn-AppShellNavGroupAction">{action}</span>}
        </div>
      )}
      {open ? <div className="cairn-AppShellNavItems">{children}</div> : null}
    </div>
  );
}

type NavEntry = Readonly<{
  icon?: IconGlyph;
  // Takes the icon's place, such as a Status dot or a colored tag mark.
  decoration?: ReactNode;
  // A count at the destination, such as unread messages or connected devices; zero shows nothing.
  // A sidebar shows it after the label, a bar on the icon.
  badge?: number;
  // Passive trailing content shown in a sidebar, such as a keyboard shortcut hint.
  trailing?: ReactNode;
  children: ReactNode;
}>;

function NavEntryContent({ icon, decoration, badge, trailing, children }: NavEntry) {
  const { presentation } = useNavigation("NavItem");
  const glyph =
    decoration != null ? (
      <span className="cairn-AppShellNavGlyph">{decoration}</span>
    ) : icon === undefined ? null : (
      <Icon glyph={icon} size={presentation === "bar" ? "md" : "sm"} />
    );
  return (
    <>
      {glyph}
      <span className="cairn-AppShellNavLabel">{children}</span>
      {trailing == null ? null : <span className="cairn-AppShellNavTrailing">{trailing}</span>}
      {badge === undefined || badge <= 0 ? null : (
        <span className="cairn-AppShellNavBadge">{badge > 99 ? "99+" : badge}</span>
      )}
    </>
  );
}

function useDestination(entry: Readonly<{ icon?: IconGlyph; decoration?: ReactNode; barEligible?: boolean }>) {
  const { register } = useNavigation("NavItem");
  const key = useId();
  const icon = entry.barEligible !== false && (entry.icon !== undefined || entry.decoration != null);
  useLayoutEffect(() => register(key, { icon }), [register, key, icon]);
}

export type AppShellNavItemProps = ElementProps<"a"> & NavEntry & Readonly<{ active?: boolean }>;

function NavItem({ active = false, icon, decoration, badge, trailing, children, onClick, ...props }: AppShellNavItemProps) {
  const { overlayOpen, closeOverlay } = useShell("NavItem");
  useDestination({ icon, decoration });
  return (
    <a
      {...props}
      aria-current={active ? "page" : undefined}
      className="cairn-NavItem cairn-AppShellNavItem cairn-Focusable"
      onClick={(event) => {
        onClick?.(event);
        if (overlayOpen) closeOverlay();
      }}
    >
      <NavEntryContent badge={badge} decoration={decoration} icon={icon} trailing={trailing}>
        {children}
      </NavEntryContent>
    </a>
  );
}

export type AppShellNavActionProps = ElementProps<"button", "type" | "contextMenu"> &
  NavEntry &
  Readonly<{
    active?: boolean;
    // Contextual row actions revealed on hover or keyboard focus, such as adding or opening a menu.
    actions?: ReactNode;
    contextMenu?: ReactNode;
  }>;

function NavAction({
  active = false,
  icon,
  decoration,
  badge,
  trailing,
  actions,
  contextMenu,
  children,
  onClick,
  ...props
}: AppShellNavActionProps) {
  const { overlayOpen, closeOverlay } = useShell("NavAction");
  useDestination({ icon, decoration, barEligible: actions == null });
  const button = (
    <button
      {...props}
      aria-current={active ? "page" : undefined}
      className={
        actions == null
          ? "cairn-NavItem cairn-AppShellNavItem cairn-AppShellNavAction cairn-Focusable"
          : "cairn-AppShellNavRowMain cairn-Focusable"
      }
      onClick={(event) => {
        onClick?.(event);
        if (overlayOpen) closeOverlay();
      }}
      type="button"
    >
      <NavEntryContent badge={badge} decoration={decoration} icon={icon} trailing={trailing}>
        {children}
      </NavEntryContent>
    </button>
  );
  if (actions == null) return <ContextMenuAnchor menu={contextMenu}>{button}</ContextMenuAnchor>;
  return (
    <ContextMenuAnchor menu={contextMenu}>
      <div className="cairn-NavItem cairn-AppShellNavRow" data-active={active || undefined}>
        {button}
        <div className="cairn-AppShellNavRowActions">{actions}</div>
      </div>
    </ContextMenuAnchor>
  );
}

const NavDepthContext = createContext(0);

export type AppShellNavNodeProps = Readonly<{
  label: ReactNode;
  icon?: IconGlyph;
  decoration?: ReactNode;
  active?: boolean;
  hasChildren?: boolean;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  expandLabel?: string;
  collapseLabel?: string;
  onSelect?: () => void;
  trailing?: ReactNode;
  // Contextual row actions revealed on hover or focus, such as creating a child or opening a menu.
  actions?: ReactNode;
  contextMenu?: ReactNode;
  // Nested NavNode items shown while expanded.
  children?: ReactNode;
}>;

// An expandable hierarchical sidebar node with optional disclosure chevron, inline actions, and
// automatically indented child nodes.
function NavNode({
  label,
  icon,
  decoration,
  active = false,
  hasChildren = false,
  expanded: controlledExpanded,
  defaultExpanded = false,
  onExpandedChange,
  expandLabel,
  collapseLabel,
  onSelect,
  trailing,
  actions,
  contextMenu,
  children,
}: AppShellNavNodeProps) {
  const messages = useCairnMessages();
  const { overlayOpen, closeOverlay } = useShell("NavNode");
  const depth = useContext(NavDepthContext);
  useDestination({ barEligible: false });
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? uncontrolledExpanded;
  const expandable = hasChildren || children != null;
  const toggleExpanded = () => {
    const next = !expanded;
    if (controlledExpanded === undefined) setUncontrolledExpanded(next);
    onExpandedChange?.(next);
  };
  const toggleLabel = expanded
    ? (collapseLabel ?? messages.outlineCollapse)
    : (expandLabel ?? messages.outlineExpand);
  return (
    <div className="cairn-AppShellNavNode" data-expanded={expandable ? expanded : undefined}>
      <ContextMenuAnchor menu={contextMenu}>
        <div className="cairn-NavItem cairn-AppShellNavRow" data-active={active || undefined} data-depth={depth}>
          <span className="cairn-AppShellNavDisclosureSlot">
            {expandable ? (
              <button
                aria-expanded={expanded}
                aria-label={toggleLabel}
                className="cairn-AppShellNavDisclosure cairn-Focusable"
                onClick={toggleExpanded}
                type="button"
              >
                <Icon glyph={ChevronRight} size="xs" />
              </button>
            ) : null}
          </span>
          <button
            aria-current={active ? "page" : undefined}
            className="cairn-AppShellNavRowMain cairn-Focusable"
            onClick={() => {
              onSelect?.();
              if (overlayOpen) closeOverlay();
            }}
            type="button"
          >
            <NavEntryContent decoration={decoration} icon={icon} trailing={trailing}>
              {label}
            </NavEntryContent>
          </button>
          {actions == null ? null : <div className="cairn-AppShellNavRowActions">{actions}</div>}
        </div>
      </ContextMenuAnchor>
      {expanded && children != null ? (
        <NavDepthContext.Provider value={depth + 1}>
          <div className="cairn-AppShellNavChildren" role="group">
            {children}
          </div>
        </NavDepthContext.Provider>
      ) : null}
    </div>
  );
}

export const AppShell = {
  Root,
  Header,
  History,
  Main,
  Navigation,
  NavHeader,
  NavFooter,
  NavigationToggle,
  NavGroup,
  NavItem,
  NavAction,
  NavNode,
};
