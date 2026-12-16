import { z } from "zod";

// The Inbox's query string (ADR-0076, 10_notifications Validation). One schema
// for the list and the summary, so the page and the API agree on limits.

export const NOTIFICATION_VIEWS = ["all", "unread", "mentions", "assigned"] as const;
export type NotificationView = (typeof NOTIFICATION_VIEWS)[number];

export const notificationListQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  take: z.coerce.number().int().min(1).max(50).optional(),
  view: z.enum(NOTIFICATION_VIEWS).default("all"),
  projectIds: z.array(z.string().min(1).max(64)).max(50).default([]),
  since: z.string().datetime({ offset: true }).optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const notificationSummaryQuerySchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
});

/** Reads the list query off a URL's search params (`projectId` repeats). */
export function parseNotificationListQuery(params: URLSearchParams): NotificationListQuery {
  return notificationListQuerySchema.parse({
    cursor: params.get("cursor") ?? undefined,
    take: params.get("take") ?? undefined,
    view: params.get("view") ?? undefined,
    projectIds: params.getAll("projectId"),
    since: params.get("since") ?? undefined,
  });
}
