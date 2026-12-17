import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { LabelService } from "@/features/labels/services/label.service";
import { AutomationsManager } from "@/features/automations/components/automations-manager";
import { AutomationService } from "@/features/automations/services/automation.service";
import { loadPageData } from "@/shared/lib/load-page-data";

// The automations section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function AutomationsSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const [members, rules, statuses, labels] = await loadPageData(() =>
    Promise.all([
      ProjectService.listMembers(actor, projectId),
      AutomationService.list(actor, projectId),
      WorkflowService.listStatuses(actor, projectId),
      LabelService.list(actor),
    ]),
  );
  return (
    <AutomationsManager
      projectId={projectId}
      members={members.map((m) => ({ userId: m.userId, name: m.name }))}
      initial={rules}
      statuses={statuses}
      labels={labels.items}
    />
  );
}
