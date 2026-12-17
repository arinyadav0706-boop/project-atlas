import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { LabelsSection } from "@/features/projects/components/settings/sections/labels-section";

// /settings/labels (ADR-0078). A route of its own rather than a branch of
// [section], so the page loads only this section's code (PERF-16).
export default async function LabelsSettingsPage(props: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await props.params;
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  return <LabelsSection actor={actor} projectId={projectId} />;
}
