import { z } from "zod";

// Admin → Timesheets inputs (39_timesheet_admin.md §7). Shared by the forms
// and the routes.

export const ACTIVITY_CAP = 500;
export const CATEGORY_CAP = 50;
export const CLIENT_PAGE_SIZE = 25;
export const POLICY_HISTORY_PAGE_SIZE = 25;
export const CLIENT_PICKER_LIMIT = 20;

/** The fixed currency list (39 BR-12). Codes only; EAGLES shows no amounts. */
export const CURRENCIES = [
  { code: "INR", name: "Indian rupee" },
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "Pound sterling" },
  { code: "AUD", name: "Australian dollar" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "AED", name: "UAE dirham" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CHF", name: "Swiss franc" },
] as const;
const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const id = z.string().min(1).max(64);
const move = z.enum(["up", "down"]);
const billable = z.boolean().nullable();

const activityFields = {
  name: z.string().trim().min(1, "Name is required").max(100),
  categoryId: id,
  description: z.string().trim().max(500).nullable(),
  billable,
  notesRequired: z.boolean(),
  requiresProject: z.boolean(),
  requiresClient: z.boolean(),
  visibleToAllTeams: z.boolean(),
  teamIds: z.array(id).max(50),
};

export const activityInputSchema = z
  .object({
    ...activityFields,
    description: activityFields.description.default(null),
    billable: billable.default(null),
    notesRequired: z.boolean().default(false),
    requiresProject: z.boolean().default(false),
    requiresClient: z.boolean().default(false),
    visibleToAllTeams: z.boolean().default(true),
    teamIds: activityFields.teamIds.default([]),
  })
  .refine((v) => v.visibleToAllTeams || v.teamIds.length > 0, {
    message: "Choose at least one team.",
    path: ["teamIds"],
  });
export type ActivityInput = z.infer<typeof activityInputSchema>;

export const activityPatchSchema = z
  .object({
    ...activityFields,
    move,
    archived: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." })
  .refine((v) => v.visibleToAllTeams !== false || (v.teamIds?.length ?? 0) > 0, {
    message: "Choose at least one team.",
    path: ["teamIds"],
  });
export type ActivityPatch = z.infer<typeof activityPatchSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
});
export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const categoryPatchSchema = z
  .object({ name: categoryInputSchema.shape.name, move, archived: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." });
export type CategoryPatch = z.infer<typeof categoryPatchSchema>;

export const clientInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  currency: z.enum(CURRENCY_CODES),
  defaultBillable: z.boolean().default(true),
});
export type ClientInput = z.infer<typeof clientInputSchema>;

export const clientPatchSchema = z
  .object({
    name: clientInputSchema.shape.name,
    currency: clientInputSchema.shape.currency,
    defaultBillable: z.boolean(),
    archived: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." });
export type ClientPatch = z.infer<typeof clientPatchSchema>;

export const clientsQuerySchema = z.object({
  status: z.enum(["active", "archived"]).default("active"),
  q: z.string().trim().max(100).default(""),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(CLIENT_PAGE_SIZE),
});
export type ClientsQuery = z.infer<typeof clientsQuerySchema>;

export const clientPickerQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
});

export const policyHistoryQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(POLICY_HISTORY_PAGE_SIZE),
});
export type PolicyHistoryQuery = z.infer<typeof policyHistoryQuerySchema>;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const weekdayIndex = z.number().int().min(0).max(6);

export const policyChangeSchema = z
  .object({
    timezone: z.string().min(1).max(64).refine(isTimeZone, "Choose a valid time zone."),
    weekStartDay: weekdayIndex,
    dueWeekday: weekdayIndex,
    dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM."),
    autoLockOnApproval: z.boolean(),
    lockAfterDays: z.number().int().min(1).max(365).nullable(),
    overtimeDailyMinutes: z.number().int().min(1).max(1440).nullable(),
    notesRequired: z.enum(["NONE", "BILLABLE", "ALL"]),
    defaultBillable: z.boolean(),
    employeesMayOverrideBillable: z.boolean(),
    approverRelations: z.array(z.enum(["REPORTING", "FUNCTIONAL", "PROJECT"])).min(1, "Turn on at least one approver."),
    approvalMode: z.enum(["PARALLEL", "SEQUENTIAL"]),
  })
  .refine((v) => new Set(v.approverRelations).size === v.approverRelations.length, {
    message: "Each approver can be chosen once.",
    path: ["approverRelations"],
  });
export type PolicyChangeInput = z.infer<typeof policyChangeSchema>;
