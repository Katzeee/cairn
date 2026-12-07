// Purpose: Renders hierarchical document rows with inline content and disclosure controls.

import { ChevronRight, Search } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { ContextMenuAnchor } from "./context-menu.js";
import { Icon } from "./icon.js";
import { useCairnMessages } from "./internal/messages.js";
import type { Hue } from "./internal/variants.js";

export type OutlineMarker = "dot" | "tag" | "search";
export type OutlineInset = "gutter" | "inline";

export type OutlineRootProps = Readonly<{
  label?: string;
  busy?: boolean;
  inset?: OutlineInset;
  children?: ReactNode;
}>;

// A hierarchical document tree: each row pairs a bullet and optional disclosure chevron with inline
// content, and nests children under a clickable vertical indent guide.
function Root({ label, busy = false, inset = "gutter", children }: OutlineRootProps) {
  return (
    <div
      aria-busy={busy || undefined}
      aria-label={label}
      className="cairn-Outline"
      data-inset={inset === "inline" ? "inline" : undefined}
      data-ui="outline"
      role="list"
    >
      {children}
    </div>
  );
}

export type OutlineItemProps = Readonly<{
  depth?: number;
  hasChildren?: boolean;
  expanded?: boolean;
  empty?: boolean;
  reference?: boolean;
  selected?: boolean;
  marker?: OutlineMarker;
  hue?: Hue;
  onToggleExpand?: () => void;
  onBulletClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  bulletLabel?: string;
  expandLabel?: string;
  collapseLabel?: string;
  leading?: ReactNode;
  done?: boolean;
  content: ReactNode;
  tags?: ReactNode;
  trailing?: ReactNode;
  contextMenu?: ReactNode;
  children?: ReactNode;
}>;

function Item({
  depth = 0,
  hasChildren = false,
  expanded = true,
  empty = false,
  reference = false,
  selected = false,
  marker = "dot",
  hue,
  onToggleExpand,
  onBulletClick,
  bulletLabel,
  expandLabel,
  collapseLabel,
  leading,
  done = false,
  content,
  tags,
  trailing,
  contextMenu,
  children,
}: OutlineItemProps) {
  const messages = useCairnMessages();
  const resolvedBulletLabel = bulletLabel ?? messages.outlineOpenItem;
  const resolvedExpandLabel = expandLabel ?? messages.outlineExpand;
  const resolvedCollapseLabel = collapseLabel ?? messages.outlineCollapse;
  const collapsible = onToggleExpand !== undefined;
  const showChildren = expanded && children != null;
  const toggleLabel = expanded ? resolvedCollapseLabel : resolvedExpandLabel;
  const bulletGlyph =
    marker === "tag" ? (
      <span aria-hidden className="cairn-OutlineGlyph">
        #
      </span>
    ) : marker === "search" ? (
      <span aria-hidden className="cairn-OutlineGlyph">
        <Icon glyph={Search} size="xs" />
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
      data-marker={marker}
      data-reference={reference || undefined}
      data-selected={selected || undefined}
      role="listitem"
    >
      <ContextMenuAnchor menu={contextMenu}>
        <div className="cairn-OutlineRow">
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
          <span className="cairn-OutlineBulletSlot" data-hue={hue}>
            {onBulletClick !== undefined ? (
              <button
                aria-label={resolvedBulletLabel}
                className="cairn-OutlineBullet cairn-Focusable"
                data-marker={marker}
                onClick={onBulletClick}
                tabIndex={-1}
                type="button"
              >
                {bulletGlyph}
              </button>
            ) : (
              <span aria-hidden className="cairn-OutlineBullet" data-marker={marker}>
                {bulletGlyph}
              </span>
            )}
          </span>
          {leading == null ? null : <span className="cairn-OutlineLeadingSlot">{leading}</span>}
          <div
            className="cairn-OutlineBody"
            onMouseDown={(event) => {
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
  marker?: OutlineMarker;
  hue?: Hue;
  reference?: boolean;
  placeholder?: boolean;
  label?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  contextMenu?: ReactNode;
}>;

// A standalone node bullet matching Outline.Item's marker, hue, reference ring, and placeholder dot.
function Bullet({
  marker = "dot",
  hue,
  reference = false,
  placeholder = false,
  label,
  onClick,
  contextMenu,
}: OutlineBulletProps) {
  const messages = useCairnMessages();
  const resolvedLabel = label ?? (placeholder ? messages.outlineAddItem : messages.outlineOpenItem);
  const glyph = placeholder ? (
    <span aria-hidden className="cairn-OutlinePlaceholderDot" />
  ) : marker === "tag" ? (
    <span aria-hidden className="cairn-OutlineGlyph">
      #
    </span>
  ) : marker === "search" ? (
    <span aria-hidden className="cairn-OutlineGlyph">
      <Icon glyph={Search} size="xs" />
    </span>
  ) : (
    <span aria-hidden className="cairn-OutlineDot" />
  );

  const bullet =
    onClick !== undefined ? (
      <button
        aria-label={resolvedLabel}
        className="cairn-OutlineBullet cairn-Focusable"
        data-marker={marker}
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
        data-marker={marker}
        data-placeholder={placeholder || undefined}
        data-reference={reference || undefined}
      >
        {glyph}
      </span>
    );

  const slot = (
    <span className="cairn-OutlineBulletSlot cairn-OutlineStandaloneBullet" data-hue={hue}>
      {bullet}
    </span>
  );
  return contextMenu === undefined ? slot : <ContextMenuAnchor menu={contextMenu}>{slot}</ContextMenuAnchor>;
}

export const Outline = { Root, Item, Placeholder, Bullet };
