// Purpose: Renders hierarchical document rows with inline content and disclosure controls.

import { ChevronRight } from "lucide-react";
import { useId, type CSSProperties, type MouseEvent, type ReactNode, type Ref } from "react";

import { ContextMenuAnchor } from "./context-menu.js";
import { Icon, type IconGlyph } from "./icon.js";
import { useCairnMessages } from "./internal/messages.js";
import type { Hue } from "./internal/variants.js";

function resolveHues(hue: Hue | undefined, hues: readonly Hue[] | undefined): readonly Hue[] {
  if (hues !== undefined && hues.length > 0) {
    return hues.slice(0, 4);
  }
  return hue === undefined ? [] : [hue];
}

function multiHueProps(resolved: readonly Hue[]): {
  "data-hue": Hue | undefined;
  "data-hue-count": number | undefined;
  style: CSSProperties | undefined;
} {
  if (resolved.length === 0) {
    return { "data-hue": undefined, "data-hue-count": undefined, style: undefined };
  }
  if (resolved.length === 1) {
    return { "data-hue": resolved[0], "data-hue-count": undefined, style: undefined };
  }
  const style: Record<string, string> = {};
  resolved.forEach((h, index) => {
    const slot = index + 1;
    style[`--outline-hue-${slot}`] = `var(--cairn-hue-${h}-solid)`;
    style[`--outline-hue-subtle-${slot}`] = `var(--cairn-hue-${h}-subtle)`;
  });
  return {
    "data-hue": resolved[0],
    "data-hue-count": resolved.length,
    style: style as CSSProperties,
  };
}

export type OutlineInset = "gutter" | "inline";

export type OutlineRootProps = Readonly<{
  label?: string;
  busy?: boolean;
  inset?: OutlineInset;
  ref?: Ref<HTMLDivElement>;
  onMouseDown?: (event: MouseEvent<HTMLDivElement>) => void;
  children?: ReactNode;
}>;

// A hierarchical document tree: each row pairs a bullet and optional disclosure chevron with inline
// content, and nests children under a clickable vertical indent guide.
function Root({ label, busy = false, inset = "gutter", ref, onMouseDown, children }: OutlineRootProps) {
  return (
    <div
      aria-busy={busy || undefined}
      aria-label={label}
      className="cairn-Outline"
      data-inset={inset === "inline" ? "inline" : undefined}
      data-ui="outline"
      onMouseDown={onMouseDown}
      ref={ref}
      role="list"
    >
      {children}
    </div>
  );
}

export type OutlineItemProps = Readonly<{
  itemId?: string;
  depth?: number;
  hasChildren?: boolean;
  expanded?: boolean;
  empty?: boolean;
  reference?: boolean;
  active?: boolean;
  selected?: boolean;
  contextAnchored?: boolean;
  icon?: IconGlyph;
  hue?: Hue;
  hues?: readonly Hue[];
  onToggleExpand?: () => void;
  onBulletClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  onRowMouseDown?: (event: MouseEvent<HTMLDivElement>) => void;
  bulletLabel?: string;
  expandLabel?: string;
  collapseLabel?: string;
  leading?: ReactNode;
  done?: boolean;
  content: ReactNode;
  tags?: ReactNode;
  trailing?: ReactNode;
  contextMenu?: ReactNode;
  onContextMenuOpenChange?: (open: boolean) => void;
  children?: ReactNode;
}>;

