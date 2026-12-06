import { X } from "lucide-react";

import { Icon } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";
import type { Hue, Tone } from "./internal/variants.js";

// A badge colors its label by the state it reports, through tone, or by the category it names,
// through hue; never both. Optional select and remove actions let tags open or detach in place.
export type BadgeProps = ElementProps<"span", "onSelect"> &
  Readonly<
    ({ tone?: Tone; hue?: never } | { hue: Hue; tone?: never }) & {
      size?: "sm" | "md";
      disabled?: boolean;
      onSelect?: () => void;
      onRemove?: () => void;
      removeLabel?: string;
    }
  >;

export function Badge({
  tone = "neutral",
  hue,
  size = "md",
  disabled = false,
  onSelect,
  onRemove,
  removeLabel = "Remove",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      {...props}
      className="cairn-Badge"
      data-disabled={disabled || undefined}
      data-hue={hue}
      data-removable={onRemove !== undefined || undefined}
      data-size={size}
      data-tone={hue === undefined ? tone : undefined}
    >
      {onSelect === undefined ? (
        children
      ) : (
        <button className="cairn-BadgeAction cairn-Focusable" disabled={disabled} onClick={onSelect} type="button">
          {children}
        </button>
      )}
      {onRemove === undefined ? null : (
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
      )}
    </span>
  );
}
