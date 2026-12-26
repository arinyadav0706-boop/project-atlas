import type { Actor } from "@/shared/types/actor";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { ProjectCustomFields } from "@/features/custom-fields/components/project-custom-fields";
import { loadPageData } from "@/shared/lib/load-page-data";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";

// The fields section of a project's settings (ADR-0078), at its own route so
// its page loads only this section's code (PERF-16).
export async function FieldsSection({ actor, projectId }: { actor: Actor; projectId: string }) {
  const fields = await loadPageData(() => CustomFieldService.forProject(actor, projectId));
  // Only someone who can define fields is pointed at where they're defined (audit S-5).
  return (
    <ProjectCustomFields
      projectId={projectId}
      initial={fields}
      canDefineFields={hasCapability(actor, AdminCapability.MANAGE_CUSTOM_FIELDS)}
    />
  );
}
