// Explicit DTOs returned to the client — never the raw Prisma model
// (Feature Architecture §5: prevents leaking internals like deletedAt).

export type ProjectRoleDto = "LEAD" | "MEMBER" | "VIEWER";
export type ProjectStatusDto = "ACTIVE" | "ARCHIVED";

export interface ProjectDto {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatusDto;
  createdAt: string;
  /** Who the work is for (39 BR-15); null = no client. */
  clientId: string | null;
  /** null = the client's default, then the policy's (37 BR-10). */
  defaultBillable: boolean | null;
  // The requesting user's role in this project; null when they're not a
  // member (all employees can view active projects — 03_projects.md BR-7).
  myRole: ProjectRoleDto | null;
}

export interface ProjectMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: ProjectRoleDto;
}

/** How many faces the project header stacks before "+N" (03_projects UI). */
export const PROJECT_HEADER_FACES = 5;

/** The project header's people: a few faces, the full count, the lead (PERF-17). */
export interface ProjectHeaderMembersDto {
  shown: { userId: string; name: string; avatarUrl: string | null }[];
  total: number;
  leadName: string | null;
}
