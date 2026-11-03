import { useCallback, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

// A pane beside the content that the user may widen or narrow. The pane's width is clamped to its
// range and to what the region leaves the content beside it.
export type PaneWidth = Readonly<{ initial: number; min: number; max: number }>;

export type ResizableProps = Readonly<{
  // Lets the user drag the edge between the panes, or move it with the arrow keys.
  resizable?: boolean;
  // The width the pane opens at, in pixels, such as one the application remembered.
  defaultWidth?: number;
  onWidthChange?: (width: number) => void;
}>;

const keyStep = 16;
// What the content beside a resized pane always keeps.
const contentRoom = 320;

export function usePaneWidth(range: PaneWidth, { defaultWidth, onWidthChange }: ResizableProps) {
  const [width, setWidth] = useState(defaultWidth ?? range.initial);
  const resize = useCallback(
    (next: number, region: number) => {
      const clamped = Math.round(Math.max(range.min, Math.min(next, range.max, region - contentRoom)));
      setWidth(clamped);
      onWidthChange?.(clamped);
    },
    [range.min, range.max, onWidthChange],
  );
  return { width, resize };
}

// The edge between two panes. The pane it resizes lies at the region's start or end edge.
export function ResizeHandle({
  label,
  edge,
  width,
  range,
  region,
  resize,
}: Readonly<{
  label: string;
  edge: "start" | "end";
  width: number;
  range: PaneWidth;
  region: RefObject<HTMLElement | null>;
  resize: (width: number, region: number) => void;
}>) {
  const [dragging, setDragging] = useState(false);
  const measure = () => region.current?.getBoundingClientRect();
  const widthAt = (clientX: number) => {
    const box = measure();
    if (box === undefined) return width;
    return edge === "start" ? clientX - box.left : box.right - clientX;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging) resize(widthAt(event.clientX), measure()?.width ?? Infinity);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const grow = edge === "start" ? 1 : -1;
    const next =
      event.key === "ArrowRight" ? width + keyStep * grow
      : event.key === "ArrowLeft" ? width - keyStep * grow
      : event.key === "Home" ? range.min
      : event.key === "End" ? range.max
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    resize(next, measure()?.width ?? Infinity);
  };
  return (
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={range.max}
      aria-valuemin={range.min}
      aria-valuenow={width}
      className="cairn-ResizeHandle"
      data-dragging={dragging || undefined}
      data-edge={edge}
      onKeyDown={onKeyDown}
      onLostPointerCapture={() => setDragging(false)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={() => setDragging(false)}
      role="separator"
      tabIndex={0}
    />
  );
}
