// Purpose: Composes the title, navigation, and actions in a responsive page bar.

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
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowLeft, ChevronRight, Ellipsis, Search as SearchGlyph } from "lucide-react";

import { WindowChrome } from "./app-shell.js";
import { Button, IconButton, type IconButtonProps } from "./button.js";
import { ContextMenuAnchor } from "./context-menu.js";
import { DropdownMenu } from "./dropdown-menu.js";
import { Icon, type IconGlyph } from "./icon.js";
import { useCairnMessages } from "./internal/messages.js";
import { useWindowActive } from "./internal/window-active.js";
import { PaneBack } from "./list-detail.js";
import { usePage } from "./page.js";
import { TabNav, type TabNavRootProps } from "./tab-nav.js";
import { Tabs, type TabsListProps } from "./tabs.js";
import { TextField } from "./text-field.js";
import { Tooltip } from "./tooltip.js";
import type { ActionPriority } from "./internal/variants.js";

// Primary actions keep their label and the trailing edge, and give up the label first; default
// actions move into More, last declared first, when space runs out; secondary actions always live in
// More. Every action has the same quiet style: emphasis in a bar comes from position, not fill.

type ActionEntry = Readonly<{
  id: string;
  label: string;
  icon: IconGlyph;
  priority: ActionPriority;
  disabled: boolean;
  marker: HTMLElement;
  select: RefObject<() => void>;
}>;

type Arrangement = Readonly<{ compact: boolean; shown: readonly string[] }>;

type PageBarState = Readonly<{
  register: (entry: ActionEntry) => void;
  unregister: (id: string) => void;
  claimBack: () => () => void;
  large: boolean;
  scrolled: boolean;
  titleText: string;
}>;

const PageBarContext = createContext<PageBarState | null>(null);

function usePageBar(part: string): PageBarState {
  const bar = useContext(PageBarContext);
  if (bar === null) throw new Error(`PageBar.${part} must be placed inside PageBar.Root.`);
  return bar;
}

function scrollParent(element: HTMLElement): HTMLElement | Window {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return window;
}

// The bar rests flush with the page and gains its divider once content scrolls beneath it. A large
// title scrolls under the bar's row, and the row gains the divider once the title has passed it.
function useScrolledUnder(bar: RefObject<HTMLElement | null>, large: boolean) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const element = bar.current;
    if (element === null) return;
    const scroller = scrollParent(element);
    const update = () => {
      if (!large) {
        setScrolled((scroller instanceof Window ? scroller.scrollY : scroller.scrollTop) > 0);
        return;
      }
      const title = element.querySelector(".cairn-PageBarTitle");
      const row = element.querySelector(":scope > .cairn-PageBarInlineTitle");
      setScrolled(title !== null && row !== null && title.getBoundingClientRect().bottom <= row.getBoundingClientRect().bottom);
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    return () => scroller.removeEventListener("scroll", update);
  }, [bar, large]);
  return scrolled;
}

// Where a bar with a large title sticks: everything between its row and its tabs, or its end,
// scrolls away, and the row and the tabs stay. The row's backdrop sticks where the bar would.
function useStickyTop(bar: RefObject<HTMLElement | null>, large: boolean) {
  const [top, setTop] = useState<number>();
  useLayoutEffect(() => {
    const element = bar.current;
    if (element === null || !large) return;
    const measure = () => {
      const style = getComputedStyle(element);
      const row = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.gridTemplateRows) || 0);
      const tabs = element.querySelector<HTMLElement>(":scope > .cairn-PageBarTabs");
      const end = tabs === null ? element.clientHeight - (parseFloat(style.paddingBottom) || 0) : tabs.offsetTop;
      const distance = Math.max(0, end - row);
      setTop((parseFloat(getComputedStyle(element, "::before").top) || 0) - distance);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bar, large]);
  return large ? top : undefined;
}

type Widths = ReadonlyMap<string, Readonly<{ full: number; compact: number }>>;

