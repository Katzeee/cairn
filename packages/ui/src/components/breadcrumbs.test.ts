// Purpose: Guards breadcrumb middle-item partitioning across boundary counts and uncollapsed trails.

import { describe, expect, it } from "vitest";

import { partitionBreadcrumbs, type BreadcrumbItem } from "./breadcrumbs.js";

const trail = (...labels: string[]): readonly BreadcrumbItem[] => labels.map((label) => ({ label }));

describe("partitionBreadcrumbs", () => {
  it("keeps every item in start when collapse bounds are omitted", () => {
    const result = partitionBreadcrumbs(trail("Home", "Schema", "#Task", "Status", "Options"));
    expect(result.start.map((entry) => entry.item.label)).toEqual(["Home", "Schema", "#Task", "Status", "Options"]);
    expect(result.middle).toEqual([]);
    expect(result.end).toEqual([]);
  });

  it("splits long trails into start, collapsible middle, and end segments", () => {
    const result = partitionBreadcrumbs(trail("Home", "Schema", "#Task", "Status", "Options"), 1, 2);
    expect(result.start.map((entry) => entry.item.label)).toEqual(["Home"]);
    expect(result.middle.map((entry) => entry.item.label)).toEqual(["Schema", "#Task"]);
    expect(result.end.map((entry) => entry.item.label)).toEqual(["Status", "Options"]);
  });

  it("produces no middle items when total length fits within start and end counts", () => {
    const result = partitionBreadcrumbs(trail("Home", "Status", "Options"), 1, 2);
    expect(result.start.map((entry) => entry.item.label)).toEqual(["Home"]);
    expect(result.middle).toEqual([]);
    expect(result.end.map((entry) => entry.item.label)).toEqual(["Status", "Options"]);
  });

  it("preserves original indices so current-item fallback stays accurate", () => {
    const result = partitionBreadcrumbs(trail("A", "B", "C", "D"), 1, 1);
    expect(result.start[0]?.index).toBe(0);
    expect(result.middle.map((entry) => entry.index)).toEqual([1, 2]);
    expect(result.end[0]?.index).toBe(3);
  });
});
