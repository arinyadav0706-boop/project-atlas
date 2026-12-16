import type { Actor } from "@/shared/types/actor";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { GeneralSettings } from "@/features/projects/components/settings/general-settings";
import { MembersSettings } from "@/features/projects/components/settings/members-settings";
import { StatusManager } from "@/features/workflow/components/status-manager";
import { LabelsManager } from "@/features/labels/components/labels-manager";
import { ComponentsManager } from "@/features/components/components/components-manager";
import { ProjectCustomFields } from "@/features/custom-fields/components/project-custom-fields";
import { AutomationsManager } from "@/features/automations/components/automations-manager";
import { RecurrenceManager } from "@/features/recurrence/components/recurrence-manager";
import { AutomationService } from "@/features/automations/services/automation.service";
import { RecurrenceService } from "@/features/recurrence/services/recurrence.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import type { SettingsSection } from "@/features/projects/types/settings.types";

// One section of a project's settings (ADR-0078). Each loads only what it
// draws, so opening Labels doesn't also read members, statuses and fields.
export async function ProjectSettingsSection({
  actor,
  projectId,
  section,
}: {
  actor: Actor;
  projectId: string;
  section: SettingsSection;
}) {
  switch (section) {
    case "general": {
      const project = await loadPageData(() => ProjectService.get(actor, projectId));
      return <GeneralSettings project={project} />;
    }
    case "members": {
      const [project, members] = await loadPageData(() =>
        Promise.all([
          ProjectService.get(actor, projectId),
          ProjectService.listMembers(actor, projectId),
        ]),
      );
      return <MembersSettings project={project} members={members} currentUserId={actor.userId} />;
    }
    case "statuses": {
      const workflow = await loadPageData(() => WorkflowService.get(actor, projectId));
      return <StatusManager projectId={projectId} initial={workflow} />;
    }
    case "labels": {
      const labels = await loadPageData(() => LabelService.list(actor));
      return <LabelsManager initial={labels} />;
    }
    case "components": {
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
    case "fields": {
      const fields = await loadPageData(() => CustomFieldService.forProject(actor, projectId));
      return <ProjectCustomFields projectId={projectId} initial={fields} />;
    }
    case "automations": {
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
    case "recurring": {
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
  }
}
