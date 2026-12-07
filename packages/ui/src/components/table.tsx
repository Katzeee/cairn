// Purpose: Renders a semantic data table inside an overlay-scrolled region with optional sortable headers.

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { Icon } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";

export type TableAlign = "start" | "center" | "end";
export type TableSortDirection = "asc" | "desc" | "none";

export type TableVariant = "surface" | "plain";

export type TableRootProps = Readonly<{
  label?: string;
  size?: "sm" | "md";
  variant?: TableVariant;
  stickyHeader?: boolean;
  children: ReactNode;
}>;

function Root({ label, size = "md", variant = "surface", stickyHeader = false, children }: TableRootProps) {
  return (
    <div
      className="cairn-TableContainer"
      data-size={size}
      data-sticky-header={stickyHeader || undefined}
      data-variant={variant === "surface" ? undefined : variant}
    >
      <div className="cairn-TableScroll">
        <table aria-label={label} className="cairn-Table">
          {children}
        </table>
      </div>
    </div>
  );
}

export type TableHeaderProps = Readonly<{
  children: ReactNode;
}>;

function Header({ children }: TableHeaderProps) {
  return <thead className="cairn-TableHeader">{children}</thead>;
}

export type TableBodyProps = Readonly<{
  children: ReactNode;
}>;

function Body({ children }: TableBodyProps) {
  return <tbody className="cairn-TableBody">{children}</tbody>;
}

export type TableRowProps = ElementProps<"tr"> &
  Readonly<{
    selected?: boolean;
    interactive?: boolean;
    children: ReactNode;
  }>;

function Row({ selected = false, interactive = false, children, ...props }: TableRowProps) {
  return (
    <tr
      {...props}
      className="cairn-TableRow"
      data-interactive={interactive || props.onClick !== undefined || undefined}
      data-selected={selected || undefined}
    >
      {children}
    </tr>
  );
}

export type TableHeadProps = ElementProps<"th", "align"> &
  Readonly<{
    align?: TableAlign;
    sort?: TableSortDirection;
    onSort?: () => void;
    children?: ReactNode;
  }>;

function Head({ align = "start", sort, onSort, children, ...props }: TableHeadProps) {
  const ariaSort = sort === "asc" ? "ascending" : sort === "desc" ? "descending" : sort === "none" ? "none" : undefined;
  const sortGlyph = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;

  return (
    <th {...props} aria-sort={ariaSort} className="cairn-TableHead" data-align={align} scope="col">
      {onSort === undefined ? (
        children
      ) : (
        <button className="cairn-TableSortButton cairn-Focusable" data-sorted={sort === "asc" || sort === "desc" || undefined} onClick={onSort} type="button">
          <span className="cairn-TableSortLabel">{children}</span>
          <Icon glyph={sortGlyph} size="xs" />
        </button>
      )}
    </th>
  );
}

export type TableCellProps = ElementProps<"td", "align"> &
  Readonly<{
    align?: TableAlign;
    children?: ReactNode;
  }>;

function Cell({ align = "start", children, ...props }: TableCellProps) {
  return (
    <td {...props} className="cairn-TableCell" data-align={align}>
      {children}
    </td>
  );
}

export type TableRowActionsProps = ElementProps<"span"> &
  Readonly<{
    children: ReactNode;
  }>;

function RowActions({ children, ...props }: TableRowActionsProps) {
  return (
    <span {...props} className="cairn-TableRowActions">
      {children}
    </span>
  );
}

export const Table = { Root, Header, Body, Row, Head, Cell, RowActions };