// Space runs out in three steps: primary actions drop their labels, default actions move into More,
// and only then does the title truncate.
function arrange(actions: readonly ActionEntry[], widths: Widths, more: number, gap: number, room: number): Arrangement {
  const inBar = actions.filter((action) => action.priority !== "secondary");
  const needed = (shown: readonly ActionEntry[], compact: boolean) => {
    const items = shown.map((action) => {
      const width = widths.get(action.id);
      return action.priority === "primary" && !compact ? (width?.full ?? 0) : (width?.compact ?? 0);
    });
    if (shown.length < actions.length) items.push(more);
    return items.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, items.length - 1);
  };
  const ids = (shown: readonly ActionEntry[]) => shown.map((action) => action.id);
  if (needed(inBar, false) <= room) return { compact: false, shown: ids(inBar) };
  const shown = [...inBar];
  const collapsible = shown.filter((action) => action.priority === "default");
  while (collapsible.length > 0 && needed(shown, true) > room) shown.splice(shown.indexOf(collapsible.pop()!), 1);
  return { compact: true, shown: ids(shown) };
}

function MoreActionsButton({ label, ...props }: Readonly<{ label: string }> & Omit<IconButtonProps, "aria-label" | "children">) {
  return (
    <IconButton {...props} aria-label={label} size="sm" variant="ghost">
      <Icon glyph={Ellipsis} size="sm" />
    </IconButton>
  );
}

function ActionButton({ action, compact, measuring = false }: Readonly<{ action: ActionEntry; compact: boolean; measuring?: boolean }>) {
  const { label, icon, priority, disabled, select } = action;
  const onClick = () => select.current();
  if (priority === "primary" && !compact) {
    return (
      <Button disabled={disabled} onClick={onClick} size="sm" variant="ghost">
        <Icon glyph={icon} size="sm" />
        {label}
      </Button>
    );
  }
  const button = (
    <IconButton
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="sm"
      variant="ghost"
    >
      <Icon glyph={icon} size="sm" />
    </IconButton>
  );
  return measuring ? button : <Tooltip content={label}>{button}</Tooltip>;
}

const byDeclaration = (a: ActionEntry, b: ActionEntry) =>
  a.marker.compareDocumentPosition(b.marker) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;

export type PageBarTitleDisplay = "large" | "inline";
export type PageBarDivider = "auto" | "none";

export type PageBarRootProps = Readonly<{
  children: ReactNode;
  // Aligns the top row to the page column or to the pane's own inset.
  rowAlignment?: "page" | "pane";
  // Inline keeps the title in the bar's row. Large sets it in the content below the row, for a page
  // that opens a section of the application; as the page scrolls, it passes under the row, which
  // then shows the title inline or appends it to the breadcrumbs.
  titleDisplay?: PageBarTitleDisplay;
  // Auto shows a bottom border once content scrolls beneath the bar; none keeps the bar seamless.
  divider?: PageBarDivider;
}>;

