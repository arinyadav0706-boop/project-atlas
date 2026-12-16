import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectSettingsSection } from "@/features/projects/components/settings/project-settings-section";

// `/settings` is General (ADR-0078); every section also has its own URL.
export default async function ProjectSettingsPage(props: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await props.params;
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  return <ProjectSettingsSection actor={actor} projectId={projectId} section="general" />;
}
