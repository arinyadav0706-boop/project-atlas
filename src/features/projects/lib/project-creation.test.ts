import { describe, expect, it } from "vitest";
import type { Actor } from "@/shared/types/actor";
import {
  canCreateProjects,
  canRequestProjects,
  canReviewProjectRequests,
} from "./project-creation";

const admin: Actor = { userId: "a", orgRole: "ADMIN", organizationId: "o" };
const member: Actor = { userId: "m", orgRole: "MEMBER", organizationId: "o" };
const granted: Actor = { ...member, userId: "g", grants: ["CREATE_PROJECTS"] };
const timeReportsOnly: Actor = { ...member, userId: "t", grants: ["VIEW_TIME_REPORTS"] };

describe("who can create projects (ADR-0090, 03_projects BR-14)", () => {
  it("under Everyone, every member can, and nobody needs to ask", () => {
    for (const actor of [admin, member, granted, timeReportsOnly]) {
      expect(canCreateProjects(actor, "EVERYONE")).toBe(true);
      expect(canRequestProjects(actor, "EVERYONE")).toBe(false);
    }
  });

  it("under Restricted, only admins and CREATE_PROJECTS holders can", () => {
    expect(canCreateProjects(admin, "RESTRICTED")).toBe(true);
    expect(canCreateProjects(granted, "RESTRICTED")).toBe(true);
    expect(canCreateProjects(member, "RESTRICTED")).toBe(false);
    // Another grant is not this one.
    expect(canCreateProjects(timeReportsOnly, "RESTRICTED")).toBe(false);
  });

  it("under Restricted, exactly the people who can't create may ask", () => {
    expect(canRequestProjects(member, "RESTRICTED")).toBe(true);
    expect(canRequestProjects(admin, "RESTRICTED")).toBe(false);
    expect(canRequestProjects(granted, "RESTRICTED")).toBe(false);
  });

  it("reviewers are admins and holders, whatever the policy (BR-17)", () => {
    expect(canReviewProjectRequests(admin)).toBe(true);
    expect(canReviewProjectRequests(granted)).toBe(true);
    expect(canReviewProjectRequests(member)).toBe(false);
    expect(canReviewProjectRequests(timeReportsOnly)).toBe(false);
  });

  it("an actor built without grants fails closed", () => {
    expect(canCreateProjects({ ...member, grants: undefined }, "RESTRICTED")).toBe(false);
  });
});
