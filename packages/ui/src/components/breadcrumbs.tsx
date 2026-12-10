// Purpose: Renders path breadcrumbs with optional middle-item collapsing, gradient-fade truncation, and hover expansion.

import { ChevronRight, Ellipsis } from "lucide-react";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

import { Icon } from "./icon.js";
import { useCairnMessages } from "./internal/messages.js";
import { Tooltip } from "./tooltip.js";

const CRUMB_MIN_TRUNCATE_WIDTH = 40;
const CRUMB_MAX_REST_WIDTH = 300;

export type BreadcrumbItem = Readonly<{
  label: string;
  href?: string;
  onSelect?: () => void;
  current?: boolean;
}>;

export type BreadcrumbsProps = Readonly<{
  items: readonly BreadcrumbItem[];
  /** Number of leading items kept visible before a collapsed middle button. */
  collapseFromStart?: number;
  /** Number of trailing items kept visible after a collapsed middle button. */
  collapseFromEnd?: number;
}>;

export type IndexedBreadcrumb = Readonly<{ item: BreadcrumbItem; index: number }>;

export function partitionBreadcrumbs(
  items: readonly BreadcrumbItem[],
  collapseFromStart?: number,
  collapseFromEnd?: number,
): Readonly<{
  start: readonly IndexedBreadcrumb[];
  middle: readonly IndexedBreadcrumb[];
  end: readonly IndexedBreadcrumb[];
}> {
  const indexed = items.map((item, index) => ({ item, index }));
  if (collapseFromStart === undefined && collapseFromEnd === undefined) {
    return { start: indexed, middle: [], end: [] };
  }
  const startCount = Math.max(0, Math.min(collapseFromStart ?? 0, indexed.length));
  const endCount = Math.max(0, Math.min(collapseFromEnd ?? 0, indexed.length - startCount));
  const start = indexed.slice(0, startCount);
  const end = endCount === 0 ? [] : indexed.slice(indexed.length - endCount);
  const middle = indexed.slice(startCount, indexed.length - endCount);
  return { start, middle, end };
}

export function Breadcrumbs({ items, collapseFromStart, collapseFromEnd }: BreadcrumbsProps) {
  const messages = useCairnMessages();
  const [expanded, setExpanded] = useState(false);
  const firstMiddleRef = useRef<HTMLLIElement | null>(null);
  const shouldFocusRevealed = useRef(false);
  const trailSignature = items.map((item) => `${item.label}|${item.href ?? ""}`).join(" / ");

  useEffect(() => {
    setExpanded(false);
    shouldFocusRevealed.current = false;
  }, [trailSignature]);

  useEffect(() => {
    if (!expanded || !shouldFocusRevealed.current) return;
    shouldFocusRevealed.current = false;
    const target = firstMiddleRef.current?.querySelector<HTMLElement>("a, button");
    target?.focus();
  }, [expanded]);

  const { start, middle, end } = partitionBreadcrumbs(items, collapseFromStart, collapseFromEnd);
  const collapsed = middle.length > 0 && !expanded;

  const renderEntry = (
    entry: IndexedBreadcrumb,
    showSeparator: boolean,
    preferFull: boolean,
    itemRef?: RefObject<HTMLLIElement | null>,
  ) => {
    const current = entry.item.current ?? entry.index === items.length - 1;
    return (
      <Fragment key={`${entry.item.label}-${String(entry.index)}`}>
        {showSeparator ? (
          <li aria-hidden className="cairn-BreadcrumbsSeparator">
            <Icon glyph={ChevronRight} size="xs" />
          </li>
        ) : null}
        <CrumbEntry current={current} item={entry.item} itemRef={itemRef} preferFull={preferFull} />
      </Fragment>
    );
  };

  return (
    <nav aria-label={messages.breadcrumb} className="cairn-Breadcrumbs">
      <ol>
        {start.map((entry, idx) => renderEntry(entry, idx > 0, true))}
        {collapsed ? (
          <>
            {start.length > 0 ? (
              <li aria-hidden className="cairn-BreadcrumbsSeparator">
                <Icon glyph={ChevronRight} size="xs" />
              </li>
            ) : null}
            <li className="cairn-BreadcrumbsEllipsisItem">
              <Tooltip content={messages.showMoreBreadcrumbs(middle.length)}>
                <button
                  aria-label={messages.showMoreBreadcrumbs(middle.length)}
                  className="cairn-BreadcrumbsEllipsis cairn-Focusable"
                  onClick={() => {
                    shouldFocusRevealed.current = true;
                    setExpanded(true);
                  }}
                  type="button"
                >
                  <Icon glyph={Ellipsis} size="xs" />
                </button>
              </Tooltip>
            </li>
          </>
        ) : (
          middle.map((entry, idx) =>
            renderEntry(entry, start.length > 0 || idx > 0, false, idx === 0 ? firstMiddleRef : undefined),
          )
        )}
        {end.map((entry, idx) =>
          renderEntry(entry, start.length > 0 || middle.length > 0 || idx > 0, true),
        )}
      </ol>
    </nav>
  );
}

