// Purpose: Renders a compact item with optional activation, removal, and icon-only compact form with tooltip.

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Icon } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";
import type { Hue } from "./internal/variants.js";
import { Tooltip } from "./tooltip.js";

export type ChipProps = ElementProps<"span", "onSelect"> &
  Readonly<{
    hue?: Hue;
    inline?: boolean;
    compact?: boolean;
    disabled?: boolean;
    prefix?: ReactNode;
    onSelect?: () => void;
    onRemove?: () => void;
    removeLabel?: string;
  }>;

export function Chip({
  hue,
  inline = false,
  compact = false,
  disabled = false,
  prefix,
  onSelect,
  onRemove,
  removeLabel = "Remove",
  children,
  ...props
}: ChipProps) {
  const isCompact = compact && prefix !== undefined;
  const removeInPrefix = !isCompact && inline && prefix !== undefined && onRemove !== undefined;
  const label = <span className="cairn-ChipLabel">{children}</span>;
  const compactLabel =
    typeof children === "string"
      ? typeof prefix === "string"
        ? `${prefix}${children}`
        : children
      : undefined;
  const compactTooltip =
    prefix !== undefined ? (
      <>
        {prefix}
        {children}
      </>
    ) : (
      children
    );
  const remove =
    isCompact || onRemove === undefined ? null : (
      <button
        aria-label={removeLabel}
        className="cairn-ChipRemove cairn-Focusable"
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        tabIndex={onSelect !== undefined ? -1 : undefined}
        type="button"
      >
        <Icon glyph={X} size="xs" />
      </button>
    );

  const chip = (
    <span
      {...props}
      className="cairn-Chip"
      data-compact={isCompact || undefined}
      data-disabled={disabled || undefined}
      data-hue={hue}
      data-inline={inline || undefined}
      data-prefixed={prefix !== undefined || undefined}
      data-trailing-remove={onRemove !== undefined && !isCompact && !removeInPrefix ? true : undefined}
    >
      {isCompact ? (
        onSelect === undefined ? (
          <span aria-label={compactLabel} className="cairn-ChipPrefix">
            <span aria-hidden className="cairn-ChipPrefixGlyph">
              {prefix}
            </span>
          </span>
        ) : (
          <button
            aria-label={compactLabel}
            className="cairn-ChipAction cairn-Focusable"
            disabled={disabled}
            onClick={onSelect}
            type="button"
          >
            <span className="cairn-ChipPrefix">
              <span aria-hidden className="cairn-ChipPrefixGlyph">
                {prefix}
              </span>
            </span>
          </button>
        )
      ) : (
        <>
          {prefix === undefined ? null : (
            <span className="cairn-ChipPrefix" data-hover-remove={removeInPrefix || undefined}>
              <span aria-hidden className="cairn-ChipPrefixGlyph">
                {prefix}
              </span>
              {removeInPrefix ? remove : null}
            </span>
          )}
          {onSelect === undefined ? (
            label
          ) : (
            <button className="cairn-ChipAction cairn-Focusable" disabled={disabled} onClick={onSelect} type="button">
              {label}
            </button>
          )}
          {removeInPrefix ? null : remove}
        </>
      )}
    </span>
  );

  return isCompact && children != null ? <Tooltip content={compactTooltip}>{chip}</Tooltip> : chip;
}
