import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { ComponentService } from "@/features/components/services/component.service";
import { ComponentsManager } from "@/features/components/components/components-manager";
import { loadPageData } from "@/shared/lib/load-page-data";

// The components section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function ComponentsSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const [components, members] = await loadPageData(() =>
    Promise.all([
      ComponentService.list(actor, projectId),
      ProjectService.listMembers(actor, projectId),
    ]),
  );
  return (
    <ComponentsManager
      projectId={projectId}
      members={members.map((m) => ({ userId: m.userId, name: m.name }))}
      initial={components}
    />
  );
}
