import { describe, expect, it } from "vitest";
import { labelListQuerySchema, labelTableQuerySchema } from "./label.schemas";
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

describe("labelTableQuerySchema (BR-10, FILT-32)", () => {
  it("defaults to the first page of ten", () => {
    expect(labelTableQuerySchema.parse({})).toEqual({ page: 1, pageSize: 10 });
  });

  it("reads the URL's words, page and size", () => {
    expect(labelTableQuerySchema.parse({ q: " api ", page: "3", pageSize: "25" })).toEqual({
      q: "api",
      page: 3,
      pageSize: 25,
    });
  });

  it("reads the default for a hand-edited value instead of failing the page", () => {
    expect(labelTableQuerySchema.parse({ q: "a\u0000b", page: "-2", pageSize: "13" })).toEqual({
      q: undefined,
      page: 1,
      pageSize: 10,
    });
    expect(labelTableQuerySchema.parse({ page: "x", pageSize: "1000" })).toEqual({ page: 1, pageSize: 10 });
  });
});
