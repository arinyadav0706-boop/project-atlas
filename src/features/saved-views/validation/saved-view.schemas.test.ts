import { describe, expect, it } from "vitest";
import {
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
