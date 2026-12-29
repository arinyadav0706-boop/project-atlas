import { z } from "zod";
import { GRANTABLE_CAPABILITIES } from "@/features/admin/authz/capabilities";

const orgRole = z.enum(["ADMIN", "MEMBER"]);

// Invite (14_user_management.md BR-2/BR-3). Domain allow-list is checked in the
// service (it needs env), not here. `.check(z.email())` rather than `z.email()`:
// a format schema tests the raw value before any `.trim()` chained after it, so
// " Ada@Example.com " would be refused instead of trimmed and lower-cased (GL-14).
export const inviteUserSchema = z.object({
  email: z.string().trim().toLowerCase().check(z.email()).max(255),
  name: z.string().trim().min(1).max(100),
  orgRole: orgRole.default("MEMBER"),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

// Update org role and/or active status — at least one field required.
export const updateUserAdminSchema = z
  .object({
    orgRole: orgRole.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.orgRole !== undefined || v.isActive !== undefined, {
    error: "Provide orgRole and/or isActive.",
  });
export type UpdateUserAdminInput = z.infer<typeof updateUserAdminSchema>;

// List query (coerced from string params); pageSize bounded.
export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().min(1).max(100).optional(),
  role: orgRole.optional(),
  /** invited: active and never signed in — the rows with the Invited pill (audit S-15). */
  status: z.enum(["active", "invited", "inactive"]).optional(),
  capability: z.enum(GRANTABLE_CAPABILITIES).optional(),
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

// The {capability} path segment of grant/revoke (ADR-0083 §1). Parsed in the
// service after the permission check, so a non-admin learns nothing from a 422.
export const capabilityParamSchema = z.enum(GRANTABLE_CAPABILITIES);
