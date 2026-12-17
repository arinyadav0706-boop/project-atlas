import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { RecurrenceManager } from "@/features/recurrence/components/recurrence-manager";
import { RecurrenceService } from "@/features/recurrence/services/recurrence.service";
import { loadPageData } from "@/shared/lib/load-page-data";

// The recurring section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function RecurringSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const [members, recurrences] = await loadPageData(() =>
    Promise.all([
      ProjectService.listMembers(actor, projectId),
      RecurrenceService.list(actor, projectId),
    ]),
  );
  return (
    <RecurrenceManager
      projectId={projectId}
      members={members.map((m) => ({ userId: m.userId, name: m.name }))}
      initial={recurrences}
    />
  );
}
