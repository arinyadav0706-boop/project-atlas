import { describe, expect, it } from "vitest";
import {
  alreadyLinkedReason,
  initialActive,
  linkCandidatesUrl,
  linkedLabel,
  linkEnterAction,
  looksLikeIssueKey,
} from "./link-picker";

// The link row's search decisions (27_dependencies BR-14, DEP-3).

describe("looksLikeIssueKey", () => {
  it("reads a key in any case, with space around it", () => {
    expect(looksLikeIssueKey("VWP-42")).toBe(true);
    expect(looksLikeIssueKey(" vwp-42 ")).toBe(true);
    expect(looksLikeIssueKey("A1-7")).toBe(true);
  });

  it("does not read words, a bare number or half a key as one", () => {
    expect(looksLikeIssueKey("auth bug")).toBe(false);
    expect(looksLikeIssueKey("42")).toBe(false);
    expect(looksLikeIssueKey("VWP-")).toBe(false);
    expect(looksLikeIssueKey("VWP-4%")).toBe(false);
  });
});

describe("linkCandidatesUrl", () => {
  it("trims and encodes the words", () => {
    expect(linkCandidatesUrl("i1", " 100% & co ")).toBe("/api/issues/i1/links/candidates?q=100%25%20%26%20co");
  });
});

describe("linkedLabel / alreadyLinkedReason", () => {
  it("names the sentences a row already makes", () => {
    expect(linkedLabel([])).toBeNull();
    expect(linkedLabel(["BLOCKS", "RELATES_TO"])).toBe("Linked · Blocks, Relates to");
  });

  it("refuses only the relation being chosen", () => {
    expect(alreadyLinkedReason({ linked: ["BLOCKS"] }, "BLOCKS")).toBe("Already linked this way");
    expect(alreadyLinkedReason({ linked: ["BLOCKS"] }, "RELATES_TO")).toBeNull();
  });
});

describe("initialActive", () => {
  const rows = [{ key: "VWP-420" }, { key: "VWP-42" }, { key: "OPS-1" }];

  it("highlights the exact key typed", () => {
    expect(initialActive(rows, [true, true, true], "vwp-42")).toBe(1);
  });

  it("highlights nothing for a key with no exact row, or a disabled one", () => {
    expect(initialActive(rows, [true, true, true], "VWP-4")).toBe(-1);
    expect(initialActive(rows, [true, false, true], "VWP-42")).toBe(-1);
  });

  it("highlights the first pickable row for words", () => {
    expect(initialActive(rows, [false, true, true], "auth")).toBe(1);
    expect(initialActive([], [], "auth")).toBe(-1);
  });
});

describe("linkEnterAction", () => {
  const settled = { settledQuery: "auth", status: "ready" as const };

  it("picks the highlighted row of a list that answers what is typed", () => {
    expect(linkEnterAction({ ...settled, query: "auth", active: 0 })).toBe("pick");
  });

  it("sends a typed key as a key when nothing current is highlighted", () => {
    expect(linkEnterAction({ query: "VWP-42", settledQuery: "auth", status: "ready", active: 0 })).toBe("key");
    expect(linkEnterAction({ query: "VWP-42", settledQuery: "VWP-42", status: "ready", active: -1 })).toBe("key");
    expect(linkEnterAction({ query: "VWP-42", settledQuery: "", status: "loading", active: -1 })).toBe("key");
  });

  it("waits on words whose answer is not in, and on an empty field", () => {
    expect(linkEnterAction({ ...settled, query: "authen", active: 0 })).toBe("block");
    expect(linkEnterAction({ query: "auth", settledQuery: "auth", status: "loading", active: 0 })).toBe("block");
    expect(linkEnterAction({ query: "", settledQuery: "", status: "ready", active: -1 })).toBe("block");
  });
});
