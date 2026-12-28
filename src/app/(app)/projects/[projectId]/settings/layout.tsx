import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { AutomationService } from "@/features/automations/services/automation.service";
import { RecurrenceService } from "@/features/recurrence/services/recurrence.service";
import { SettingsNav } from "@/features/projects/components/settings/settings-nav";
import { SettingsBanner } from "@/features/projects/components/settings/settings-banner";
import { loadPageData } from "@/shared/lib/load-page-data";

// Stitch 22: the 240px section list beside whichever section is open, each at
// its own URL (ADR-0078). The counts are the nav's only read; each section
// loads its own data.
export default async function ProjectSettingsLayout(props: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await props.params;
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const [project, memberCount, statuses, labels, components, fields, rules, schedules] =
    await loadPageData(() =>
      Promise.all([
        ProjectService.get(actor, projectId),
        ProjectService.countMembers(actor, projectId),
        WorkflowService.listStatuses(actor, projectId),
        LabelService.list(actor),
        ComponentService.list(actor, projectId),
        CustomFieldService.forProject(actor, projectId),
        AutomationService.count(actor, projectId),
        RecurrenceService.count(actor, projectId),
      ]),
    );

  return (
    <div className="mt-2 grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <SettingsNav
        projectId={projectId}
        counts={{
          members: memberCount,
          statuses: statuses.length,
          labels: labels.items.length,
          components: components.items.length,
          fields: fields.enabled.length,
          automations: rules,
          recurring: schedules,
        }}
      />
      <div className="flex min-w-0 flex-col gap-6">
        {project.myRole !== "LEAD" && <SettingsBanner role={project.myRole} />}
        {props.children}
      </div>
    </div>
  );
}
