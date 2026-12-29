import { describe, expect, it } from "vitest";
import {
  MAX_KEYED_GROUPS,
  SEARCH_GROUP_BATCH,
  capKeyedGroups,
  groupBatchSize,
  groupKeyOutsideFilter,
  narrowToGroup,
  orderKeyedGroups,
  showMoreGroupsLabel,
} from "./issue-grouping";

// Shared by the project Issues page and the workspace (04_issues BR-19, ADR-0099).

describe("orderKeyedGroups", () => {
  it("puts the most-loaded person first, ties by id, Unassigned last", () => {
    const ordered = orderKeyedGroups("assignee", [
      { key: null, total: 9 },
      { key: "b", total: 2 },
      { key: "a", total: 2 },
      { key: "c", total: 5 },
    ]);
    expect(ordered.map((g) => g.key)).toEqual(["c", "a", "b", null]);
  });

  it("orders priorities most urgent first, whatever the totals", () => {
    const ordered = orderKeyedGroups("priority", [
      { key: "LOW", total: 9 },
      { key: "HIGHEST", total: 1 },
      { key: "MEDIUM", total: 3 },
    ]);
    expect(ordered.map((g) => g.key)).toEqual(["HIGHEST", "MEDIUM", "LOW"]);
  });
});

describe("capKeyedGroups (FILT-14)", () => {
  it("reads the first MAX_KEYED_GROUPS and counts the rest", () => {
    const groups = Array.from({ length: MAX_KEYED_GROUPS + 2 }, (_, i) => ({ key: `u${i}`, total: 1 }));
    const { read, more } = capKeyedGroups(groups);
    expect(read).toHaveLength(MAX_KEYED_GROUPS);
    expect(more).toBe(2);
  });

  it("reads the next batch from an offset, in the same order, and nothing past the end", () => {
    const groups = Array.from({ length: MAX_KEYED_GROUPS * 2 + 5 }, (_, i) => ({ key: `u${i}`, total: 1 }));
    const second = capKeyedGroups(groups, MAX_KEYED_GROUPS);
    expect(second.read.map((g) => g.key)).toEqual(groups.slice(MAX_KEYED_GROUPS, MAX_KEYED_GROUPS * 2).map((g) => g.key));
    expect(second.more).toBe(5);
    expect(capKeyedGroups(groups, MAX_KEYED_GROUPS * 2)).toMatchObject({ more: 0 });
    expect(capKeyedGroups(groups, 999)).toEqual({ read: [], more: 0 });
  });

  it("labels the next batch, never more than one request reads", () => {
    expect(showMoreGroupsLabel(1)).toBe("Show 1 more group");
    expect(showMoreGroupsLabel(4)).toBe("Show 4 more groups");
    expect(showMoreGroupsLabel(470)).toBe(`Show ${MAX_KEYED_GROUPS} more groups`);
  });
});

describe("a smaller batch while a search is on (FILT-30)", () => {
  it("reads SEARCH_GROUP_BATCH groups under a search, MAX_KEYED_GROUPS otherwise", () => {
    expect(groupBatchSize({ search: "module 1" })).toBe(SEARCH_GROUP_BATCH);
    expect(groupBatchSize({})).toBe(MAX_KEYED_GROUPS);
    // Blank is no search: the list isn't narrowed, so neither is the batch.
    expect(groupBatchSize({ search: "   " })).toBe(MAX_KEYED_GROUPS);
  });

  it("slices the same ordered list, so the small batches join up to the full list", () => {
    const groups = Array.from({ length: 25 }, (_, i) => ({ key: `u${i}`, total: 1 }));
    const batches = [0, 10, 20].map((offset) => capKeyedGroups(groups, offset, SEARCH_GROUP_BATCH));
    expect(batches.map((b) => b.more)).toEqual([15, 5, 0]);
    expect(batches.flatMap((b) => b.read)).toEqual(capKeyedGroups(groups).read);
  });

  it("labels the next small batch", () => {
    expect(showMoreGroupsLabel(470, SEARCH_GROUP_BATCH)).toBe(`Show ${SEARCH_GROUP_BATCH} more groups`);
    expect(showMoreGroupsLabel(3, SEARCH_GROUP_BATCH)).toBe("Show 3 more groups");
  });
});

describe("narrowToGroup", () => {
  it("names the person, replacing any Unassigned term", () => {
    expect(narrowToGroup("assignee", { unassigned: true, due: "TODAY" }, "u1")).toEqual({
      due: "TODAY",
      assigneeId: "u1",
      unassigned: undefined,
    });
  });

  it("turns the null key into Unassigned", () => {
    expect(narrowToGroup("assignee", { assigneeId: "u1" }, null)).toEqual({ assigneeId: undefined, unassigned: true });
  });

  it("sets the priority", () => {
    expect(narrowToGroup("priority", { openOnly: true }, "HIGH")).toEqual({ openOnly: true, priority: "HIGH" });
  });
});

describe("groupKeyOutsideFilter (22_saved_views BR-2a)", () => {
  it("flags a key the filter's own term already excludes", () => {
    expect(groupKeyOutsideFilter("assignee", { assigneeId: "a" }, "b")).toBe(true);
    expect(groupKeyOutsideFilter("assignee", { assigneeId: "a" }, null)).toBe(true);
    expect(groupKeyOutsideFilter("assignee", { unassigned: true }, "a")).toBe(true);
    expect(groupKeyOutsideFilter("priority", { priority: "HIGH" }, "LOW")).toBe(true);
  });

  it("lets through the filter's own value and any key when the field is free", () => {
    expect(groupKeyOutsideFilter("assignee", { assigneeId: "a" }, "a")).toBe(false);
    expect(groupKeyOutsideFilter("assignee", { unassigned: true }, null)).toBe(false);
    expect(groupKeyOutsideFilter("assignee", { priority: "HIGH" }, "b")).toBe(false);
    expect(groupKeyOutsideFilter("priority", { priority: "HIGH" }, "HIGH")).toBe(false);
    expect(groupKeyOutsideFilter("priority", { assigneeId: "a" }, "LOW")).toBe(false);
  });
});
