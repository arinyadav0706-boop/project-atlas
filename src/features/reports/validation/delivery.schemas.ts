import { z } from "zod";
import { DEFAULT_DELIVERY_RANGE, DELIVERY_RANGES, type DeliveryRange } from "@/features/reports/lib/delivery";

// GET /api/reports/delivery (11_reports BR-10). A blank param is no
// constraint, like the issue filter's (`?teamId=` from a cleared picker).
const optionalId = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().min(1).max(64).optional(),
);

export const deliveryQuerySchema = z.object({
  weeks: z.preprocess(
    (v) => (v === undefined || v === "" ? DEFAULT_DELIVERY_RANGE : Number(v)),
    z
      .number()
      .refine((n): n is DeliveryRange => (DELIVERY_RANGES as readonly number[]).includes(n), {
        message: `Use one of ${DELIVERY_RANGES.join(", ")}.`,
      }),
  ),
  projectId: optionalId,
  teamId: optionalId,
});

export interface DeliveryQuery {
  weeks: DeliveryRange;
  projectId?: string;
  teamId?: string;
}

/** The API's reader: a malformed value is a 422. */
export function parseDeliveryQuery(q: URLSearchParams): DeliveryQuery {
  const parsed = deliveryQuerySchema.parse({
    weeks: q.get("weeks") ?? undefined,
    projectId: q.get("projectId") ?? undefined,
    teamId: q.get("teamId") ?? undefined,
  });
  return { ...parsed, weeks: parsed.weeks as DeliveryRange };
}

/** The page's reader: a link with a bad range still opens, on the default. */
export function parseDeliveryQueryLeniently(q: URLSearchParams): DeliveryQuery {
  try {
    return parseDeliveryQuery(q);
  } catch {
    const rest = new URLSearchParams(q);
    rest.delete("weeks");
    try {
      return parseDeliveryQuery(rest);
    } catch {
      return { weeks: DEFAULT_DELIVERY_RANGE };
    }
  }
}
