import { describe, expect, it } from "vitest";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";
import { mergeFilterNames, panelLists } from "./panel-lists";

function view(id: string, ownerId: string): SavedViewDto {
  return {
    id,
    name: id,
    filter: {},
    sort: "UPDATED_DESC",
    group: null,
    visibility: ownerId === "me" ? "PRIVATE" : "SHARED",
    owner: { id: ownerId, name: ownerId, avatarUrl: null },
    canEdit: ownerId === "me",
    filterCorrupt: false,
  };
}

describe("panelLists (ADR-0069 §1)", () => {
  it("splits mine from shared and bounds each", () => {
    const views = [
      ...Array.from({ length: 11 }, (_, i) => view(`m${i}`, "me")),
      ...Array.from({ length: 7 }, (_, i) => view(`s${i}`, "priya")),
    ];
    const lists = panelLists(views, "me");
    expect(lists.mine).toHaveLength(11);
    expect(lists.mineShown.map((v) => v.id)).toEqual(["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
    expect(lists.shared).toHaveLength(7);
    expect(lists.sharedShown).toHaveLength(5);
  });
});

describe("panelLists with the page's counts (BR-16a, FILT-29)", () => {
  it("reads the totals, not the page's length, for View all", () => {
    const views = [view("m0", "me"), view("s0", "priya")];
    const lists = panelLists(views, "me", { mine: 40, shared: 12 });
    expect(lists.mineTotal).toBe(40);
    expect(lists.sharedTotal).toBe(12);
  });

  it("never counts fewer than it holds (the open view past a page)", () => {
    const views = [view("m0", "me"), view("m1", "me")];
    expect(panelLists(views, "me", { mine: 1, shared: 0 }).mineTotal).toBe(2);
    expect(panelLists(views, "me").sharedTotal).toBe(0);
  });
});

describe("mergeFilterNames (BR-14c, BR-16a)", () => {
  const empty = { sprints: {}, teams: {}, issues: {}, labels: {}, components: {}, people: {} };

  it("adds the names a View all page brought, the page's own winning", () => {
    const base = { ...empty, labels: { l1: "backend" } };
    const more = { ...empty, labels: { l1: "renamed", l2: "api" }, sprints: { s1: "Sprint 4" } };
    expect(mergeFilterNames(base, more)).toEqual({
      ...empty,
      labels: { l1: "backend", l2: "api" },
      sprints: { s1: "Sprint 4" },
    });
  });

  it("is the page's names when nothing more came", () => {
    expect(mergeFilterNames(empty, null)).toBe(empty);
  });
});
