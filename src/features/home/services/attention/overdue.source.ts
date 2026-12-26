import { HomeRepository } from "@/features/home/repositories/home.repository";
import { addDays } from "@/shared/lib/day";
import { zonedDayStart } from "@/shared/lib/org-day";
import { orgClock } from "@/shared/lib/org-day.server";
import type { AttentionSource } from "@/features/home/types/attention";
import type { AttentionItemDto } from "@/features/home/types/home.types";
import { shortAgo } from "./ago";

// BR-21: my open issue is past its due date (12_Metrics "Overdue": due on a day
// before today). It became overdue at the start of the day after its due date,
// on the organization's clock (ADR-0095), which is when it ranks among the
// other items.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const overdueSource: AttentionSource = {
  key: "overdue",

  async collect({ actor, memberProjectIds, limit }): Promise<AttentionItemDto[]> {
    const now = Date.now();
    const clock = await orgClock(actor.organizationId, new Date(now));
    const rows = await HomeRepository.overdueMine(memberProjectIds, actor.userId, clock.today, limit);
    return rows.flatMap((r) => {
      if (!r.dueDate) return [];
      const since = zonedDayStart(addDays(r.dueDate, 1), clock.timeZone);
      const due = `${r.dueDate.getUTCDate()} ${MONTHS[r.dueDate.getUTCMonth()]}`;
      return [
        {
          id: `overdue:${r.id}`,
          kind: "OVERDUE" as const,
          title: `${r.key} passed its due date`,
          detail: `Due ${due} · ${r.title}`,
          href: `/projects/${r.projectId}/issues/${r.id}`,
          actorId: null,
          occurredAt: since.toISOString(),
          occurredAgo: shortAgo(since, now),
        },
      ];
    });
  },
};
