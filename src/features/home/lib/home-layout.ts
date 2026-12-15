// Customize Home (ADR-0068, 02_home BR-26). People reorder rows and hide
// panels; this is the vocabulary and the default. Pure, so the page, the
// service and the dialog all read the same rules.

export const HOME_ROWS = ["summary", "sprint", "work", "team", "projects", "activity"] as const;
export type HomeRowId = (typeof HOME_ROWS)[number];

export const HOME_PANELS = [
  "summary",
  "burnUp",
  "myWeek",
  "myWork",
  "attention",
  "statusMix",
  "completedByAssignee",
  "teamTimesheets",
  "projects",
  "upcoming",
  "activity",
  "approvals",
] as const;
export type HomePanelId = (typeof HOME_PANELS)[number];

/** Which panels share a row, wide one first, in Stitch 02's order. */
export const ROW_PANELS: Record<HomeRowId, readonly HomePanelId[]> = {
  summary: ["summary"],
  sprint: ["burnUp", "myWeek"],
  work: ["myWork", "attention"],
  team: ["statusMix", "completedByAssignee", "teamTimesheets"],
  projects: ["projects", "upcoming"],
  activity: ["activity", "approvals"],
};

export const ROW_LABEL: Record<HomeRowId, string> = {
  summary: "Summary",
  sprint: "Sprint and my week",
  work: "My work and attention",
  team: "Workload and team",
  projects: "Projects and upcoming",
  activity: "Activity and approvals",
};

export const PANEL_LABEL: Record<HomePanelId, string> = {
  summary: "Summary cards",
  burnUp: "Sprint burn-up",
  myWeek: "My week",
  myWork: "My work",
  attention: "Needs your attention",
  statusMix: "Workload by status",
  completedByAssignee: "Completed by assignee",
  teamTimesheets: "Team timesheets",
  projects: "Projects",
  upcoming: "Upcoming · 14 days",
  activity: "Recent activity",
  approvals: "Timesheet approvals",
};

export interface HomeLayout {
  rows: HomeRowId[];
  hidden: HomePanelId[];
}

export const DEFAULT_LAYOUT: HomeLayout = { rows: [...HOME_ROWS], hidden: [] };

const isRow = (v: unknown): v is HomeRowId => HOME_ROWS.some((r) => r === v);
const isPanel = (v: unknown): v is HomePanelId => HOME_PANELS.some((p) => p === v);

/**
 * Read is forgiving (ADR-0068 §3): unknown ids are dropped, repeats kept once,
 * and rows missing from a saved order go back to their default place, so a
 * panel added or retired later needs no data migration.
 */
export function normalizeLayout(raw: unknown): HomeLayout {
  const doc = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const savedRows = Array.isArray(doc.rows) ? doc.rows.filter(isRow) : [];
  const rows = savedRows.filter((r, i) => savedRows.indexOf(r) === i);
  // A missing row goes in front of the first saved row that follows it by
  // default, or at the end.
  for (const row of HOME_ROWS) {
    if (rows.includes(row)) continue;
    const after = HOME_ROWS.slice(HOME_ROWS.indexOf(row) + 1).find((r) => rows.includes(r));
    rows.splice(after ? rows.indexOf(after) : rows.length, 0, row);
  }
  const savedHidden = Array.isArray(doc.hidden) ? doc.hidden.filter(isPanel) : [];
  return { rows, hidden: HOME_PANELS.filter((p) => savedHidden.includes(p)) };
}

export function isDefaultLayout(layout: HomeLayout): boolean {
  return layout.hidden.length === 0 && layout.rows.every((r, i) => r === HOME_ROWS[i]);
}
