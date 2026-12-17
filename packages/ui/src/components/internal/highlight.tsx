import { Fragment, type ReactNode } from "react";
import { refractor } from "refractor/core";
import bash from "refractor/bash";
import csharp from "refractor/csharp";
import css from "refractor/css";
import json from "refractor/json";
import powershell from "refractor/powershell";
import python from "refractor/python";
import tsx from "refractor/tsx";

refractor.register(bash);
refractor.register(csharp);
refractor.register(css);
refractor.register(json);
refractor.register(powershell);
refractor.register(python);
refractor.register(tsx);

export type CodeLanguage = "bash" | "csharp" | "css" | "json" | "powershell" | "python" | "tsx";

type HighlightedNode = ReturnType<typeof refractor.highlight>["children"][number];

const tokenStyles: Readonly<Record<string, string>> = {
  comment: "cairn-SyntaxComment",
  "plain-text": "cairn-SyntaxText",
  imports: "cairn-SyntaxText",
  punctuation: "cairn-SyntaxPunctuation",
  operator: "cairn-SyntaxPunctuation",
  "interpolation-punctuation": "cairn-SyntaxPunctuation",
  "class-name": "cairn-SyntaxTag",
  class: "cairn-SyntaxTag",
  function: "cairn-SyntaxTag",
  "maybe-class-name": "cairn-SyntaxTag",
  selector: "cairn-SyntaxTag",
  "pseudo-class": "cairn-SyntaxTag",
  tag: "cairn-SyntaxTag",
  "attr-name": "cairn-SyntaxAttribute",
  parameter: "cairn-SyntaxAttribute",
  property: "cairn-SyntaxAttribute",
  variable: "cairn-SyntaxAttribute",
  important: "cairn-SyntaxKeyword",
  keyword: "cairn-SyntaxKeyword",
  module: "cairn-SyntaxKeyword",
  rule: "cairn-SyntaxKeyword",
  builtin: "cairn-SyntaxTag",
  "attr-value": "cairn-SyntaxString",
  string: "cairn-SyntaxString",
  "triple-quoted-string": "cairn-SyntaxString",
  boolean: "cairn-SyntaxLiteral",
  color: "cairn-SyntaxLiteral",
  number: "cairn-SyntaxLiteral",
  unit: "cairn-SyntaxLiteral",
};

export type HighlightedSegment = Readonly<{
  text: string;
  className?: string;
  tokens?: string;
}>;

function collectSegments(
  nodes: readonly HighlightedNode[],
  inheritedClass: string | undefined,
  inheritedTokens: string | undefined,
  lines: HighlightedSegment[][],
) {
  for (const node of nodes) {
    if (node.type === "text") {
      const parts = node.value.split("\n");
      for (const [index, part] of parts.entries()) {
        if (index > 0) lines.push([]);
        const current = lines.at(-1);
        if (part.length > 0 && current !== undefined) {
          current.push({ text: part, className: inheritedClass, tokens: inheritedTokens });
        }
      }
      continue;
    }
    if (node.type !== "element") continue;
    const classes = Array.isArray(node.properties.className) ? node.properties.className.map(String) : [];
    const tokens = classes.filter((name) => name !== "token");
    const className = tokens.map((name) => tokenStyles[name]).find(Boolean) ?? inheritedClass;
    const tokenLabel = tokens.length > 0 ? tokens.join(" ") : inheritedTokens;
    collectSegments(node.children, className, tokenLabel, lines);
  }
}

export function highlightLines(source: string, language?: CodeLanguage): readonly (readonly HighlightedSegment[])[] {
  const normalized = source.replaceAll("\r\n", "\n");
  if (!language) {
    return normalized.split("\n").map((line) => (line.length > 0 ? [{ text: line }] : []));
  }
  const lines: HighlightedSegment[][] = [[]];
  collectSegments(refractor.highlight(normalized, language).children, undefined, undefined, lines);
  return lines;
}

export function renderHighlightedSegments(segments: readonly HighlightedSegment[]): ReactNode {
  return segments.map((segment, index) =>
    segment.className || segment.tokens ? (
      <span className={segment.className} data-syntax-token={segment.tokens} key={index}>
        {segment.text}
      </span>
    ) : (
      segment.text
    ),
  );
}

export function renderHighlightedText(lines: readonly (readonly HighlightedSegment[])[]): ReactNode {
  return lines.map((segments, index) => (
    <Fragment key={index}>
      {renderHighlightedSegments(segments)}
      {index < lines.length - 1 ? "\n" : null}
    </Fragment>
  ));
}
