// Purpose: Renders a compact item with optional activation and removal.

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Icon } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";
import type { Hue } from "./internal/variants.js";

export type ChipProps = ElementProps<"span", "onSelect"> &
  Readonly<{
    hue?: Hue;
    inline?: boolean;
    disabled?: boolean;
    prefix?: ReactNode;
    onSelect?: () => void;
    onRemove?: () => void;
    removeLabel?: string;
  }>;

export function Chip({
  hue,
  inline = false,
  disabled = false,
  prefix,
  onSelect,
  onRemove,
  removeLabel = "Remove",
  children,
  ...props
}: ChipProps) {
  const removeInPrefix = inline && prefix !== undefined && onRemove !== undefined;
  const label = <span className="cairn-ChipLabel">{children}</span>;
  const remove = onRemove === undefined ? null : (
    <button
      aria-label={removeLabel}
      className="cairn-ChipRemove cairn-Focusable"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onRemove();
      }}
      type="button"
    >
      <Icon glyph={X} size="xs" />
    </button>
  );

  return (
    <span
      {...props}
      className="cairn-Chip"
      data-disabled={disabled || undefined}
      data-hue={hue}
      data-inline={inline || undefined}
      data-prefixed={prefix !== undefined || undefined}
      data-trailing-remove={onRemove !== undefined && !removeInPrefix ? true : undefined}
    >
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
    </span>
  );
}
