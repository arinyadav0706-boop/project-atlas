import { describe, expect, it } from "vitest";
import { auditSummary, entityNameOf, type AuditNameMaps, type AuditRowInput } from "./audit-sentence";

const names: AuditNameMaps = {
  users: new Map([
    ["u-priya", "Priya Sharma"],
    ["u-rahul", "Rahul Mehta"],
    ["u-neha", "Neha Kapoor"],
  ]),
  issues: new Map([["i-163", "PL-163"]]),
  projects: new Map([["p-pl", "Platform"]]),
  members: new Map([["m-1", { userId: "u-neha", projectId: "p-pl" }]]),
  teams: new Map([["t-plat", "Platform"]]),
  sprints: new Map([["s-4", "Sprint 4"]]),
  labels: new Map(),
  components: new Map(),
  fields: new Map([["f-impact", "Impact level"]]),
  organization: "Atlas Works",
};

const row = (r: Partial<AuditRowInput> & Pick<AuditRowInput, "action" | "entityType" | "entityId">): AuditRowInput => ({
  beforeData: null,
  afterData: null,
  ...r,
});

const text = (s: ReturnType<typeof auditSummary>) => s.parts.map((p) => p.text).join(" ");

describe("the audit sentence (Stitch 25d, ADR-0081 §2)", () => {
  it("says whose work a manager opened, and where (ADR-0096 §4)", () => {
    const view = (afterData: Record<string, unknown>, entityId = "u-priya") =>
      text(auditSummary(row({ action: "MANAGEMENT_VIEW", entityType: "User", entityId, afterData }), names));
    expect(view({ surface: "WORKLOAD" })).toBe("viewed Priya Sharma's workload");
    expect(view({ surface: "TIME_REPORT" })).toBe("viewed Priya Sharma's time report");
    expect(view({ surface: "ISSUES" })).toBe("viewed Priya Sharma's issues");
    expect(view({ surface: "TIMESHEET", timesheetId: "ts-1", periodStart: "2026-12-21" })).toBe(
      "viewed Priya Sharma's timesheet for the week of 21 Dec 2026",
    );
    expect(view({ surface: "SOMETHING_NEW" }, "u-gone")).toBe("viewed a removed user's work");
  });

  it("changed status of PL-163 To do → In progress", () => {
    const s = auditSummary(
      row({
        action: "ISSUE_STATUS_CHANGED",
        entityType: "Issue",
        entityId: "i-163",
        beforeData: { status: "To do", category: "TODO" },
        afterData: { status: "In progress", category: "IN_PROGRESS" },
      }),
      names,
    );
    expect(s.parts).toEqual([{ text: "changed status of" }, { text: "PL-163", mono: true }]);
    expect([s.from, s.to, s.toTone]).toEqual(["To do", "In progress", "blue"]);
  });

  it("reads a pre-ADR-0049 status code as its seeded name", () => {
    const s = auditSummary(
      row({ action: "ISSUE_STATUS_CHANGED", entityType: "Issue", entityId: "i-163", beforeData: { status: "TODO" }, afterData: { status: "DONE" } }),
      names,
    );
    expect([s.from, s.to]).toEqual(["To Do", "Done"]);
  });

  it("assigned PL-163 to Priya Sharma", () => {
    const s = auditSummary(
      row({ action: "ISSUE_ASSIGNEE_CHANGED", entityType: "Issue", entityId: "i-163", afterData: { assigneeId: "u-priya" } }),
      names,
    );
    expect(text(s)).toBe("assigned PL-163 to Priya Sharma");
  });

  it("changed Rahul Mehta's role Member → Admin, in violet", () => {
    const s = auditSummary(
      row({
        action: "USER_ROLE_CHANGED",
        entityType: "User",
        entityId: "u-rahul",
        beforeData: { orgRole: "MEMBER" },
        afterData: { orgRole: "ADMIN" },
      }),
      names,
    );
    expect(text(s)).toBe("changed Rahul Mehta's role");
    expect([s.from, s.to, s.toTone]).toEqual(["Member", "Admin", "violet"]);
  });

  it("invited, deactivated, added to a team", () => {
    expect(
      text(auditSummary(row({ action: "USER_INVITED", entityType: "User", entityId: "u-neha", afterData: { orgRole: "MEMBER" } }), names)),
    ).toBe("invited Neha Kapoor as Member");
    expect(
      text(auditSummary(row({ action: "USER_STATUS_CHANGED", entityType: "User", entityId: "u-rahul", afterData: { isActive: false } }), names)),
    ).toBe("deactivated Rahul Mehta");
    expect(
      text(auditSummary(row({ action: "TEAM_MEMBER_ADDED", entityType: "Team", entityId: "t-plat", afterData: { userId: "u-neha" } }), names)),
    ).toBe("added Neha Kapoor to Platform");
  });

  it("turns a flag on or off, or resets it, with the key in mono", () => {
    const on = auditSummary(
      row({ action: "FEATURE_FLAG_CHANGED", entityType: "FeatureFlag", entityId: "platform.commandPalette", afterData: { enabled: true, isOverridden: true } }),
      names,
    );
    expect(on.parts).toEqual([{ text: "turned on" }, { text: "platform.commandPalette", mono: true }]);
    const reset = auditSummary(
      row({ action: "FEATURE_FLAG_CHANGED", entityType: "FeatureFlag", entityId: "search.fuzzyMatching", afterData: { enabled: false, isOverridden: false } }),
      names,
    );
    expect(text(reset)).toBe("reset search.fuzzyMatching to its default");
  });

  it("names a project member by the member row, even for a role change", () => {
    const s = auditSummary(
      row({ action: "ROLE_CHANGED", entityType: "ProjectMember", entityId: "m-1", beforeData: { role: "MEMBER" }, afterData: { role: "LEAD" } }),
      names,
    );
    expect(text(s)).toBe("changed Neha Kapoor in Platform's project role");
    expect([s.from, s.to]).toEqual(["Member", "Lead"]);
  });

  it("says what is gone rather than showing an id", () => {
    const s = auditSummary(
      row({ action: "ISSUE_ASSIGNEE_CHANGED", entityType: "Issue", entityId: "i-gone", afterData: { assigneeId: "u-gone" } }),
      names,
    );
    expect(text(s)).toBe("assigned a deleted issue to a removed user");
  });

  it("names the organization's changed settings", () => {
    const s = auditSummary(
      row({
        action: "ORG_SETTINGS_CHANGED",
        entityType: "Organization",
        entityId: "org",
        beforeData: { name: "A", workingMinutesPerDay: 480, workingDaysPerWeek: 5 },
        afterData: { name: "B", workingMinutesPerDay: 420, workingDaysPerWeek: 5 },
      }),
      names,
    );
    expect(text(s)).toBe("changed the organization's name and working week");
  });

  it("refuses a sign-in in words, and falls back to the label", () => {
    expect(
      text(auditSummary(row({ action: "SIGNIN_REJECTED_DOMAIN", entityType: "User", entityId: "neha@gmail.com" }), names)),
    ).toBe("refused a sign-in from neha@gmail.com: its domain isn't allowed");
    expect(text(auditSummary(row({ action: "TIMESHEET_APPROVED", entityType: "Timesheet", entityId: "ts" }), names))).toBe(
      "approved a timesheet",
    );
    expect(text(auditSummary(row({ action: "SPRINT_STARTED", entityType: "Sprint", entityId: "s-4" }), names))).toBe(
      "Sprint started",
    );
  });

  it("gives the entity its name", () => {
    expect(entityNameOf(row({ action: "X", entityType: "Issue", entityId: "i-163" }), names)).toBe("PL-163");
    expect(entityNameOf(row({ action: "X", entityType: "ProjectMember", entityId: "m-1" }), names)).toBe(
      "Neha Kapoor in Platform",
    );
    expect(entityNameOf(row({ action: "X", entityType: "CustomFieldDefinition", entityId: "f-impact" }), names)).toBe(
      "Impact level",
    );
    expect(entityNameOf(row({ action: "X", entityType: "Organization", entityId: "org" }), names)).toBe("Atlas Works");
    expect(entityNameOf(row({ action: "X", entityType: "User", entityId: "neha@gmail.com" }), names)).toBe("neha@gmail.com");
    expect(entityNameOf(row({ action: "X", entityType: "Timesheet", entityId: "ts" }), names)).toBeNull();
  });
});

