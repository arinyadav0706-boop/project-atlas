import type { Actor } from "@/shared/types/actor";
import { LabelService } from "@/features/labels/services/label.service";
import { LabelsManager } from "@/features/labels/components/labels-manager";
import { loadPageData } from "@/shared/lib/load-page-data";
import { labelTableQuerySchema } from "@/features/labels/validation/label.schemas";

// The labels section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
// Labels are the organisation's, so the project only routes here. One page
// at a time, `?q=&page=&pageSize=` in the URL (17_labels BR-10).
export async function LabelsSection({
  actor,
  projectId,
  searchParams,
}: {
  actor: Actor;
  projectId: string;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const query = labelTableQuerySchema.parse({
    q: one(searchParams.q),
    page: one(searchParams.page),
    pageSize: one(searchParams.pageSize),
  });
  const labels = await loadPageData(() => LabelService.table(actor, query));
  return <LabelsManager initial={labels} projectId={projectId} />;
}
