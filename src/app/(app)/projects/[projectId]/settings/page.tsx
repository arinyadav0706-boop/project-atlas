import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { GeneralSection } from "@/features/projects/components/settings/sections/general-section";

// `/settings` is General (ADR-0078); every section also has its own URL.
export default async function ProjectSettingsPage(props: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await props.params;
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  return <GeneralSection actor={actor} projectId={projectId} />;
}
