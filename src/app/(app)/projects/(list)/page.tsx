import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectsView } from "@/features/projects/components/projects-view";
import { readDirectoryUrl } from "@/features/projects/lib/project-directory-query";
import { ProjectDirectoryService } from "@/features/projects/services/project-directory.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import {
  PROJECT_PAGE_SIZE,
  STARRED_CARDS,
} from "@/features/projects/validation/project.schemas";

export const metadata: Metadata = { title: "Projects · EAGLES" };

// Server components fetch through the service layer directly (same seam
// Route Handlers use); client-side changes go through /api routes.
export default async function ProjectsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(await props.searchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first) params.set(name, first);
  }
  const { query, layout } = readDirectoryUrl(params);

  const [page, creation] = await Promise.all([
    ProjectDirectoryService.list(actor, {
      status: query.status,
      q: query.q,
      starred: query.starredOnly,
      take: PROJECT_PAGE_SIZE,
    }),
    ProjectRequestService.context(actor),
  ]);
  // Starred projects come first, so the plain page already holds them.
  const plain = query.status === "ACTIVE" && !query.q;
  const starred = plain
    ? page.items.filter((item) => item.starred)
    : (
        await ProjectDirectoryService.list(actor, {
          status: "ACTIVE",
          q: "",
          starred: true,
          take: STARRED_CARDS,
        })
      ).items;

  return (
    <ProjectsView
      initial={{ query, layout, page, starred: starred.slice(0, STARRED_CARDS) }}
      creation={creation}
    />
  );
}
