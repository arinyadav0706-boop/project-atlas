import { Suspense } from "react";
import { redirect, notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { RecordProjectVisit } from "@/features/home/components/record-project-visit";
import { FavoriteService } from "@/features/home/services/favorite.service";
import { NotFoundError } from "@/shared/lib/errors";
import { AppFrame } from "@/shared/components/layout/app-frame";
import { ProjectHeader } from "@/features/projects/components/project-header";
import { SetBreadcrumb } from "@/shared/components/app-shell/breadcrumb";
import { IssueDrawer } from "@/features/issues/components/drawer/issue-drawer";

// The shell around every project-scoped page (Issues, Board, Backlog, …),
// fetched once here so the pages render only their own content. The header is
// Stitch 06's; the breadcrumb lives in the shell's top bar.
export default async function ProjectLayout(props: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const params = await props.params;
  const { children } = props;

  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  let project;
  try {
    project = await ProjectService.get(actor, params.projectId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const [starred, members] = await Promise.all([
    FavoriteService.isProjectStarred(actor, params.projectId),
    ProjectService.listMembers(actor, params.projectId),
  ]);
  const canWrite =
    project.status === "ACTIVE" && (project.myRole === "LEAD" || project.myRole === "MEMBER");

  return (
    <AppFrame>
      <RecordProjectVisit projectId={params.projectId} />
      <SetBreadcrumb items={[{ label: "Projects", href: "/projects" }, { label: project.name }]} />
      <ProjectHeader
        project={project}
        starred={starred}
        leadName={members.find((m) => m.role === "LEAD")?.name ?? null}
        members={members.map((m) => ({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl }))}
        canWrite={canWrite}
      />

      {/* Padded, because the pages after Issues are not ported yet and expect
          it. Issues and the Board cancel it with `Bleed`; the padding goes
          when the last project page is ported. */}
      <div className="min-h-0 flex-1 overflow-auto p-5">{children}</div>

      {/* Opened by `?issue=KEY` on any page here (04_issues BR-15). Suspense:
          it reads the query string on the client. */}
      <Suspense fallback={null}>
        <IssueDrawer
          projectId={params.projectId}
          projectName={project.name}
          viewerId={actor.userId}
        />
      </Suspense>
    </AppFrame>
  );
}
