import { describe, expect, it } from "vitest";
import {
  appendPage,
  enterAction,
  escapeClearsSearch,
  listIsCurrent,
  looksLikeEmail,
  moveActive,
  namesSummary,
  peopleUrl,
  personSubtitle,
  projectMemberReason,
  resultAnnouncement,
  teamMemberReason,
} from "./person-picker";
import type { PersonDto } from "@/features/people/types/people.types";

const person = (id: string, over: Partial<PersonDto> = {}): PersonDto => ({
  id,
  name: id,
  email: `${id}@x.com`,
  avatarUrl: null,
  team: null,
  projectRole: null,
  ...over,
});

describe("peopleUrl", () => {
  it("lists everyone with no query, and leaves the default page size out", () => {
    expect(peopleUrl({})).toBe("/api/people");
    expect(peopleUrl({ q: "  ", limit: 20 })).toBe("/api/people");
  });

  it("carries a trimmed query, the cursor, the project and a non-default size", () => {
    expect(peopleUrl({ q: " pri ", cursor: "u9", projectId: "p1", limit: 50 })).toBe(
      "/api/people?q=pri&cursor=u9&projectId=p1&limit=50",
    );
  });

  it("encodes what the person typed", () => {
    expect(peopleUrl({ q: "a&b=c" })).toBe("/api/people?q=a%26b%3Dc");
  });
});

describe("appendPage", () => {
  it("adds the next page, without repeating anyone already listed", () => {
    const next = appendPage([person("a"), person("b")], { items: [person("b"), person("c")], nextCursor: null });
    expect(next.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});

describe("moveActive", () => {
  const enabled = [true, false, true, true, false];

  it("steps down and up past disabled rows", () => {
    expect(moveActive(0, "ArrowDown", enabled)).toBe(2);
    expect(moveActive(2, "ArrowUp", enabled)).toBe(0);
  });

  it("stays on the last pickable row at the bottom, so ↓ can show more", () => {
    expect(moveActive(3, "ArrowDown", enabled)).toBe(3);
    expect(moveActive(0, "ArrowUp", enabled)).toBe(0);
  });

  it("jumps to the ends with Home and End", () => {
    expect(moveActive(2, "Home", enabled)).toBe(0);
    expect(moveActive(0, "End", enabled)).toBe(3);
  });

  it("starts from nothing highlighted", () => {
    expect(moveActive(-1, "ArrowDown", enabled)).toBe(0);
  });

  it("has nothing to highlight when everyone is disabled or the list is empty", () => {
    expect(moveActive(0, "ArrowDown", [false, false])).toBe(-1);
    expect(moveActive(-1, "End", [])).toBe(-1);
  });
});

describe("resultAnnouncement", () => {
  it("says how many people are shown, and whether more follow", () => {
    expect(resultAnnouncement(20, true, "")).toBe("20 people · more below");
    expect(resultAnnouncement(1, false, "")).toBe("1 person");
  });

  it("names the search", () => {
    expect(resultAnnouncement(3, false, " pri ")).toBe("3 people match “pri”");
    expect(resultAnnouncement(1, false, "pri")).toBe("1 person matches “pri”");
    expect(resultAnnouncement(20, true, "a")).toBe("20 people match “a”, more below");
  });

  it("says when no one matches", () => {
    expect(resultAnnouncement(0, false, "xyz")).toBe("No one matches “xyz”");
    expect(resultAnnouncement(0, false, "")).toBe("No people to show");
  });
});

describe("looksLikeEmail", () => {
  it("is true only for a whole address", () => {
    expect(looksLikeEmail("priya.shah@consint.ai")).toBe(true);
    expect(looksLikeEmail(" priya@x.io ")).toBe(true);
    expect(looksLikeEmail("priya@")).toBe(false);
    expect(looksLikeEmail("priya@consint")).toBe(false);
    expect(looksLikeEmail("priya shah")).toBe(false);
  });
});

describe("reasons and labels", () => {
  it("names a current member's role", () => {
    expect(projectMemberReason(person("a", { projectRole: "LEAD" }))).toBe("Already a member · Lead");
    expect(projectMemberReason(person("a", { projectRole: "VIEWER" }))).toBe("Already a member · Viewer");
    expect(projectMemberReason(person("a"))).toBeNull();
  });

  it("refuses only this team's members; another team's can move", () => {
    expect(teamMemberReason(person("a", { team: { id: "t1", name: "Alpha" } }), "t1")).toBe("Already in this team");
    expect(teamMemberReason(person("a", { team: { id: "t2", name: "Beta" } }), "t1")).toBeNull();
    expect(teamMemberReason(person("a"), "t1")).toBeNull();
  });

  it("adds the team after the email when there is one", () => {
    expect(personSubtitle(person("a", { team: { id: "t", name: "Platform" } }))).toBe("a@x.com · Platform");
    expect(personSubtitle(person("a"))).toBe("a@x.com");
  });

  it("summarises the names added", () => {
    expect(namesSummary(["Priya"])).toBe("Priya");
    expect(namesSummary(["Priya", "Rahul"])).toBe("Priya and Rahul");
    expect(namesSummary(["Priya", "Rahul", "Sana"])).toBe("Priya and 2 others");
    expect(namesSummary([])).toBe("");
  });
});

describe("escapeClearsSearch", () => {
  it("is false outside a browser or for anything but a combobox field", () => {
    expect(escapeClearsSearch(null)).toBe(false);
  });
});

describe("listIsCurrent", () => {
  it("is true only for a loaded answer to exactly what is typed", () => {
    expect(listIsCurrent("ready", "pri", " pri ")).toBe(true);
    expect(listIsCurrent("ready", "pr", "pri")).toBe(false); // debouncing
    expect(listIsCurrent("loading", "pri", "pri")).toBe(false);
    expect(listIsCurrent("error", "pri", "pri")).toBe(false);
  });
});

describe("enterAction", () => {
  const ready = { query: "pri", settledQuery: "pri", status: "ready" as const };

  it("picks the highlighted row of a list that answers what is typed", () => {
    expect(enterAction({ ...ready, active: 0 })).toBe("pick");
    expect(enterAction({ query: "", settledQuery: "", status: "ready", active: 2 })).toBe("pick");
  });

  it("does nothing while the list still answers older words", () => {
    // Typed "priy" but the list is still for "pri": its top row may be someone else.
    expect(enterAction({ ...ready, query: "priy", active: 0 })).toBe("block");
    expect(enterAction({ ...ready, status: "loading", active: 0 })).toBe("block");
    // Cleared the field; the list for "pri" is still showing.
    expect(enterAction({ ...ready, query: "", active: 0 })).toBe("block");
  });

  it("never lets typed text submit the form around it", () => {
    expect(enterAction({ ...ready, active: -1 })).toBe("block"); // no pickable match
    expect(enterAction({ ...ready, status: "error", active: -1 })).toBe("block");
  });

  it("lets an empty field with nothing highlighted submit", () => {
    expect(enterAction({ query: "", settledQuery: "", status: "ready", active: -1 })).toBe("submit");
  });
});
