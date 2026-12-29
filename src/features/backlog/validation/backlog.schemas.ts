import { z } from "zod";

// The next page of epic groups (PERF-31): an epic id from the previous
// response. Absent or blank means the first page.
export const epicCursorSchema = z.string().trim().max(200).optional();

export function parseEpicCursor(raw: string | null): string | undefined {
  return epicCursorSchema.parse(raw ?? undefined) || undefined;
}
