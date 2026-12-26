// DTOs for Admin → Timesheets (39_timesheet_admin.md §4, ADR-0084).

export type BillableSetting = boolean | null;

export interface AdminActivityDto {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  /** null = inherit project → client → policy (37 BR-10). */
  billable: BillableSetting;
  notesRequired: boolean;
  requiresProject: boolean;
  requiresClient: boolean;
  visibleToAllTeams: boolean;
  teams: { id: string; name: string }[];
  archived: boolean;
  usageMinutes30d: number;
  pinnedCount: number;
}

export interface AdminActivityCategoryDto {
  id: string;
  name: string;
  position: number;
  archived: boolean;
  /** Active activities in it (39 BR-4). */
  activeCount: number;
  activities: AdminActivityDto[];
}

export interface AdminActivitiesDto {
  categories: AdminActivityCategoryDto[];
  summary: { active: number; categories: number; clientRequired: number; archived: number; archivedNames: string[] };
  teams: { id: string; name: string; parentTeamId: string | null }[];
  /** The "Last 30 days" column's dates, so its hours can open Reports for the same days (audit T-22). */
  usageWindow: { from: string; to: string };
}

export interface AdminClientDto {
  id: string;
  name: string;
  currency: string;
  defaultBillable: boolean;
  archived: boolean;
  projectCount: number;
  projects: { id: string; key: string; name: string }[];
}

export interface AdminClientPageDto {
  items: AdminClientDto[];
  nextCursor: string | null;
  total: number;
  summary: { active: number; archived: number };
}

export interface ClientOptionDto {
  id: string;
  name: string;
  /** For Project settings' "Inherit from client (Billable)" (30j). */
  defaultBillable: boolean;
}

export type NotesRequirementDto = "NONE" | "BILLABLE" | "ALL";
export type ApproverRelationDto = "REPORTING" | "FUNCTIONAL" | "PROJECT";
export type ApprovalModeDto = "PARALLEL" | "SEQUENTIAL";

export interface PolicyValuesDto {
  timezone: string;
  weekStartDay: number;
  dueWeekday: number;
  dueTime: string;
  autoLockOnApproval: boolean;
  lockAfterDays: number | null;
  overtimeDailyMinutes: number | null;
  notesRequired: NotesRequirementDto;
  defaultBillable: boolean;
  employeesMayOverrideBillable: boolean;
  approverRelations: ApproverRelationDto[];
  approvalMode: ApprovalModeDto;
}

export interface PolicyChangeLineDto {
  field: keyof PolicyValuesDto;
  label: string;
  from: string;
  to: string;
}

export interface PolicyRowDto extends PolicyValuesDto {
  id: string;
  effectiveFrom: string;
  savedBy: string | null;
  savedAt: string;
}

export interface TimesheetPolicyViewDto {
  current: PolicyRowDto;
  scheduled: (PolicyRowDto & { changes: PolicyChangeLineDto[] }) | null;
  /** The date a change saved now would take effect (39 BR-19). */
  nextEffectiveFrom: string;
  workingMinutesPerDay: number;
  counts: {
    activePeople: number;
    withFunctionalManager: number;
    projects: number;
    projectsWithLead: number;
  };
}

export type PolicyHistoryState = "SCHEDULED" | "IN_FORCE" | "ENDED" | "CANCELLED";

export interface PolicyHistoryRowDto {
  id: string;
  effectiveFrom: string;
  state: PolicyHistoryState;
  savedBy: string | null;
  savedAt: string;
  changes: PolicyChangeLineDto[];
}

export interface PolicyHistoryPageDto {
  items: PolicyHistoryRowDto[];
  nextCursor: string | null;
  total: number;
}
