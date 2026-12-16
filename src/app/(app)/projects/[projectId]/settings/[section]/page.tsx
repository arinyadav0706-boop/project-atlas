import { notFound, redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectSettingsSection } from "@/features/projects/components/settings/project-settings-section";
import { isSettingsSection } from "@/features/projects/types/settings.types";

export default async function ProjectSettingsSectionPage(props: {
  params: Promise<{ projectId: string; section: string }>;
}) {
  const { projectId, section } = await props.params;
  if (!isSettingsSection(section)) notFound();
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  return <ProjectSettingsSection actor={actor} projectId={projectId} section={section} />;
}
