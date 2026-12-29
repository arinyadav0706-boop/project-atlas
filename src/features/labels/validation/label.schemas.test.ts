import { describe, expect, it } from "vitest";
import { labelListQuerySchema } from "./label.schemas";
import { labelsUrl } from "@/features/labels/lib/label-search";

// GET /labels's query (17_labels BR-9, Validation; FILT-29).

describe("labelListQuerySchema", () => {
  it("defaults to a page of 50", () => {
    expect(labelListQuerySchema.parse({})).toEqual({ take: 50 });
  });

  it("trims the words and dedupes the ids", () => {
    expect(labelListQuerySchema.parse({ q: " api ", ids: "a, b,,a", take: "10" })).toEqual({
      q: "api",
      ids: ["a", "b"],
      take: 10,
    });
  });

  it("refuses a NUL, long words, too many ids and a size out of range", () => {
    expect(labelListQuerySchema.safeParse({ q: "a\u0000" }).success).toBe(false);
    expect(labelListQuerySchema.safeParse({ q: "x".repeat(51) }).success).toBe(false);
    const ids = Array.from({ length: 51 }, (_, i) => `id${i}`).join(",");
    expect(labelListQuerySchema.safeParse({ ids }).success).toBe(false);
    expect(labelListQuerySchema.safeParse({ take: "101" }).success).toBe(false);
  });
});

describe("labelsUrl", () => {
  it("leaves the defaults out", () => {
    expect(labelsUrl()).toBe("/api/labels");
    expect(labelsUrl({ q: "ops", ids: ["x", null] })).toBe("/api/labels?q=ops&ids=x");
  });
});
