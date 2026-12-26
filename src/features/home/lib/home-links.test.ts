import { describe, expect, it } from "vitest";
import { DUE_TODAY_BY_ASSIGNEE_HREF, homeIssuesHref } from "./home-links";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { parseGroupParam } from "@/features/saved-views/validation/saved-view.schemas";

const member = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "o" };
const admin = { ...member, orgRole: "ADMIN" as const };

describe("homeIssuesHref (02_home BR-9, audit A-8)", () => {
  it("leaves a member's link unscoped: their list is already their projects", () => {
    expect(homeIssuesHref(member, ["p1", "p2"], { assigneeId: "u1", openOnly: "true" })).toBe(
      "/issues?assigneeId=u1&openOnly=true",
    );
  });

  it("scopes an admin's link to the projects Home counted", () => {
    expect(homeIssuesHref(admin, ["p1", "p2"], { assigneeId: "u1" })).toBe("/issues?assigneeId=u1&projectIds=p1&projectIds=p2");
  });

  it("drops the scope rather than cut it past the filter's limit", () => {
    const many = Array.from({ length: 51 }, (_, i) => `p${i}`);
    expect(homeIssuesHref(admin, many, { openOnly: "true" })).toBe("/issues?openOnly=true");
  });
});

describe("Due today by assignee (02_home BR-16a, ADR-0099)", () => {
  it("opens open work due today, grouped by person, over the viewer's own projects", () => {
    const q = new URL(DUE_TODAY_BY_ASSIGNEE_HREF, "http://x").searchParams;
    expect(new URL(DUE_TODAY_BY_ASSIGNEE_HREF, "http://x").pathname).toBe("/issues");
    expect(parseIssueFilter(q)).toEqual({ due: "TODAY", openOnly: true });
    expect(parseGroupParam(q.get("group"))).toBe("assignee");
  });
});
