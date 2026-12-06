// Purpose: Renders state and category labels with optional selection and removal actions.

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Icon } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";
import type { Hue, Tone } from "./internal/variants.js";

// A badge colors its label by the state it reports, through tone, or by the category it names,
// through hue; never both. With a prefix and onRemove, hovering swaps the prefix to a remove button
// in place without shifting layout.
export type BadgeProps = ElementProps<"span", "onSelect"> &
  Readonly<
    ({ tone?: Tone; hue?: never } | { hue: Hue; tone?: never }) & {
      size?: "sm" | "md";
      variant?: "tinted" | "subtle";
      disabled?: boolean;
      prefix?: ReactNode;
      onSelect?: () => void;
      onRemove?: () => void;
      removeLabel?: string;
    }
  >;

export function Badge({
  tone = "neutral",
  hue,
  size = "md",
  variant = "tinted",
  disabled = false,
  prefix,
  onSelect,
  onRemove,
  removeLabel = "Remove",
  children,
  ...props
}: BadgeProps) {
  const hoverRemovePrefix = prefix !== undefined && onRemove !== undefined;
  const label = variant === "subtle" ? <span className="cairn-BadgeLabel">{children}</span> : children;
  return (
    <span
      {...props}
      className="cairn-Badge"
      data-disabled={disabled || undefined}
      data-hue={hue}
      data-prefixed={prefix !== undefined || undefined}
      data-removable={onRemove !== undefined || undefined}
      data-size={size}
      data-tone={hue === undefined ? tone : undefined}
      data-variant={variant}
    >
      {prefix === undefined ? null : (
        <span className="cairn-BadgePrefix" data-hover-remove={hoverRemovePrefix || undefined}>
          <span aria-hidden className="cairn-BadgePrefixGlyph">
            {prefix}
          </span>
          {hoverRemovePrefix ? (
            <button
              aria-label={removeLabel}
              className="cairn-BadgeRemove cairn-BadgePrefixRemove cairn-Focusable"
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                onRemove();
              }}
              type="button"
            >
              <Icon glyph={X} size="xs" />
            </button>
          ) : null}
        </span>
      )}
      {onSelect === undefined ? (
        label
      ) : (
        <button className="cairn-BadgeAction cairn-Focusable" disabled={disabled} onClick={onSelect} type="button">
          {label}
        </button>
      )}
      {onRemove !== undefined && !hoverRemovePrefix ? (
        <button
          aria-label={removeLabel}
          className="cairn-BadgeRemove cairn-Focusable"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          type="button"
        >
          <Icon glyph={X} size="xs" />
        </button>
      ) : null}
    </span>
  );
}
