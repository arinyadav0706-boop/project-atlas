import { describe, expect, it } from "vitest";
import { auditEntityHref, type AuditHrefRefs } from "@/features/admin/lib/audit-href";

const refs = (over: Partial<AuditHrefRefs> = {}): AuditHrefRefs => ({
  issueProject: new Map([["i1", "p1"]]),
  projects: new Set(["p1"]),
  memberProject: new Map([["m1", "p1"]]),
  sprintProject: new Map([["s1", "p1"]]),
  componentProject: new Map([["c1", "p1"]]),
  labels: new Set(["l1"]),
  users: new Map([["u1", "Diya Nair"]]),
  teams: new Set(["t1"]),
  fields: new Set(["f1"]),
  ...over,
});

const row = (entityType: string, entityId: string, data: Partial<{ before: Record<string, unknown>; after: Record<string, unknown> }> = {}) => ({
  entityType,
  entityId,
  beforeData: data.before ?? null,
  afterData: data.after ?? null,
});

describe("auditEntityHref", () => {
  it("links each found entity to where it lives", () => {
    const r = refs();
    expect(auditEntityHref(row("Issue", "i1"), r)).toBe("/projects/p1/issues/i1");
    expect(auditEntityHref(row("Project", "p1"), r)).toBe("/projects/p1");
    expect(auditEntityHref(row("ProjectMember", "m1"), r)).toBe("/projects/p1/settings/members");
    expect(auditEntityHref(row("Sprint", "s1"), r)).toBe("/projects/p1/backlog");
    expect(auditEntityHref(row("Component", "c1"), r)).toBe("/projects/p1/settings/components");
    expect(auditEntityHref(row("Label", "l1"), r)).toBe("/issues?labelIds=l1");
    expect(auditEntityHref(row("User", "u1"), r)).toBe("/admin/users?q=Diya+Nair");
    expect(auditEntityHref(row("Team", "t1"), r)).toBe("/admin/teams?team=t1");
    expect(auditEntityHref(row("CustomFieldDefinition", "f1"), r)).toBe("/admin/custom-fields");
    expect(auditEntityHref(row("Timesheet", "ts1"), r)).toBe("/timesheets?timesheet=ts1");
  });

  it("links a management read to what was opened (ADR-0096 §4)", () => {
    const r = refs();
    const view = (after: Record<string, unknown>) => auditEntityHref(row("User", "u1", { after }), r);
    expect(view({ surface: "TIMESHEET", timesheetId: "ts1" })).toBe("/timesheets?timesheet=ts1");
    expect(view({ surface: "TIME_REPORT" })).toBe("/timesheets/reports?scope=person&userId=u1");
    expect(view({ surface: "ISSUES" })).toBe("/issues?assigneeId=u1");
    // The drill-in opens inside a team the row doesn't name: the person, then.
    expect(view({ surface: "WORKLOAD" })).toBe("/admin/users?q=Diya+Nair");
    // A removed person has nowhere to go, whatever was opened.
    expect(auditEntityHref(row("User", "gone", { after: { surface: "ISSUES" } }), r)).toBeNull();
  });

  it("gives no link for anything the batched read didn't find (deleted, or not an id)", () => {
    const r = refs();
    expect(auditEntityHref(row("Issue", "gone"), r)).toBeNull();
    expect(auditEntityHref(row("Project", "gone"), r)).toBeNull();
    expect(auditEntityHref(row("Sprint", "gone"), r)).toBeNull();
    expect(auditEntityHref(row("Label", "gone"), r)).toBeNull();
    // A refused sign-in records the email typed as the entity id.
    expect(auditEntityHref(row("User", "someone@example.com"), r)).toBeNull();
    expect(auditEntityHref(row("Team", "gone"), r)).toBeNull();
    expect(auditEntityHref(row("CustomFieldDefinition", "gone"), r)).toBeNull();
  });

  it("an issue whose project wasn't found has no link", () => {
    expect(auditEntityHref(row("Issue", "i1"), refs({ issueProject: new Map() }))).toBeNull();
  });

  it("org-wide settings go to their admin page", () => {
    const r = refs();
    expect(auditEntityHref(row("Organization", "o1"), r)).toBe("/admin/organization");
    expect(auditEntityHref(row("FeatureFlag", "x"), r)).toBe("/admin/feature-flags");
    expect(auditEntityHref(row("Activity", "x"), r)).toBe("/admin/timesheets/activities");
    expect(auditEntityHref(row("Client", "x"), r)).toBe("/admin/timesheets/clients");
    expect(auditEntityHref(row("TimesheetPolicy", "x"), r)).toBe("/admin/timesheets/policy");
  });

  it("a comment or work log links to the issue it names, after then before", () => {
    const r = refs();
    expect(auditEntityHref(row("Comment", "c9", { after: { issueId: "i1" } }), r)).toBe("/projects/p1/issues/i1");
    expect(auditEntityHref(row("Comment", "c9", { before: { issueId: "i1" } }), r)).toBe("/projects/p1/issues/i1");
    expect(auditEntityHref(row("WorkLog", "w9", { after: { issueId: "" }, before: { issueId: "i1" } }), r)).toBe(
      "/projects/p1/issues/i1",
    );
    expect(auditEntityHref(row("Comment", "c9", { after: { issueId: 42 } }), r)).toBeNull();
    expect(auditEntityHref(row("Comment", "c9"), r)).toBeNull();
  });
});
