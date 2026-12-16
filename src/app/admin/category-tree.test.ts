import { describe, expect, it } from "vitest";
import { categoryKey, categoryRows, filterRows } from "./category-tree";

const life = { id: 6, name: "Life", parent: 0 };
const family = { id: 18, name: "Family", parent: 6 };
const women = { id: 16, name: "Women", parent: 6 };
const opinion = { id: 3, name: "Opinion", parent: 0 };
const views = { id: 30, name: "Views", parent: 3 };
const deep = { id: 31, name: "Deep", parent: 30 };

describe("categoryRows", () => {
  it("lists each category with its sub-categories under it, by name", () => {
    const rows = categoryRows([women, views, life, opinion, family]);
    expect(rows.map((r) => [r.category.name, r.depth])).toEqual([["Life", 0], ["Family", 1], ["Women", 1], ["Opinion", 0], ["Views", 1]]);
  });

  it("nests as deep as the data goes and keeps the parents above each row", () => {
    const rows = categoryRows([deep, opinion, views]);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2]);
    expect(rows[2].ancestors).toEqual([3, 30]);
  });

  it("shows a category whose parent is not in the list at the top level", () => {
    const rows = categoryRows([{ id: 9, name: "Orphan", parent: 999 }, life]);
    expect(rows.map((r) => [r.category.name, r.depth])).toEqual([["Life", 0], ["Orphan", 0]]);
  });

  it("does not loop or lose categories when parents point at each other", () => {
    const rows = categoryRows([{ id: 1, name: "A", parent: 2 }, { id: 2, name: "B", parent: 1 }, { id: 3, name: "C", parent: 3 }]);
    expect(rows.map((r) => r.category.id).sort()).toEqual([1, 2, 3]);
  });
});

describe("filterRows", () => {
  const rows = categoryRows([life, family, women, opinion, views]);

  it("returns everything for an empty search", () => {
    expect(filterRows(rows, "  ")).toHaveLength(5);
  });

  it("keeps a match's parent above it, ignoring case", () => {
    expect(filterRows(rows, "FAM").map((r) => r.category.name)).toEqual(["Life", "Family"]);
  });

  it("keeps a matching parent without its other children", () => {
    expect(filterRows(rows, "opinion").map((r) => r.category.name)).toEqual(["Opinion"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterRows(rows, "zzz")).toEqual([]);
  });
});

describe("categoryKey", () => {
  it("treats the same ids in any order as one choice", () => {
    expect(categoryKey([18, 6, 3])).toBe(categoryKey([3, 18, 6]));
    expect(categoryKey([18])).not.toBe(categoryKey([18, 6]));
  });
});
