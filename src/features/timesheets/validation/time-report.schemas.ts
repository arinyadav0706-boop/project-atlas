import { z } from "zod";
import { isoDateSchema } from "@/features/timesheets/validation/timesheet.schemas";
import { MAX_RANGE_DAYS, rangeDays } from "@/features/timesheets/lib/time-report";

// Time reports' query (36_time_reports v2 §7, ADR-0085), shared by the page,
// the JSON routes and the CSV routes.

const cuid = z.string().trim().min(1).max(64);

export const REPORT_LIMITS = [10, 25, 50, 100] as const;

const rangeShape = {
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  counts: z.enum(["all", "approved"]).default("all"),
};

// BR-1: a range is closed and at most 366 days; more is refused, never clamped.
function checkRange(v: { from?: string; to?: string }, ctx: z.RefinementCtx) {
  if ((v.from === undefined) !== (v.to === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "Give both a start and an end date." });
    return;
  }
  if (v.from && v.to) {
    if (v.to < v.from) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "The end date is before the start date." });
    } else if (rangeDays(v.from, v.to) > MAX_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: `A report covers at most ${MAX_RANGE_DAYS} days. Choose a shorter period.`,
      });
    }
  }
}

const reportShape = z.object({
  ...rangeShape,
  scope: z.enum(["me", "team", "everyone", "person"]).optional(),
  teamId: cuid.optional(),
  userId: cuid.optional(),
  groupBy: z.enum(["person", "project", "activity", "client"]).optional(),
  projectId: cuid.optional(),
  activityId: cuid.optional(),
  clientId: cuid.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce
    .number()
    .int()
    .refine((n) => (REPORT_LIMITS as readonly number[]).includes(n), "Use 10, 25, 50 or 100 per page.")
    .default(25),
});

function checkScope(v: z.infer<typeof reportShape>, ctx: z.RefinementCtx) {
  checkRange(v, ctx);
  if (v.scope === "team" && !v.teamId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamId"], message: "Choose a team." });
  }
  if (v.scope === "person" && !v.userId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["userId"], message: "Choose a person." });
  }
  if ((v.scope === "me" || v.scope === "everyone") && (v.teamId || v.userId)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scope"], message: "This scope takes no team or person." });
  }
}

export const timeReportQuerySchema = reportShape.superRefine(checkScope);
export type TimeReportQuery = z.infer<typeof timeReportQuerySchema>;

export const timeReportItemsQuerySchema = z
  .object({
    ...rangeShape,
    userId: cuid,
    // The drill-down keeps the report's filters (audit T-19).
    projectId: cuid.optional(),
    activityId: cuid.optional(),
    clientId: cuid.optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .superRefine(checkRange);
export type TimeReportItemsQuery = z.infer<typeof timeReportItemsQuerySchema>;

export const timeReportExportQuerySchema = reportShape
  .extend({ kind: z.enum(["summary", "detail"]) })
  .superRefine(checkScope);
export type TimeReportExportQuery = z.infer<typeof timeReportExportQuerySchema>;

/** Searchparams → an object, dropping empty values so "?teamId=" reads as absent. */
export function queryObject(params: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) if (v !== "") out[k] = v;
  return out;
}
