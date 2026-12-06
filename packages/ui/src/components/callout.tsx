// Purpose: Composes inline notices and the actions that resolve them.

import type { ReactNode } from "react";

import { Button } from "./button.js";
import { Icon as Glyph, type IconGlyph } from "./icon.js";
import type { ElementProps } from "./internal/element-props.js";
import type { ActionPriority, Tone } from "./internal/variants.js";

export type CalloutRootProps = ElementProps<"div"> & Readonly<{ tone?: Tone }>;

function Root({ tone = "neutral", role, children, ...props }: CalloutRootProps) {
  return (
    <div
      {...props}
      className="cairn-Callout"
      data-tone={tone}
      role={role ?? (tone === "danger" ? "alert" : "status")}
    >
      {children}
    </div>
  );
}

function Icon(props: ElementProps<"div">) {
  return <div {...props} aria-hidden className="cairn-CalloutIcon" />;
}

function Body(props: ElementProps<"div">) {
  return <div {...props} className="cairn-CalloutBody" />;
}

function Title(props: ElementProps<"p">) {
  return <p {...props} className="cairn-CalloutTitle" />;
}

function Text(props: ElementProps<"p">) {
  return <p {...props} className="cairn-CalloutText" />;
}

// Actions sit under titled callouts. A titleless notice can place them next to the text when it has room.
function Actions({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="cairn-CalloutActions">{children}</div>;
}

export type CalloutActionProps = Readonly<{
  label: string;
  icon?: IconGlyph;
  onSelect: () => void;
  // A callout emphasizes its primary action; it has no overflow for secondary ones.
  priority?: Exclude<ActionPriority, "secondary">;
  disabled?: boolean;
}>;

function Action({ label, icon, onSelect, priority = "default", disabled }: CalloutActionProps) {
  return (
    <Button disabled={disabled} onClick={onSelect} size="sm" variant={priority === "primary" ? "secondary" : "ghost"}>
      {icon === undefined ? null : <Glyph glyph={icon} size="sm" />}
      {label}
    </Button>
  );
}

export const Callout = { Root, Icon, Body, Title, Text, Actions, Action };
