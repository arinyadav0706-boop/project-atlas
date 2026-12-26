// Where an audit row's subject lives (13_admin BR-2a, audit S-9): the row
// links to the thing it describes. Only things found on this page's batched
// name read get a link — a deleted issue or project has nowhere to go, and a
// dead link is worse than none.

export interface AuditHrefRefs {
  /** Issue id → its project id. */
  issueProject: Map<string, string>;
  projects: Set<string>;
  /** Project-member row id → its project id. */
  memberProject: Map<string, string>;
  sprintProject: Map<string, string>;
  componentProject: Map<string, string>;
  labels: Set<string>;
  /** User id → name, for the Users page's search. */
  users: Map<string, string>;
  teams: Set<string>;
  fields: Set<string>;
}

interface AuditHrefInput {
  entityType: string;
  entityId: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
}

const ADMIN_PAGE: Record<string, string> = {
  Organization: "/admin/organization",
  FeatureFlag: "/admin/feature-flags",
  Activity: "/admin/timesheets/activities",
  ActivityCategory: "/admin/timesheets/activities",
  Client: "/admin/timesheets/clients",
  TimesheetPolicy: "/admin/timesheets/policy",
  // Reviewers' list (ADR-0090); the audit log's readers are admins, who review.
  ProjectRequest: "/projects/requests?view=review",
};

const text = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

export function auditEntityHref(row: AuditHrefInput, refs: AuditHrefRefs): string | null {
  const id = row.entityId;
  const issueHref = (issueId: string | null) => {
    const projectId = issueId ? refs.issueProject.get(issueId) : undefined;
    return issueId && projectId ? `/projects/${projectId}/issues/${issueId}` : null;
  };
  switch (row.entityType) {
    case "Issue":
      return issueHref(id);
    case "Project":
      return refs.projects.has(id) ? `/projects/${id}` : null;
    case "ProjectMember": {
      const projectId = refs.memberProject.get(id);
      return projectId ? `/projects/${projectId}/settings/members` : null;
    }
    case "Sprint": {
      const projectId = refs.sprintProject.get(id);
      return projectId ? `/projects/${projectId}/backlog` : null;
    }
    case "Component": {
      const projectId = refs.componentProject.get(id);
      return projectId ? `/projects/${projectId}/settings/components` : null;
    }
    case "Label":
      return refs.labels.has(id) ? `/issues?${new URLSearchParams({ labelIds: id }).toString()}` : null;
    case "User": {
      // A refused sign-in's entityId is the email typed, not a user.
      const name = refs.users.get(id);
      if (!name) return null;
      // A management read links to what was opened, where that has an address
      // of its own (ADR-0096 §4). The Workload drill-in doesn't: it opens
      // inside a team, and the row doesn't know which.
      const surface = text(row.afterData?.surface);
      const timesheetId = text(row.afterData?.timesheetId);
      if (surface === "TIMESHEET" && timesheetId) return `/timesheets?${new URLSearchParams({ timesheet: timesheetId }).toString()}`;
      if (surface === "TIME_REPORT") return `/timesheets/reports?${new URLSearchParams({ scope: "person", userId: id }).toString()}`;
      if (surface === "ISSUES") return `/issues?${new URLSearchParams({ assigneeId: id }).toString()}`;
      return `/admin/users?${new URLSearchParams({ q: name }).toString()}`;
    }
    case "Team":
      return refs.teams.has(id) ? `/admin/teams?${new URLSearchParams({ team: id }).toString()}` : null;
    case "CustomFieldDefinition":
      return refs.fields.has(id) ? "/admin/custom-fields" : null;
    case "Timesheet":
      return `/timesheets?${new URLSearchParams({ timesheet: id }).toString()}`;
    default: {
      const page = ADMIN_PAGE[row.entityType];
      if (page) return page;
      // A comment, file or work log is about an issue it names.
      return issueHref(text(row.afterData?.issueId) ?? text(row.beforeData?.issueId));
    }
  }
}
