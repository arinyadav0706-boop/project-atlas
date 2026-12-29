import { describe, expect, it } from "vitest";
import { epicListIsCurrent, epicSearchView, epicsUrl, matchEpics } from "./epic-search";
import type { EpicListDto } from "@/features/issues/types/issue.types";

const epic = (n: number, title = `Epic ${n}`) => ({ id: `e${n}`, key: `ENG-${n}`, title });
const ready = (page: EpicListDto) => ({ status: "ready" as const, page });
const noAnswer = { status: "ready" as const, settledQuery: "", page: null };

describe("epicsUrl", () => {
  it("leaves out empty values and the default page size", () => {
    expect(epicsUrl("p1")).toBe("/api/projects/p1/epics");
    expect(epicsUrl("p1", { q: "  ", ids: [null, undefined, ""], take: 50 })).toBe("/api/projects/p1/epics");
  });

  it("carries the words, the chosen ids and a page size", () => {
    expect(epicsUrl("p1", { q: " pay ", ids: ["a", null, "b"], take: 10 })).toBe(
      "/api/projects/p1/epics?q=pay&ids=a%2Cb&take=10",
    );
  });
});

describe("matchEpics", () => {
  it("matches title or key in any case, as the server does", () => {
    const list = [epic(1, "Payments"), epic(2, "Search"), { id: "e3", key: "PAY-9", title: "Other" }];
    expect(matchEpics(list, "PAY").map((e) => e.id)).toEqual(["e1", "e3"]);
    expect(matchEpics(list, " ")).toHaveLength(3);
  });
});

describe("epicSearchView", () => {
  it("filters a first page that held every epic in place, with no server answer", () => {
    const view = epicSearchView(ready({ epics: [epic(1, "Payments"), epic(2)], hasMore: false }), noAnswer, "pay");
    expect(view.epics.map((e) => e.id)).toEqual(["e1"]);
    expect(view).toMatchObject({ status: "ready", settledQuery: "pay", hasMore: false, capped: false });
    expect(epicListIsCurrent(view, "pay")).toBe(true);
  });

  it("says a capped first page has more, until words are typed", () => {
    const base = ready({ epics: [epic(1)], hasMore: true });
    expect(epicSearchView(base, noAnswer, "")).toMatchObject({ hasMore: true, capped: true, settledQuery: "" });
  });

  it("shows the server's answer past a capped first page", () => {
    const base = ready({ epics: [epic(1)], hasMore: true });
    const answer = { status: "ready" as const, settledQuery: "old", page: { epics: [epic(7, "Old one")], hasMore: false } };
    const view = epicSearchView(base, answer, "old");
    expect(view.epics.map((e) => e.id)).toEqual(["e7"]);
    expect(epicListIsCurrent(view, "old")).toBe(true);
  });

  it("is loading, not empty, before the first page is read", () => {
    const view = epicSearchView({ status: "loading", page: null }, noAnswer, "");
    expect(view).toMatchObject({ status: "loading", epics: [] });
    expect(epicListIsCurrent(view, "")).toBe(false);
  });
});

// Enter must not pick from a list for other words (the guard of 2026-12-28).
describe("epicListIsCurrent", () => {
  const base = ready({ epics: [epic(1, "Payments")], hasMore: true });

  it("blocks Enter while the words wait out the debounce", () => {
    const answer = { status: "ready" as const, settledQuery: "pa", page: { epics: [epic(2, "Pages")], hasMore: false } };
    const view = epicSearchView(base, answer, "pay");
    expect(view.epics.map((e) => e.id)).toEqual(["e2"]); // still the answer to "pa"
    expect(epicListIsCurrent(view, "pay")).toBe(false);
  });

  it("blocks Enter while the search is in flight or failed", () => {
    const inFlight = epicSearchView(base, { status: "loading", settledQuery: "pay", page: null }, "pay");
    expect(inFlight.epics.map((e) => e.id)).toEqual(["e1"]); // the first page stands in
    expect(epicListIsCurrent(inFlight, "pay")).toBe(false);
    const failed = epicSearchView(base, { status: "error", settledQuery: "pay", page: null }, "pay");
    expect(epicListIsCurrent(failed, "pay")).toBe(false);
  });

  it("allows Enter once the answer is for these words", () => {
    const answer = { status: "ready" as const, settledQuery: "pay", page: { epics: [epic(1)], hasMore: false } };
    expect(epicListIsCurrent(epicSearchView(base, answer, " pay "), " pay ")).toBe(true);
  });
});
