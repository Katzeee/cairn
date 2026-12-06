// Purpose: Renders passive labels for a state or category.

import type { ElementProps } from "./internal/element-props.js";
import type { Hue, Tone } from "./internal/variants.js";

export type BadgeProps = ElementProps<"span"> &
  Readonly<({ tone?: Tone; hue?: never } | { hue: Hue; tone?: never }) & { size?: "sm" | "md" }>;

export function Badge({ tone = "neutral", hue, size = "md", children, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className="cairn-Badge"
      data-hue={hue}
      data-size={size}
      data-tone={hue === undefined ? tone : undefined}
    >
      {size === "sm" ? <span className="cairn-BadgeLabel">{children}</span> : children}
    </span>
  );
}