function CrumbEntry({
  current,
  item,
  preferFull,
  itemRef,
}: Readonly<{
  current: boolean;
  item: BreadcrumbItem;
  preferFull: boolean;
  itemRef?: RefObject<HTMLLIElement | null>;
}>) {
  const localRef = useRef<HTMLLIElement | null>(null);
  const controlRef = useRef<HTMLElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [fullWidth, setFullWidth] = useState<number>();
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const li = localRef.current;
    const control = controlRef.current;
    const text = textRef.current;
    if (li === null || control === null || text === null) return;

    const measure = () => {
      const style = getComputedStyle(control);
      const horizontalPadding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const natural = Math.ceil(text.scrollWidth + horizontalPadding);
      if (natural > 0) {
        setFullWidth((prev) => (prev === natural ? prev : natural));
        const isClipped = li.clientWidth > 0 && li.clientWidth < natural - 1;
        setClipped((prev) => (prev === isClipped ? prev : isClipped));
      }
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(li);
    observer.observe(text);
    return () => observer.disconnect();
  }, [item.label]);

  const truncated = fullWidth !== undefined && fullWidth > CRUMB_MIN_TRUNCATE_WIDTH;
  const maxRestWidth =
    fullWidth === undefined
      ? undefined
      : fullWidth < CRUMB_MIN_TRUNCATE_WIDTH
        ? fullWidth
        : Math.min(fullWidth, CRUMB_MAX_REST_WIDTH);

  const style: CSSProperties | undefined =
    fullWidth === undefined || maxRestWidth === undefined
      ? undefined
      : ({
          "--crumb-full-width": `${fullWidth}px`,
          "--crumb-basis": `${Math.min(CRUMB_MIN_TRUNCATE_WIDTH, fullWidth)}px`,
          "--crumb-max-width": `${maxRestWidth}px`,
        } as CSSProperties);

  const assignLiRef = (node: HTMLLIElement | null) => {
    localRef.current = node;
    if (itemRef !== undefined) {
      itemRef.current = node;
    }
  };

  return (
    <li
      className="cairn-BreadcrumbsItem"
      data-clipped={clipped || undefined}
      data-prefer-full={preferFull || undefined}
      data-truncated={truncated || undefined}
      ref={assignLiRef}
      style={style}
    >
      <Crumb controlRef={controlRef} current={current} item={item} textRef={textRef} />
    </li>
  );
}

function Crumb({
  current,
  item,
  controlRef,
  textRef,
}: Readonly<{
  current: boolean;
  item: BreadcrumbItem;
  controlRef: RefObject<HTMLElement | null>;
  textRef: RefObject<HTMLSpanElement | null>;
}>) {
  const text = (
    <span className="cairn-BreadcrumbsText" ref={textRef}>
      {item.label}
    </span>
  );
  if (!current && item.href !== undefined) {
    return (
      <a
        className="cairn-BreadcrumbsLink cairn-Focusable"
        href={item.href}
        ref={(node) => {
          controlRef.current = node;
        }}
      >
        {text}
      </a>
    );
  }
  if (!current && item.onSelect !== undefined) {
    return (
      <button
        className="cairn-BreadcrumbsLink cairn-Focusable"
        onClick={item.onSelect}
        ref={(node) => {
          controlRef.current = node;
        }}
        type="button"
      >
        {text}
      </button>
    );
  }
  if (!current) {
    return (
      <span
        className="cairn-BreadcrumbsStatic"
        ref={(node) => {
          controlRef.current = node;
        }}
      >
        {text}
      </span>
    );
  }
  return (
    <span
      aria-current="page"
      className="cairn-BreadcrumbsCurrent"
      ref={(node) => {
        controlRef.current = node;
      }}
    >
      {text}
    </span>
  );
}
