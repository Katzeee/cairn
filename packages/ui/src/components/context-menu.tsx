// Purpose: Provides Cairn's pointer-anchored menus and attaches them to existing controls.

import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import type { ReactElement, ReactNode } from "react";

import { usePortalContainer } from "./internal/portal-container.js";
import { CheckboxItem, Group, Item, Label, RadioGroup, RadioItem, Separator, Sub, SubTrigger } from "./internal/menu-parts.js";

export type ContextMenuRootProps = Readonly<{
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}>;

function Root({ open, defaultOpen, onOpenChange, children }: ContextMenuRootProps) {
  return (
    <BaseContextMenu.Root defaultOpen={defaultOpen} onOpenChange={onOpenChange} open={open}>
      {children}
    </BaseContextMenu.Root>
  );
}

function Trigger({ children }: Readonly<{ children: ReactElement }>) {
  return <BaseContextMenu.Trigger data-context-menu-trigger="" render={children} />;
}

function Content({ children }: Readonly<{ children: ReactNode }>) {
  const { anchorRef, container } = usePortalContainer();
  return (
    <>
      <span hidden ref={anchorRef} />
      <BaseContextMenu.Portal container={container}>
        <BaseContextMenu.Positioner className="cairn-Positioner">
          <BaseContextMenu.Popup className="cairn-Popup">{children}</BaseContextMenu.Popup>
        </BaseContextMenu.Positioner>
      </BaseContextMenu.Portal>
    </>
  );
}

// Attaches a menu to a component's existing DOM element without wrapping its layout or descendants.
export function ContextMenuAnchor({
  children,
  menu,
  onOpenChange,
}: Readonly<{ children: ReactElement; menu?: ReactNode; onOpenChange?: (open: boolean) => void }>) {
  if (menu == null) return children;
  return (
    <Root onOpenChange={onOpenChange}>
      <Trigger>{children}</Trigger>
      <Content>{menu}</Content>
    </Root>
  );
}

export const ContextMenu = {
  Root,
  Trigger,
  Content,
  Item,
  CheckboxItem,
  RadioGroup,
  RadioItem,
  Label,
  Group,
  Separator,
  Sub,
  SubTrigger,
  SubContent: Content,
};