function Item({
  itemId,
  depth = 0,
  hasChildren = false,
  expanded = true,
  empty = false,
  reference = false,
  active = false,
  selected = false,
  contextAnchored = false,
  icon,
  hue,
  hues,
  onToggleExpand,
  onBulletClick,
  onRowMouseDown,
  bulletLabel,
  expandLabel,
  collapseLabel,
  leading,
  done = false,
  content,
  tags,
  trailing,
  contextMenu,
  onContextMenuOpenChange,
  children,
}: OutlineItemProps) {
  const messages = useCairnMessages();
  const resolvedBulletLabel = bulletLabel ?? messages.outlineOpenItem;
  const resolvedExpandLabel = expandLabel ?? messages.outlineExpand;
  const resolvedCollapseLabel = collapseLabel ?? messages.outlineCollapse;
  const collapsible = onToggleExpand !== undefined;
  const showChildren = expanded && children != null;
  const toggleLabel = expanded ? resolvedCollapseLabel : resolvedExpandLabel;
  const hasIcon = icon !== undefined;
  const bulletHueAttrs = multiHueProps(resolveHues(hue, hues));
  const bulletGlyph =
    icon !== undefined ? (
      <span aria-hidden className="cairn-OutlineGlyph">
        <Icon glyph={icon} size="xs" />
      </span>
    ) : (
      <span aria-hidden className="cairn-OutlineDot" />
    );

  return (
    <div
      className="cairn-OutlineItem"
      data-depth={depth}
      data-done={done || undefined}
      data-empty={empty || undefined}
      data-expanded={collapsible ? expanded : undefined}
      data-has-children={hasChildren || undefined}
      data-has-icon={hasIcon || undefined}
      data-reference={reference || undefined}
      data-selected={selected || undefined}
      role="listitem"
    >
      <ContextMenuAnchor menu={contextMenu} onOpenChange={onContextMenuOpenChange}>
        <div
          className="cairn-OutlineRow"
          data-active={active || undefined}
          data-context-anchored={contextAnchored || undefined}
          data-outline-row={itemId}
          onMouseDown={onRowMouseDown}
        >
          <span className="cairn-OutlineChevronSlot">
            {collapsible ? (
              <button
                aria-expanded={expanded}
                aria-label={toggleLabel}
                className="cairn-OutlineChevron cairn-Focusable"
                onClick={onToggleExpand}
                onMouseDown={(event) => event.preventDefault()}
                tabIndex={-1}
                type="button"
              >
                <Icon glyph={ChevronRight} size="xs" />
              </button>
            ) : null}
          </span>
          <span className="cairn-OutlineBulletSlot" {...bulletHueAttrs}>
            {onBulletClick !== undefined ? (
              <button
                aria-label={resolvedBulletLabel}
                className="cairn-OutlineBullet cairn-Focusable"
                data-has-icon={hasIcon || undefined}
                onClick={onBulletClick}
                tabIndex={-1}
                type="button"
              >
                {bulletGlyph}
              </button>
            ) : (
              <span aria-hidden className="cairn-OutlineBullet" data-has-icon={hasIcon || undefined}>
                {bulletGlyph}
              </span>
            )}
          </span>
          {leading == null ? null : <span className="cairn-OutlineLeadingSlot">{leading}</span>}
          <div
            className="cairn-OutlineBody"
            onMouseDown={(event) => {
              if (event.defaultPrevented || event.shiftKey || event.metaKey || event.ctrlKey) {
                return;
              }
              if (event.target === event.currentTarget || event.target === event.currentTarget.firstElementChild) {
                const textbox = event.currentTarget.querySelector<HTMLElement>('[role="textbox"]');
                if (textbox !== null) {
                  event.preventDefault();
                  textbox.focus();
                }
              }
            }}
          >
            <div className="cairn-OutlineContent">
              {content}
              {tags == null ? null : <span className="cairn-OutlineTags">{tags}</span>}
            </div>
            {trailing == null ? null : <span className="cairn-OutlineTrailing">{trailing}</span>}
          </div>
        </div>
      </ContextMenuAnchor>
      {showChildren ? (
        <div className="cairn-OutlineChildren">
          {collapsible ? (
            <button
              aria-label={resolvedCollapseLabel}
              className="cairn-OutlineGuide"
              onClick={onToggleExpand}
              onMouseDown={(event) => event.preventDefault()}
              tabIndex={-1}
              type="button"
            />
          ) : (
            <span aria-hidden className="cairn-OutlineGuide" />
          )}
          <div className="cairn-OutlineGroup" role="list">
            {children}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type OutlinePlaceholderProps = Readonly<{
  label?: string;
  disabled?: boolean;
  content?: ReactNode;
  onActivate?: () => void;
}>;

// A quiet trailing placeholder bullet aligned to the outline rail. Renders a button that activates
// insertion, or hosts an inline editor when content is provided.
function Placeholder({ label, disabled = false, content, onActivate }: OutlinePlaceholderProps) {
  const messages = useCairnMessages();
  const resolvedLabel = label ?? messages.outlineAddItem;
  if (content !== undefined) {
    return (
      <div className="cairn-OutlinePlaceholderRow" data-active="true">
        <div className="cairn-OutlineRow">
          <span aria-hidden className="cairn-OutlineChevronSlot" />
          <span aria-hidden className="cairn-OutlineBulletSlot">
            <span aria-hidden className="cairn-OutlineBullet">
              <span className="cairn-OutlinePlaceholderDot" />
            </span>
          </span>
          <div className="cairn-OutlineBody">
            <div className="cairn-OutlineContent">{content}</div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="cairn-OutlinePlaceholderRow">
      <button
        aria-label={resolvedLabel}
        className="cairn-OutlinePlaceholder cairn-Focusable"
        disabled={disabled}
        onClick={onActivate}
        type="button"
      >
        <span aria-hidden className="cairn-OutlineChevronSlot" />
        <span aria-hidden className="cairn-OutlineBulletSlot">
          <span className="cairn-OutlinePlaceholderDot" />
        </span>
      </button>
    </div>
  );
}

export type OutlineBulletProps = Readonly<{
  icon?: IconGlyph;
  hue?: Hue;
  hues?: readonly Hue[];
  reference?: boolean;
  placeholder?: boolean;
  label?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  contextMenu?: ReactNode;
}>;

// A standalone outline bullet matching Outline.Item's dot/icon, hue(s), reference ring, and placeholder dot.
function Bullet({
  icon,
  hue,
  hues,
  reference = false,
  placeholder = false,
  label,
  onClick,
  contextMenu,
}: OutlineBulletProps) {
  const messages = useCairnMessages();
  const resolvedLabel = label ?? (placeholder ? messages.outlineAddItem : messages.outlineOpenItem);
  const hasIcon = !placeholder && icon !== undefined;
  const bulletHueAttrs = multiHueProps(resolveHues(hue, hues));
  const glyph = placeholder ? (
    <span aria-hidden className="cairn-OutlinePlaceholderDot" />
  ) : icon !== undefined ? (
    <span aria-hidden className="cairn-OutlineGlyph">
      <Icon glyph={icon} size="xs" />
    </span>
  ) : (
    <span aria-hidden className="cairn-OutlineDot" />
  );

  const bullet =
    onClick !== undefined ? (
      <button
        aria-label={resolvedLabel}
        className="cairn-OutlineBullet cairn-Focusable"
        data-has-icon={hasIcon || undefined}
        data-placeholder={placeholder || undefined}
        data-reference={reference || undefined}
        onClick={onClick}
        type="button"
      >
        {glyph}
      </button>
    ) : (
      <span
        aria-hidden
        className="cairn-OutlineBullet"
        data-has-icon={hasIcon || undefined}
        data-placeholder={placeholder || undefined}
        data-reference={reference || undefined}
      >
        {glyph}
      </span>
    );

  const slot = (
    <span className="cairn-OutlineBulletSlot cairn-OutlineStandaloneBullet" {...bulletHueAttrs}>
      {bullet}
    </span>
  );
  return contextMenu === undefined ? slot : <ContextMenuAnchor menu={contextMenu}>{slot}</ContextMenuAnchor>;
}

export type OutlineHeaderProps = Readonly<{
  bullet?: ReactNode;
  content: ReactNode;
  actions?: ReactNode;
  trailing?: ReactNode;
  contextMenu?: ReactNode;
}>;

// A container heading aligned to the content column with its bullet tucked into the left gutter.
function Header({ bullet, content, actions, trailing, contextMenu }: OutlineHeaderProps) {
  const main = (
    <div className="cairn-OutlineHeaderMain">
      {bullet == null ? null : <span className="cairn-OutlineHeaderBullet">{bullet}</span>}
      <div className="cairn-OutlineHeaderContent">{content}</div>
      {actions == null ? null : <span className="cairn-OutlineHeaderActions">{actions}</span>}
    </div>
  );
  return (
    <div className="cairn-OutlineHeader">
      {contextMenu === undefined ? main : <ContextMenuAnchor menu={contextMenu}>{main}</ContextMenuAnchor>}
      {trailing == null ? null : <span className="cairn-OutlineHeaderTrailing">{trailing}</span>}
    </div>
  );
}

export type OutlinePropertyProps = Readonly<{
  label: ReactNode;
  trailing?: ReactNode;
  children?: ReactNode;
}>;

// A two-column key-value row composed inside Outline.Item's content slot, stacking vertically when narrow.
function Property({ label, trailing, children }: OutlinePropertyProps) {
  const focusFirstTextbox = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.shiftKey || event.metaKey || event.ctrlKey) {
      return;
    }
    if (event.target === event.currentTarget) {
      const textbox = event.currentTarget.querySelector<HTMLElement>('[role="textbox"]');
      if (textbox !== null) {
        event.preventDefault();
        textbox.focus();
      }
    }
  };

  return (
    <div className="cairn-OutlineProperty">
      <div className="cairn-OutlinePropertyRow">
        <div className="cairn-OutlinePropertyLabel" onMouseDown={focusFirstTextbox}>
          {label}
        </div>
        <div className="cairn-OutlinePropertyValue" onMouseDown={focusFirstTextbox}>
          {children}
        </div>
        {trailing == null ? null : <div className="cairn-OutlinePropertyTrailing">{trailing}</div>}
      </div>
    </div>
  );
}

export type OutlineHiddenSectionProps = Readonly<{
  /** When true, collapses items behind a hover-labeled hairline toggle. Defaults to false (inline strip). */
  collapsible?: boolean;
  label?: string;
  toggleLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
}>;

// Renders an inline strip of hidden-item triggers above visible outline rows, optionally collapsed
// behind a quiet hairline disclosure toggle when `collapsible` is enabled.
function HiddenSection({
  collapsible = false,
  label,
  toggleLabel,
  open = false,
  onOpenChange,
  disabled = false,
  children,
}: OutlineHiddenSectionProps) {
  const contentId = useId();
  if (!collapsible) {
    return (
      <div className="cairn-OutlineHiddenSection">
        <div className="cairn-OutlineHiddenItems">{children}</div>
      </div>
    );
  }
  const resolvedLabel = label ?? "";
  const accessibleLabel = toggleLabel ?? resolvedLabel;
  return (
    <div className="cairn-OutlineHiddenSection" data-collapsible="true" data-open={open || undefined}>
      <button
        aria-controls={open ? contentId : undefined}
        aria-expanded={open}
        aria-label={accessibleLabel}
        className="cairn-OutlineHiddenToggle cairn-Focusable"
        disabled={disabled}
        onClick={() => onOpenChange?.(!open)}
        title={accessibleLabel}
        type="button"
      >
        <span className="cairn-OutlineHiddenLabel">{resolvedLabel}</span>
      </button>
      {open ? (
        <div className="cairn-OutlineHiddenItems" id={contentId}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export const Outline = { Root, Item, Placeholder, Bullet, Header, Property, HiddenSection };
