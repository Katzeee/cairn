import { useContext, useMemo, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";

import type { ElementProps } from "./internal/element-props.js";
import { highlightLines, renderHighlightedSegments, renderHighlightedText, type CodeLanguage } from "./internal/highlight.js";
import { PageViewportContext } from "./internal/page-viewport.js";
import { ScrollRegion } from "./internal/scroll-region.js";
import { textToneAttribute, type TextRole, type TextTone, type Weight } from "./internal/variants.js";

export type { CodeLanguage };

type TypographyProps = Readonly<{
  size?: TextRole;
  weight?: Weight;
  tone?: TextTone;
  align?: "left" | "center" | "right";
  wrap?: "wrap" | "nowrap" | "pretty" | "balance";
  truncate?: boolean;
}>;

type NativeProps<T extends HTMLElement> = Omit<HTMLAttributes<T>, "className" | "style" | "color">;

function typographyAttributes({ size, weight, tone, align, wrap, truncate }: TypographyProps, base: string) {
  return {
    className: truncate ? `${base} cairn-Truncate` : base,
    "data-align": align,
    "data-size": size,
    "data-tone": textToneAttribute(tone),
    "data-weight": weight,
    "data-wrap": wrap,
  };
}

export type TextProps = NativeProps<HTMLElement> & TypographyProps & Readonly<{ as?: "span" | "div" | "label" | "p" }>;

export function Text({ as: Element = "span", size, weight, tone, align, wrap, truncate, ...props }: TextProps) {
  return <Element {...props} {...typographyAttributes({ size, weight, tone, align, wrap, truncate }, "cairn-Text")} />;
}

export type HeadingProps = NativeProps<HTMLHeadingElement> &
  TypographyProps &
  Readonly<{ as?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" }>;

export function Heading({ as: Element = "h2", size = "title", weight, tone, align, wrap, truncate, ...props }: HeadingProps) {
  return <Element {...props} {...typographyAttributes({ size, weight, tone, align, wrap, truncate }, "cairn-Heading")} />;
}

export type CodeProps = ElementProps<"code">;

export function Code(props: CodeProps) {
  return <code {...props} className="cairn-Code" />;
}

export type CodeBlockProps = ElementProps<"code"> &
  Readonly<{
    // Panel frames the block in a bordered box; flush fills a pane edge to edge without card chrome.
    variant?: "panel" | "flush";
    // Wraps long lines to the block's width instead of scrolling sideways.
    wrap?: boolean;
    // Highlights string content using the named grammar.
    language?: CodeLanguage;
    // Header label shown in an integrated bar above the block.
    label?: ReactNode;
    // Utility actions (such as copy or wrap) placed in the block's header bar.
    actions?: ReactNode;
    // Semantic tone for the block, such as "danger" for error output.
    tone?: "neutral" | "danger";
    // Constrains height inside an overlay-scrolled viewport when outside Page.Viewport.
    maxHeight?: "sm" | "md" | "lg";
    // Shows non-selectable line numbers beside content.
    lineNumbers?: boolean;
  }>;

export function CodeBlock({
  "aria-label": ariaLabel,
  children,
  variant = "panel",
  wrap = false,
  language,
  label,
  actions,
  tone = "neutral",
  maxHeight,
  lineNumbers = false,
  ...rest
}: CodeBlockProps) {
  const fillsViewport = useContext(PageViewportContext);
  const source = typeof children === "string" ? children : undefined;
  const lines = useMemo(
    () => (source !== undefined && (language !== undefined || lineNumbers) ? highlightLines(source, language) : null),
    [source, language, lineNumbers],
  );
  const hasHeader = label != null || actions != null;
  const gutterWidth = lines === null ? undefined : `${Math.max(2, String(lines.length).length)}ch`;
  const body =
    lines === null ? (
      children
    ) : lineNumbers ? (
      <span className="cairn-CodeBlockLines" style={{ "--code-gutter-width": gutterWidth } as CSSProperties}>
        {lines.map((segments, index) => (
          <span className="cairn-CodeBlockLine" key={index}>
            <span aria-hidden className="cairn-CodeBlockLineNumber">
              {index + 1}
            </span>
            <span className="cairn-CodeBlockLineText">
              {segments.length > 0 ? renderHighlightedSegments(segments) : " "}
            </span>
          </span>
        ))}
      </span>
    ) : (
      renderHighlightedText(lines)
    );

  return (
    <PageViewportContext.Provider value={false}>
      <div
        className="cairn-CodeBlock"
        data-fill={fillsViewport || undefined}
        data-tone={tone === "neutral" ? undefined : tone}
        data-variant={variant === "panel" ? undefined : variant}
      >
        {hasHeader ? (
          <div className="cairn-CodeBlockHeader">
            <div className="cairn-CodeBlockLabel">{label}</div>
            {actions == null ? null : <div className="cairn-CodeBlockActions">{actions}</div>}
          </div>
        ) : null}
        <ScrollRegion autoHeight={!fillsViewport} constrainInline={wrap} maxHeight={fillsViewport ? undefined : maxHeight}>
          <pre aria-label={ariaLabel} className="cairn-CodeBlockPre" data-wrap={wrap || undefined} tabIndex={0}>
            <code {...rest} data-code-language={language}>
              {body}
            </code>
          </pre>
        </ScrollRegion>
      </div>
    </PageViewportContext.Provider>
  );
}

export type KbdProps = ElementProps<"kbd">;

export function Kbd(props: KbdProps) {
  return <kbd {...props} className="cairn-Kbd" />;
}