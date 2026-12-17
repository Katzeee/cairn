import { describe, expect, it } from "vitest";

import { highlightLines } from "./highlight.js";

describe("highlightLines", () => {
  it("preserves token styling across multiline string boundaries", () => {
    const lines = highlightLines('value = """\nfirst line\nsecond line\n"""', "python");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toEqual([
      expect.objectContaining({ text: "first line", className: "cairn-SyntaxString" }),
    ]);
    expect(lines[2]).toEqual([
      expect.objectContaining({ text: "second line", className: "cairn-SyntaxString" }),
    ]);
  });

  it("normalizes CRLF line endings and keeps empty lines", () => {
    const lines = highlightLines("alpha\r\n\r\nbeta");
    expect(lines).toEqual([[{ text: "alpha" }], [], [{ text: "beta" }]]);
  });
});