function Root({ children, rowAlignment = "page", titleDisplay = "inline", divider = "auto" }: PageBarRootProps) {
  usePage("PageBar.Root");
  const messages = useCairnMessages();
  const moreButton = <MoreActionsButton label={messages.moreActions} />;
  const bar = useRef<HTMLElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const inlineTitle = useRef<HTMLSpanElement>(null);
  const large = titleDisplay === "large";
  const scrolled = useScrolledUnder(bar, large);
  const stickyTop = useStickyTop(bar, large);
  const [titleText, setTitleText] = useState("");
  const [entries, setEntries] = useState<ReadonlyMap<string, ActionEntry>>(new Map());
  const [arrangement, setArrangement] = useState<Arrangement>();
  // A stacked detail pane offers its way back unless the page declares its own.
  const paneBack = useContext(PaneBack);
  const [declaredBacks, setDeclaredBacks] = useState(0);
  const claimBack = useCallback(() => {
    setDeclaredBacks((count) => count + 1);
    return () => setDeclaredBacks((count) => count - 1);
  }, []);

  const register = useCallback((entry: ActionEntry) => setEntries((current) => new Map(current).set(entry.id, entry)), []);
  const unregister = useCallback(
    (id: string) =>
      setEntries((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      }),
    [],
  );

  const declared = [...entries.values()].sort(byDeclaration);
  const actions = [
    ...declared.filter((action) => action.priority !== "primary"),
    ...declared.filter((action) => action.priority === "primary"),
  ];
  const dragRegion = useContext(WindowChrome);
  const windowActive = useWindowActive();
  const latest = useRef(actions);
  latest.current = actions;

  // Actions get the room the back button and the title's full width leave them.
  const update = useCallback(() => {
    if (latest.current.length === 0) {
      setArrangement((current) => (current === undefined ? current : undefined));
      return;
    }
    const element = bar.current;
    const measure = ruler.current;
    if (element === null || measure === null) return;
    const style = getComputedStyle(element);
    const gap = parseFloat(style.columnGap) || 0;
    const box = element.getBoundingClientRect();
    const tracks = style.gridTemplateColumns.split(" ").map((track) => parseFloat(track) || 0);
    const start = box.left + (tracks[0] ?? 0) + gap;
    const end = box.right - (tracks.at(-1) ?? 0) - gap;
    const back = element.querySelector<HTMLElement>(":scope > .cairn-PageBarBack");
    const leading = back === null ? 0 : back.getBoundingClientRect().right - start + gap;
    const middle = [...element.querySelectorAll<HTMLElement>(":scope > :is(.cairn-PageBarSearch, .cairn-PageBarMeta)")].reduce(
      (sum, node) => sum + node.getBoundingClientRect().width + gap,
      0,
    );
    // A large title has a row of its own; its inline copy gives way to the actions.
    const texts =
      element.dataset.titleDisplay === "large"
        ? []
        : element.querySelectorAll<HTMLElement>(
            ":scope > .cairn-PageBarTitle, :scope > .cairn-PageBarTitleRow > .cairn-PageBarTitle, :scope > .cairn-PageBarSubtitle",
          );
    const titleRow =
      element.dataset.titleDisplay === "large"
        ? null
        : element.querySelector<HTMLElement>(":scope > .cairn-PageBarTitleRow");
    const titleExtras =
      titleRow === null
        ? 0
        : [...titleRow.querySelectorAll<HTMLElement>(":scope > :not(.cairn-PageBarTitle)")].reduce(
            (sum, child) => sum + child.getBoundingClientRect().width + gap,
            0,
          );
    // The title stretches across its column, so measure the text it holds rather than the element.
    const range = document.createRange();
    const heading = Math.max(
      0,
      ...[...texts].map((text) => {
        range.selectNodeContents(text);
        const width = Math.ceil(range.getBoundingClientRect().width);
        return text.parentElement === titleRow ? width + titleExtras : width;
      }),
    );
    const widths: Widths = new Map(
      [...measure.querySelectorAll<HTMLElement>("[data-action]")].map((item) => {
        const [full, compact] = [...item.children].map((child) => child.getBoundingClientRect().width);
        return [item.dataset.action!, { full: full ?? 0, compact: compact ?? 0 }] as const;
      }),
    );
    const more = measure.querySelector<HTMLElement>("[data-more]")?.getBoundingClientRect().width ?? 0;
    const next = arrange(
      latest.current,
      widths,
      more,
      parseFloat(getComputedStyle(measure).columnGap) || 0,
      end - start - leading - heading - middle - gap,
    );
    setArrangement((current) =>
      current?.compact === next.compact && current.shown.join() === next.shown.join() ? current : next,
    );
  }, []);

  const hasActions = actions.length > 0;
  useLayoutEffect(update);
  // The row repeats a large title as text, which assistive technology already reads from the heading.
  useLayoutEffect(() => {
    const nextTitle = bar.current?.querySelector(".cairn-PageBarTitle")?.textContent?.trim() ?? "";
    if (inlineTitle.current !== null && inlineTitle.current.textContent !== nextTitle) {
      inlineTitle.current.textContent = nextTitle;
    }
    setTitleText((current) => (current === nextTitle ? current : nextTitle));
  });
  useLayoutEffect(() => {
    const element = bar.current;
    if (element === null || !hasActions) return;
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(element);
    // Content inside Title/Subtitle (e.g. a stateful child updating its own text) can change required
    // width without resizing the header box or re-rendering PageBar.Root; ignore action/ruler nodes.
    const mutationObserver = new MutationObserver((records) => {
      const relevant = records.some((record) => {
        if (record.type === "attributes" && record.target === element) return false;
        const node = record.target instanceof Element ? record.target : record.target.parentElement;
        return (
          node !== null &&
          node.closest(".cairn-PageBarActions, .cairn-PageBarMeasure, .cairn-PageBarInlineTitle") === null
        );
      });
      if (relevant) update();
    });
    mutationObserver.observe(element, { attributes: true, childList: true, characterData: true, subtree: true });
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [hasActions, update]);

  const inBar = actions.filter((action) => action.priority !== "secondary");
  const shown = arrangement === undefined ? inBar : inBar.filter((action) => arrangement.shown.includes(action.id));
  const overflow = actions.filter((action) => !shown.includes(action));
  const pageBarContext = useMemo(
    () => ({ register, unregister, claimBack, large, scrolled, titleText }),
    [register, unregister, claimBack, large, scrolled, titleText],
  );

  return (
    <PageBarContext.Provider value={pageBarContext}>
      <header
        {...dragRegion}
        className="cairn-PageBar"
        data-divider={divider === "auto" ? undefined : divider}
        data-row-alignment={rowAlignment}
        data-scrolled={scrolled}
        data-title-display={titleDisplay}
        data-window-active={dragRegion === null ? undefined : windowActive}
        data-window-drag-region={dragRegion === null ? undefined : ""}
        ref={bar}
        style={stickyTop === undefined ? undefined : { top: stickyTop }}
      >
        {large ? <span aria-hidden className="cairn-PageBarInlineTitle" ref={inlineTitle} /> : null}
        {paneBack === null || declaredBacks > 0 ? null : <BackButton label={paneBack.label} onSelect={paneBack.onSelect} />}
        {children}
        {actions.length === 0 ? null : (
          <div className="cairn-PageBarActions">
            {shown.map((action) => (
              <ActionButton action={action} compact={arrangement?.compact ?? false} key={action.id} />
            ))}
            {overflow.length === 0 ? null : (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>{moreButton}</DropdownMenu.Trigger>
                <DropdownMenu.Content align="end">
                  {overflow.map((action) => (
                    <DropdownMenu.Item disabled={action.disabled} key={action.id} onSelect={() => action.select.current()}>
                      {action.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            )}
          </div>
        )}
        <div aria-hidden className="cairn-PageBarMeasure" inert ref={ruler}>
          {actions.map((action) => (
            <span data-action={action.id} key={action.id}>
              <ActionButton action={action} compact={false} measuring />
              <ActionButton action={action} compact measuring />
            </span>
          ))}
          <span data-more="">{moreButton}</span>
        </div>
      </header>
    </PageBarContext.Provider>
  );
}

// Inside a list-detail's detail pane the bar adds this itself where the panes stack.
function Back({ label, onSelect }: Readonly<{ label: string; onSelect: () => void }>) {
  const { claimBack } = usePageBar("Back");
  useLayoutEffect(claimBack, [claimBack]);
  return <BackButton label={label} onSelect={onSelect} />;
}

function BackButton({ label, onSelect }: Readonly<{ label: string; onSelect: () => void }>) {
  return (
    <span className="cairn-PageBarBack">
      <Tooltip content={label}>
        <IconButton aria-label={label} onClick={onSelect} size="sm" variant="ghost">
          <Icon glyph={ArrowLeft} size="sm" />
        </IconButton>
      </Tooltip>
    </span>
  );
}

// Path navigation pinned in the bar's top row above a large title; appends the page title on scroll.
function PageBarBreadcrumbs({ children }: Readonly<{ children: ReactNode }>) {
  const { large, scrolled, titleText } = usePageBar("Breadcrumbs");
  return (
    <div className="cairn-PageBarBreadcrumbs">
      {children}
      {large && titleText !== "" ? (
        <span aria-hidden className="cairn-PageBarBreadcrumbsSelf" data-visible={scrolled || undefined}>
          <span className="cairn-BreadcrumbsSeparator">
            <Icon glyph={ChevronRight} size="xs" />
          </span>
          <span className="cairn-BreadcrumbsCurrent">{titleText}</span>
        </span>
      ) : null}
    </div>
  );
}

// Page-level contextual banner rendered above a large page title (or below an inline bar).
function Banner({ children }: Readonly<{ children: ReactNode }>) {
  usePageBar("Banner");
  return <div className="cairn-PageBarBanner">{children}</div>;
}

function Title({
  children,
  contextMenu,
  leading,
  trailing,
}: Readonly<{ children: ReactNode; contextMenu?: ReactNode; leading?: ReactNode; trailing?: ReactNode }>) {
  usePageBar("Title");
  const heading = (
    <ContextMenuAnchor menu={contextMenu}>
      <h1 className="cairn-PageBarTitle">{children}</h1>
    </ContextMenuAnchor>
  );
  if (leading === undefined && trailing === undefined) return heading;
  return (
    <div className="cairn-PageBarTitleRow">
      {leading === undefined ? null : <span className="cairn-PageBarTitleLeading">{leading}</span>}
      {heading}
      {trailing === undefined ? null : <span className="cairn-PageBarTitleTrailing">{trailing}</span>}
    </div>
  );
}

function Subtitle({ children, title }: Readonly<{ children: ReactNode; title?: string }>) {
  usePageBar("Subtitle");
  return (
    <div className="cairn-PageBarSubtitle" title={title}>
      {children}
    </div>
  );
}

// The page's sibling pages, or the views it switches between, ride in the bar's last row, so they
// share its surface and stay with it while the page scrolls.
function PageBarTabNav(props: TabNavRootProps) {
  usePageBar("TabNav");
  return (
    <div className="cairn-PageBarTabs">
      <TabNav.Root {...props} />
    </div>
  );
}

// The tab list of a Tabs.Root that wraps the page, whose panels sit in the page's content.
function TabList({ actions, ...props }: TabsListProps & Readonly<{ actions?: ReactNode }>) {
  usePageBar("TabList");
  return (
    <div className="cairn-PageBarTabs">
      <Tabs.List {...props} />
      {actions == null ? null : <div className="cairn-PageBarTabsActions">{actions}</div>}
    </div>
  );
}

export type PageBarSearchProps = Readonly<{
  // Names the field and the button that opens it where the bar is narrow.
  label: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}>;

// Searches the page. Where the bar has room the field sits between the title and the actions; where
// it does not, a button opens the field across the bar until the user leaves it empty or presses
// Escape, which also clears it.
function Search({ label, placeholder, value, defaultValue, onValueChange }: PageBarSearchProps) {
  usePageBar("Search");
  const region = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const returnFocus = useRef(false);
  // Focus moves once the field or the button it trades places with is on screen.
  useEffect(() => {
    const input = region.current?.querySelector("input");
    if (open) input?.focus();
    else if (returnFocus.current) {
      toggle.current?.focus();
      // A wide bar has no visible toggle: keep its focused field open across a later resize.
      if (document.activeElement === input) setOpen(true);
    }
    returnFocus.current = false;
  }, [open]);
  const close = (refocus: boolean) => {
    returnFocus.current = refocus;
    setOpen(false);
  };
  return (
    <div className="cairn-PageBarSearch" data-open={open} ref={region} role="search">
      <span className="cairn-PageBarSearchToggle">
        <Tooltip content={label}>
          <IconButton aria-label={label} onClick={() => setOpen(true)} ref={toggle} size="sm" variant="ghost">
            <Icon glyph={SearchGlyph} size="sm" />
          </IconButton>
        </Tooltip>
      </span>
      <span className="cairn-PageBarSearchField">
        <TextField.Root
          aria-label={label}
          defaultValue={defaultValue}
          onBlur={(event) => {
            if (event.currentTarget.value === "") close(false);
          }}
          onChange={(event) => onValueChange?.(event.currentTarget.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            // Escape clears the search and, where the field was opened over the bar, closes it.
            if (event.key !== "Escape") return;
            event.preventDefault();
            if (value === undefined) event.currentTarget.value = "";
            onValueChange?.("");
            if (open) close(true);
          }}
          placeholder={placeholder}
          size="sm"
          type="search"
          value={value}
        >
          <TextField.Slot>
            <Icon glyph={SearchGlyph} size="sm" />
          </TextField.Slot>
        </TextField.Root>
      </span>
    </div>
  );
}

export type PageBarActionProps = Readonly<{
  label: string;
  // The icon shows in the bar and the label in More, so every action carries both.
  icon: IconGlyph;
  onSelect: () => void;
  priority?: ActionPriority;
  disabled?: boolean;
}>;

// The bar renders actions itself so it can move them into More; the marker keeps their declared order.
function Action({ label, icon, onSelect, priority = "default", disabled = false }: PageBarActionProps) {
  const { register, unregister } = usePageBar("Action");
  const id = useId();
  const marker = useRef<HTMLSpanElement>(null);
  const select = useRef(onSelect);
  useLayoutEffect(() => {
    select.current = onSelect;
  });
  useLayoutEffect(() => {
    register({ id, label, icon, priority, disabled, marker: marker.current!, select });
  }, [register, id, label, icon, priority, disabled]);
  useLayoutEffect(() => () => unregister(id), [unregister, id]);
  return <span hidden ref={marker} />;
}

function Meta({ children }: Readonly<{ children: ReactNode }>) {
  usePageBar("Meta");
  return <div className="cairn-PageBarMeta">{children}</div>;
}

export const PageBar = {
  Root,
  Back,
  Breadcrumbs: PageBarBreadcrumbs,
  Banner,
  Title,
  Subtitle,
  Meta,
  Search,
  Action,
  TabNav: PageBarTabNav,
  TabList,
};
