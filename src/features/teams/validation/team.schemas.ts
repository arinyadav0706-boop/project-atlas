import { z } from "zod";
import {
  TEAM_COLLAPSED_MAX,
  TEAM_OPTION_IDS_MAX,
  TEAM_OPTION_PAGE_MAX,
  TEAM_OPTION_PAGE_SIZE,
  TEAM_PAGE_MAX,
  TEAM_PAGE_SIZE,
} from "@/features/teams/types/team.types";

// One schema per action, shared client/server (Coding Standards §3).
// Constraints from docs/02_Modules/20_teams.md §Validation.

const name = z.string().trim().min(1, "Team name is required").max(80);
const optionalId = z.string().min(1).nullable().optional();

export const createTeamSchema = z.object({
  name,
  managerId: optionalId,
  parentTeamId: optionalId,
});

export const updateTeamSchema = z.object({
  name: name.optional(),
  managerId: z.string().min(1).nullable().optional(),
  parentTeamId: z.string().min(1).nullable().optional(),
});

export const addTeamMemberSchema = z.object({
  userId: z.string().min(1),
});

// Postgres refuses a NUL byte in text (22021); a bad request, not a 500.
const search = z
  .string()
  .trim()
  .max(80)
  .refine((q) => !q.includes("\u0000"), "Search can't contain a NUL character.")
  .optional();

// Comma-separated ids, as a query string carries them: "a,b".
function idList(max: number) {
  return z
    .string()
    .max(max * 64)
    .transform((raw) => [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(64)).max(max))
    .optional();
}

// GET /admin/teams (20_teams BR-12, FILT-31).
export const teamListQuerySchema = z.object({
  q: search,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(TEAM_PAGE_MAX).default(TEAM_PAGE_SIZE),
  collapsed: idList(TEAM_COLLAPSED_MAX),
});

// GET /admin/teams/parent-options (BR-4, BR-12).
export const teamParentOptionsQuerySchema = z.object({
  teamId: z.string().min(1).max(64).optional(),
  q: search,
  take: z.coerce.number().int().min(1).max(TEAM_OPTION_PAGE_MAX).default(TEAM_OPTION_PAGE_SIZE),
  ids: idList(TEAM_OPTION_IDS_MAX),
});

export type TeamListQuery = z.infer<typeof teamListQuerySchema>;
export type TeamParentOptionsQuery = z.infer<typeof teamParentOptionsQuerySchema>;
export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;
