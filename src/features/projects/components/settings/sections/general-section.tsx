import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { GeneralSettings } from "@/features/projects/components/settings/general-settings";
import { loadPageData } from "@/shared/lib/load-page-data";

// The general section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function GeneralSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const project = await loadPageData(() => ProjectService.get(actor, projectId));
  return <GeneralSettings project={project} />;
}
