import { describe, expect, it } from "vitest";
import { matchByName, searchIsCurrent, searchParams, searchView } from "./paged-search";

// The shared picker decisions behind the label pickers and the View all
// dialog (FILT-29), the epic pickers' pattern (PERF-30).

const a = { id: "a", name: "Backend" };
const b = { id: "b", name: "billing" };
const c = { id: "c", name: "Frontend" };

describe("searchParams", () => {
  it("leaves out empty values and the default size", () => {
    expect(searchParams({}, 50)).toBe("");
    expect(searchParams({ q: "  ", ids: [null, undefined, ""], take: 50 }, 50)).toBe("");
  });

  it("trims words, dedupes ids and keeps a non-default size", () => {
    expect(searchParams({ q: " pay ", ids: ["x", "x", null, "y"], take: 20 }, 50)).toBe("?q=pay&ids=x%2Cy&take=20");
  });

  it("encodes the wildcard characters as plain text", () => {
    expect(searchParams({ q: "50%_off" }, 50)).toBe("?q=50%25_off");
  });
});

describe("matchByName", () => {
  it("matches any part of the name, any case", () => {
    expect(matchByName([a, b, c], "END")).toEqual([a, c]);
    expect(matchByName([a, b, c], " b ")).toEqual([a, b]);
  });

  it("treats % and _ as themselves", () => {
    expect(matchByName([a, { id: "d", name: "50% off" }], "%")).toEqual([{ id: "d", name: "50% off" }]);
    expect(matchByName([a, b], "_")).toEqual([]);
  });

  it("returns a copy of everything for no words", () => {
    const list = [a, b];
    const out = matchByName(list, "");
    expect(out).toEqual(list);
    expect(out).not.toBe(list);
  });
});

describe("searchView", () => {
  const idle = { status: "ready" as const, settledQuery: "", page: null };

  it("shows nothing until the first page is in", () => {
    expect(searchView<typeof a>({ status: "loading", page: null }, idle, "x", matchByName)).toMatchObject({
      items: [],
      status: "loading",
      capped: false,
    });
  });

  it("filters a whole first page in place, as before", () => {
    const view = searchView({ status: "ready", page: { items: [a, b, c], hasMore: false } }, idle, "end", matchByName);
    expect(view).toEqual({ items: [a, c], status: "ready", settledQuery: "end", hasMore: false, capped: false });
  });

  it("says Type to find more under a cut first page with no words", () => {
    const view = searchView({ status: "ready", page: { items: [a, b], hasMore: true } }, idle, "", matchByName);
    expect(view).toMatchObject({ items: [a, b], hasMore: true, capped: true });
  });

  it("past a cut page, shows the first page dimmed until the server answers", () => {
    const view = searchView({ status: "ready", page: { items: [a, b], hasMore: true } }, idle, "front", matchByName);
    expect(view.items).toEqual([a, b]);
    expect(searchIsCurrent(view, "front")).toBe(false);
  });

  it("past a cut page, shows the server's answer for the words", () => {
    const view = searchView(
      { status: "ready", page: { items: [a, b], hasMore: true } },
      { status: "ready", settledQuery: "front", page: { items: [c], hasMore: false } },
      "front",
      matchByName,
    );
    expect(view).toEqual({ items: [c], status: "ready", settledQuery: "front", hasMore: false, capped: true });
    expect(searchIsCurrent(view, " front ")).toBe(true);
    expect(searchIsCurrent(view, "fronte")).toBe(false);
  });

  it("is not current while the search is in flight", () => {
    const view = searchView(
      { status: "ready", page: { items: [a], hasMore: true } },
      { status: "loading", settledQuery: "front", page: { items: [c], hasMore: false } },
      "front",
      matchByName,
    );
    expect(searchIsCurrent(view, "front")).toBe(false);
  });
});
