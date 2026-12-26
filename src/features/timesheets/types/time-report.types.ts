import type { IsoDate } from "@/features/timesheets/lib/period";
import type { SeriesPoint } from "@/features/timesheets/lib/time-report";

// GET /timesheets/reports (openapi TimeReport, 36_time_reports v2 §4).

export type ReportScopeKind = "me" | "team" | "everyone" | "person";
export type ReportGroupKind = "person" | "project" | "activity" | "client";
export type ReportCounts = "all" | "approved";

export interface TimeReportRef {
  id: string;
  name: string;
}

export interface TimeReportTotals {
  loggedMinutes: number;
  billableMinutes: number;
  expectedMinutes: number;
  billableShare: number | null;
  loggedVsExpected: number | null;
  peopleInScope: number;
  peopleWithTime: number;
  daysLogged: number;
  /** Logs behind the totals — the Detailed CSV's row count (BR-15). */
  logCount: number;
}

export interface TimeReportGroup {
  kind: ReportGroupKind;
  /** null for the No project / No client / Issues row (BR-3). */
  id: string | null;
  label: string;
  sublabel: string | null;
  /** A project's key ("MOB"); null elsewhere. */
  code: string | null;
  avatarUrl: string | null;
  archived: boolean;
  loggedMinutes: number;
  billableMinutes: number;
  /** Person rows only; null elsewhere. */
  expectedMinutes: number | null;
  share: number | null;
  people: number;
  daysLogged: number;
}

export interface TimeReportWeek {
  timesheetId: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  status: "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED";
  locked: boolean;
  loggedMinutes: number;
}

export interface TimeReportDto {
  period: { from: IsoDate; to: IsoDate; expectedThrough: IsoDate | null; today: IsoDate };
  scope: {
    kind: ReportScopeKind;
    label: string;
    people: number;
    teamId: string | null;
    userId: string | null;
  };
  /** What the scope picker may offer (BR-11): your teams, and "everyone" for holders. */
  teams: { id: string; name: string; parentId: string | null }[];
  everyone: boolean;
  /** False for people who can only see themselves (the 31f note). */
  canSeeOthers: boolean;
  counts: ReportCounts;
  groupBy: ReportGroupKind;
  filters: { project: TimeReportRef | null; activity: TimeReportRef | null; client: TimeReportRef | null };
  workingWeek: { weekStartDay: number; workingDaysPerWeek: number; workingDays: number };
  hrConnected: boolean;
  totals: TimeReportTotals;
  series: { bucket: "day" | "week"; points: SeriesPoint[] };
  groups: { total: number; page: number; limit: number; items: TimeReportGroup[] };
  person: { id: string; name: string; email: string; avatarUrl: string | null; team: string | null; active: boolean } | null;
  weeks: TimeReportWeek[];
}

export interface TimeReportItem {
  kind: "issue" | "activity";
  issueId: string | null;
  issueKey: string | null;
  /** The issue's project, for its link (audit T-20); null for an activity. */
  issueProjectId: string | null;
  title: string;
  activityCategory: string | null;
  project: string | null;
  client: string | null;
  loggedMinutes: number;
  billableMinutes: number;
}

export interface TimeReportItemsPage {
  total: number;
  nextCursor: string | null;
  items: TimeReportItem[];
}
