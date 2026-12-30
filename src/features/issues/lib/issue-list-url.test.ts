import { describe, expect, it } from "vitest";
import { issueListSearch } from "./issue-list-url";
import { readListQuery } from "./issue-list-query";

describe("the Issues page's URL state (04_issues BR-10, BR-19, BR-20)", () => {
  it.each(["assignee", "priority", "none"] as const)("round-trips group=%s", (group) => {
    const query = readListQuery(new URLSearchParams(`group=${group}`));
    expect(query.group).toBe(group);
    expect(issueListSearch(query)).toBe(`?group=${group}`);
  });

  it("falls back to status for a grouping it doesn't know", () => {
    expect(readListQuery(new URLSearchParams("group=epic")).group).toBe("status");
  });

  it("keeps the Start column in the link, and leaves it out by default", () => {
    expect(readListQuery(new URLSearchParams("cols=start")).showStart).toBe(true);
    expect(readListQuery(new URLSearchParams("")).showStart).toBeUndefined();
    expect(issueListSearch({ filter: {}, sort: "UPDATED_DESC", group: "status", showStart: true })).toContain("cols=start");
  });

  it("keeps the Resolved column beside the Start one, and still reads an older cols=start link (BR-17a)", () => {
    const both = issueListSearch({
      filter: {},
      sort: "RESOLVED_DESC",
      group: "status",
      showStart: true,
      showResolved: true,
    });
    const back = readListQuery(new URLSearchParams(both.slice(1)));
    expect(back).toMatchObject({ sort: "RESOLVED_DESC", showStart: true, showResolved: true });
    const resolvedOnly = readListQuery(new URLSearchParams("cols=resolved"));
    expect(resolvedOnly.showResolved).toBe(true);
    expect(resolvedOnly.showStart).toBeUndefined();
    expect(readListQuery(new URLSearchParams("cols=start")).showResolved).toBeUndefined();
    expect(issueListSearch({ filter: {}, sort: "RANK", group: "status" })).not.toContain("cols");
  });

  it("writes due today, by assignee, as one link", () => {
    const search = issueListSearch({ filter: { due: "TODAY", openOnly: true }, sort: "UPDATED_DESC", group: "assignee" });
    const back = readListQuery(new URLSearchParams(search.slice(1)));
    expect(back.filter).toEqual({ due: "TODAY", openOnly: true });
    expect(back.group).toBe("assignee");
  });
});