describe("who can create projects, in the audit log (ADR-0090)", () => {
  it("names the policy change and the grant", () => {
    const policy = auditSummary(
      row({
        action: "ORG_SETTINGS_CHANGED",
        entityType: "Organization",
        entityId: "org",
        beforeData: { name: "A", projectCreationPolicy: "EVERYONE" },
        afterData: { name: "A", projectCreationPolicy: "RESTRICTED" },
      }),
      names,
    );
    expect(text(policy)).toBe("changed the organization's who can create projects");
    const granted = auditSummary(
      row({ action: "CAPABILITY_GRANTED", entityType: "User", entityId: "u-neha", afterData: { capability: "CREATE_PROJECTS" } }),
      names,
    );
    expect(text(granted)).toBe("let Neha Kapoor create projects");
    const timeReports = auditSummary(
      row({ action: "CAPABILITY_REVOKED", entityType: "User", entityId: "u-neha", afterData: { capability: "VIEW_TIME_REPORTS" } }),
      names,
    );
    expect(text(timeReports)).toBe("removed Neha Kapoor's access to time reports");
  });

  it("tells a request's story with its name and key", () => {
    const base = { entityType: "ProjectRequest", entityId: "r-1" } as const;
    expect(text(auditSummary(row({ ...base, action: "PROJECT_REQUESTED", afterData: { name: "Mobile App" } }), names))).toBe(
      "asked for the project Mobile App",
    );
    const approved = auditSummary(
      row({
        ...base,
        action: "PROJECT_REQUEST_APPROVED",
        afterData: { name: "Mobile App", key: "MOB", requesterId: "u-priya", projectId: "p-x" },
      }),
      names,
    );
    expect(text(approved)).toBe("approved Priya Sharma's request and created Mobile App MOB");
    expect(approved.parts.at(-1)).toEqual({ text: "MOB", mono: true });
    expect(
      text(auditSummary(row({ ...base, action: "PROJECT_REQUEST_DECLINED", afterData: { name: "Mobile App", requesterId: "u-priya" } }), names)),
    ).toBe("declined Priya Sharma's request for Mobile App");
    expect(
      text(auditSummary(row({ ...base, action: "PROJECT_REQUEST_CANCELLED", afterData: { name: "Mobile App" } }), names)),
    ).toBe("cancelled their request for Mobile App");
  });
});
