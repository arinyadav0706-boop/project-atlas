import type { Actor } from "@/shared/types/actor";
import { LabelService } from "@/features/labels/services/label.service";
import { LabelsManager } from "@/features/labels/components/labels-manager";
import { loadPageData } from "@/shared/lib/load-page-data";

// The labels section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
// Labels are the organisation's, so the project only routes here.
export async function LabelsSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const labels = await loadPageData(() => LabelService.list(actor));
  return <LabelsManager initial={labels} projectId={projectId} />;
}
