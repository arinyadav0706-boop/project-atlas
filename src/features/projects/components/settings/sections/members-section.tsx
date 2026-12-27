import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { MembersSettings } from "@/features/projects/components/settings/members-settings";
import { loadPageData } from "@/shared/lib/load-page-data";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";

// The members section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function MembersSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const [project, members] = await loadPageData(() =>
    Promise.all([
      ProjectService.get(actor, projectId),
      ProjectService.listMembers(actor, projectId),
    ]),
  );
  return (
    <MembersSettings
      project={project}
      members={members}
      currentUserId={actor.userId}
      canInvite={hasCapability(actor, AdminCapability.MANAGE_USERS)}
    />
  );
}
