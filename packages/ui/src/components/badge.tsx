import type { ElementProps } from "./internal/element-props.js";
import type { Hue, Tone } from "./internal/variants.js";

// A badge colors its label by the state it reports, through tone, or by the category it names,
// through hue; never both.
export type BadgeProps = ElementProps<"span"> &
  Readonly<({ tone?: Tone; hue?: never } | { hue: Hue; tone?: never }) & { size?: "sm" | "md" }>;

export function Badge({ tone = "neutral", hue, size = "md", ...props }: BadgeProps) {
  return <span {...props} className="cairn-Badge" data-hue={hue} data-size={size} data-tone={hue === undefined ? tone : undefined} />;
}
