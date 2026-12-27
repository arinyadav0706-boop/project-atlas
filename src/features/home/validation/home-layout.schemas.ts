import { z } from "zod";
import { HOME_PANELS, HOME_ROWS } from "@/features/home/lib/home-layout";

// Write is strict (ADR-0068 §3): every row once (eight since ADR-0100), and known panel ids
// without repeats. Shared by the dialog and PUT /api/home/layout.
export const homeLayoutSchema = z.object({
  rows: z
    .array(z.enum(HOME_ROWS))
    .length(HOME_ROWS.length)
    .refine((rows) => new Set(rows).size === rows.length, "Each row must appear once."),
  hidden: z
    .array(z.enum(HOME_PANELS))
    .max(HOME_PANELS.length)
    .refine((hidden) => new Set(hidden).size === hidden.length, "A panel can be hidden only once."),
});

export type HomeLayoutInput = z.infer<typeof homeLayoutSchema>;
