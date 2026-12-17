import type { Actor } from "@/shared/types/actor";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { StatusManager } from "@/features/workflow/components/status-manager";
import { loadPageData } from "@/shared/lib/load-page-data";

// The statuses section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function StatusesSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const workflow = await loadPageData(() => WorkflowService.get(actor, projectId));
  return <StatusManager projectId={projectId} initial={workflow} />;
}
