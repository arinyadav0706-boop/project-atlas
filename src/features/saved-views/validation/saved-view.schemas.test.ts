import { describe, expect, it } from "vitest";
import {
  savedViewListQuerySchema,
  createSavedViewSchema,
  issueGroupsQuerySchema,
  parseGroupParam,
  updateSavedViewSchema,
} from "./saved-view.schemas";

// A view's grouping (22_saved_views BR-21, ADR-0099).

describe("a saved view's group", () => {
  it("defaults to null, the flat list, so an old client's save keeps today's behaviour", () => {
    expect(createSavedViewSchema.parse({ name: "Mine", filter: {} }).group).toBeNull();
  });

  it("accepts assignee or priority, and refuses anything else", () => {
    expect(createSavedViewSchema.parse({ name: "By whom", filter: {}, group: "assignee" }).group).toBe("assignee");
    expect(createSavedViewSchema.safeParse({ name: "X", filter: {}, group: "status" }).success).toBe(false);
    expect(createSavedViewSchema.safeParse({ name: "X", filter: {}, group: "none" }).success).toBe(false);
  });

  it("can be cleared or left alone on update", () => {
    expect(updateSavedViewSchema.parse({ group: null })).toEqual({ group: null });
    expect(updateSavedViewSchema.parse({ name: "Renamed" })).not.toHaveProperty("group");
  });
});

describe("the workspace's group param", () => {
  it("reads the two words and treats anything else, none included, as flat", () => {
    expect(parseGroupParam("assignee")).toBe("assignee");
    expect(parseGroupParam("priority")).toBe("priority");
    expect(parseGroupParam("none")).toBeNull();
    expect(parseGroupParam("status")).toBeNull();
    expect(parseGroupParam(null)).toBeNull();
  });

  it("requires `by` on the grouped read", () => {
    expect(issueGroupsQuerySchema.safeParse({}).success).toBe(false);
    expect(issueGroupsQuerySchema.parse({ by: "priority", key: "HIGH" })).toEqual({ by: "priority", key: "HIGH", groupOffset: 0 });
  });

  it("reads the groups already shown as a whole, non-negative offset (FILT-14)", () => {
    expect(issueGroupsQuerySchema.parse({ by: "assignee", groupOffset: "30" }).groupOffset).toBe(30);
    expect(issueGroupsQuerySchema.safeParse({ by: "assignee", groupOffset: "-1" }).success).toBe(false);
    expect(issueGroupsQuerySchema.safeParse({ by: "assignee", groupOffset: "2.5" }).success).toBe(false);
  });
});

describe("GET /saved-views's query (BR-16a, FILT-29)", () => {
  it("defaults to a page of 50 and trims the words", () => {
    expect(savedViewListQuerySchema.parse({})).toEqual({ take: 50 });
    expect(savedViewListQuerySchema.parse({ q: "  mine ", take: "20" })).toEqual({ q: "mine", take: 20 });
  });

  it("refuses a NUL, long words and a size out of range", () => {
    expect(savedViewListQuerySchema.safeParse({ q: "a\u0000b" }).success).toBe(false);
    expect(savedViewListQuerySchema.safeParse({ q: "x".repeat(81) }).success).toBe(false);
    expect(savedViewListQuerySchema.safeParse({ take: "0" }).success).toBe(false);
    expect(savedViewListQuerySchema.safeParse({ take: "101" }).success).toBe(false);
  });

  it("reads the chosen ids once each, at most 20 (FILT-32)", () => {
    expect(savedViewListQuerySchema.parse({ ids: "a, b,,a" })).toEqual({ take: 50, ids: ["a", "b"] });
    const many = Array.from({ length: 21 }, (_, i) => `v${i}`).join(",");
    expect(savedViewListQuerySchema.safeParse({ ids: many }).success).toBe(false);
  });
});

// The project Issues page's Recently resolved sort is not storable yet: the
// `SavedViewSort` enum has no such value, so a save would reach Postgres and
// fail there (22_saved_views BR-6, FILT-35).
describe("a saved view's sort", () => {
  it("refuses RESOLVED_DESC with a 422-shaped error rather than a database one", () => {
    expect(createSavedViewSchema.safeParse({ name: "X", filter: {}, sort: "RESOLVED_DESC" }).success).toBe(false);
    expect(updateSavedViewSchema.safeParse({ sort: "RESOLVED_DESC" }).success).toBe(false);
    expect(createSavedViewSchema.parse({ name: "X", filter: {}, sort: "DUE_DATE_DESC" }).sort).toBe("DUE_DATE_DESC");
  });
});
