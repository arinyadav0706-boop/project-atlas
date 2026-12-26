// DTOs for the admin control plane (13_admin.md). Never leak Prisma types.

export interface OrgSettingsDto {
  id: string;
  name: string;
  domain: string;
  // Working week (ADR-0034 amendment). Hours for the UI; the DB stores minutes.
  workingHoursPerDay: number;
  workingDaysPerWeek: number;
  /** Who may create projects (ADR-0090, 13_admin BR-7). */
  projectCreationPolicy: ProjectCreationPolicyDto;
  createdAt: string;
  updatedAt: string;
}

export const PROJECT_CREATION_POLICIES = ["EVERYONE", "RESTRICTED"] as const;
export type ProjectCreationPolicyDto = (typeof PROJECT_CREATION_POLICIES)[number];

// A registered flag plus its effective state for one org (ADR-0023). `enabled`
// is the resolved value; `isOverridden` distinguishes an explicit per-org
// override from the code registry default.
export interface FeatureFlagDto {
  key: string;
  description: string;
  owner: string;
  defaultEnabled: boolean;
  enabled: boolean;
  isOverridden: boolean;
  updatedAt: string | null;
}

/**
 * Who wrote an audit row, resolved (ADR-0081 §2). A rule's writes carry the
 * rule's id and a merge transition the connection's (ADR-0050 §4), so the
 * kind says which table the id was found in.
 */
export interface AuditActorDto {
  kind: "USER" | "AUTOMATION" | "CONNECTION" | "SYSTEM";
  id: string | null;
  name: string;
  avatarUrl: string | null;
}

/** A piece of the sentence; `mono` for keys and flag names. */
export interface AuditSummaryPart {
  text: string;
  mono?: boolean;
}

/** "changed status of PL-163" + To do → In progress. The actor is not in it. */
export interface AuditSummaryDto {
  parts: AuditSummaryPart[];
  from: string | null;
  to: string | null;
  /** The after chip: violet for Admin, grey for "off"/none, else blue. */
  toTone: "blue" | "violet" | "grey";
}

export interface AuditLogEntryDto {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
  actor: AuditActorDto;
  /** href: the page of the thing the row describes, when it still exists (audit S-9). */
  entity: { type: string; label: string; name: string | null; href: string | null };
  summary: AuditSummaryDto;
}

export interface PaginationDto {
  page: number;
  pageSize: number;
  total: number;
}

export interface AuditLogPageDto {
  data: AuditLogEntryDto[];
  pagination: PaginationDto;
}
