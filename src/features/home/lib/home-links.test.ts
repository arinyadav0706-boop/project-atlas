import { describe, expect, it } from "vitest";
import { homeIssuesHref } from "./home-links";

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
