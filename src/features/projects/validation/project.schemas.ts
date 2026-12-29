import { z } from "zod";
import { PROJECT_PAGE_SIZE, STARRED_CARDS } from "@/features/projects/types/project-directory.types";

// Shared between client forms (zodResolver) and server route validation —
// one schema per action (Coding Standards §3). Constraints come from
// docs/02_Modules/03_projects.md §Validation.

export const createProjectSchema = z.object({
  key: z
    .string()
    .regex(
      /^[A-Z][A-Z0-9]{1,9}$/,
      "Use 2–10 capital letters or digits, starting with a letter",
    ),
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z.string().trim().max(2000).optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  // 03_projects BR-11, 39 BR-15: who the work is for, and its billable default.
  clientId: z.string().min(1).max(64).nullable().optional(),
  defaultBillable: z.boolean().nullable().optional(),
});

// `z.email("…")` on its own would also put this message on a non-string body.
export const addProjectMemberSchema = z.object({
  email: z.string().check(z.email("Enter a valid email of an existing user")),
  role: z.enum(["LEAD", "MEMBER", "VIEWER"]),
});

export const updateProjectMemberSchema = z.object({
  role: z.enum(["LEAD", "MEMBER", "VIEWER"]),
});

// In the directory types so the page reads them without loading zod (PERF-26).
export { PROJECT_PAGE_SIZE, STARRED_CARDS };

/** The query string of GET /projects. */
export const projectDirectoryQuerySchema = z.object({
  status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  q: z.string().trim().max(100).default(""),
  starred: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  cursor: z.string().max(200).optional(),
  take: z.coerce.number().int().min(1).max(100).default(PROJECT_PAGE_SIZE),
});

export type ProjectDirectoryQuery = z.infer<typeof projectDirectoryQuerySchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
export type UpdateProjectMemberInput = z.infer<typeof updateProjectMemberSchema>;
