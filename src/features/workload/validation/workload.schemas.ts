import { z } from "zod";

// One schema per action, shared client/server (Coding Standards §3).
// Ids are opaque bounded strings — NOT `.cuid()`. Validating the id *format*
// buys no security here (the real guard is the org-scoped lookup that 404s in
// WorkloadService) and it breaks every id we did not mint ourselves: seeded
// demo data, and anything imported during a client migration.
const id = z.string().min(1).max(64);

// The Active sprints filter (21_workload BR-18). Only the literal counts.
const sprint = z.literal("active");

export const workloadQuerySchema = z
  .object({
    teamId: id.optional(),
    // A project the caller leads (BR-17).
    projectId: id.optional(),
    sprint: sprint.optional(),
  })
  // Two scopes at once has no meaning: a team's people across every project,
  // or one project's people in that project — never both.
  .refine((q) => !(q.teamId && q.projectId), {
    error: "Choose a team or a project, not both.",
    path: ["projectId"],
  });

export const workloadUserParamsSchema = z.object({
  userId: id,
});

// The drill-in carries the narrowing of the page it was opened from (BR-11).
export const workloadUserQuerySchema = z.object({
  projectId: id.optional(),
  sprint: sprint.optional(),
});

// A grid cell's issues (BR-22): the page's narrowing, plus which column. A
// date's being one of the grid's current weeks is the service's check — only
// it knows the organization's today. `total` is the Total column (BR-23).
const cellFields = {
  week: z.union([z.enum(["overdue", "later", "unscheduled", "total"]), z.iso.date()]),
  teamId: id.optional(),
  projectId: id.optional(),
  sprint: sprint.optional(),
  // Opaque keyset cursor (WL-13); its contents are the service's to read.
  cursor: z.string().min(1).max(200).optional(),
};

export const workloadCellQuerySchema = z
  .object(cellFields)
  .refine((q) => !(q.teamId && q.projectId), {
    error: "Choose a team or a project, not both.",
    path: ["projectId"],
  });

// A Total-row figure's issues (BR-23): the grid's people are the scope's, so
// the scope must be named — the page always knows which one it is showing.
export const workloadColumnQuerySchema = z
  .object(cellFields)
  .refine((q) => !(q.teamId && q.projectId), {
    error: "Choose a team or a project, not both.",
    path: ["projectId"],
  })
  .refine((q) => Boolean(q.teamId || q.projectId), {
    error: "Choose a team or a project.",
    path: ["teamId"],
  });

export type WorkloadQuery = z.infer<typeof workloadQuerySchema>;
export type WorkloadCellQuery = z.infer<typeof workloadCellQuerySchema>;
export type WorkloadColumnQuery = z.infer<typeof workloadColumnQuerySchema>;
export type WorkloadUserQuery = z.infer<typeof workloadUserQuerySchema>;

/**
 * The pages' reader for the same keys (21_workload §7). A link is read by a
 * person, so a malformed value is dropped rather than failing the page; with
 * both scopes present the team wins, as it is the page's default kind.
 */
export function workloadQueryFromSearchParams(params: {
  teamId?: string | string[];
  projectId?: string | string[];
  sprint?: string | string[];
}): WorkloadQuery {
  const one = (value: string | string[] | undefined): string | undefined => {
    const v = Array.isArray(value) ? value[0] : value;
    return id.safeParse(v).success ? v : undefined;
  };
  const teamId = one(params.teamId);
  const projectId = teamId ? undefined : one(params.projectId);
  const sprintValue = Array.isArray(params.sprint) ? params.sprint[0] : params.sprint;
  return {
    ...(teamId ? { teamId } : {}),
    ...(projectId ? { projectId } : {}),
    ...(sprint.safeParse(sprintValue).success ? { sprint: "active" as const } : {}),
  };
}
