"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import { Badge } from "@/shared/components/ui/badge";
import { ViewOnlyBadge } from "@/shared/components/ui/view-only-badge";
import { CreateIssueDialog } from "@/features/issues/components/create-issue-dialog";
import { StarProjectButton } from "@/features/projects/components/star-project-button";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import type { ProjectDto } from "@/features/projects/types/project.types";

// The head of every project page, as Stitch 06 draws it: the round key tile,
// the name and its star, "description · Lead: name", the member stack, the
// Create issue pill, then the underline tabs.

const STACK = 5;
const ISSUE_PAGE = /^\/projects\/[^/]+\/issues\/[^/]+/;

export interface HeaderMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export function ProjectHeader({
  project,
  starred,
  leadName,
  members,
  canWrite,
}: {
  project: Pick<ProjectDto, "id" | "key" | "name" | "description" | "status" | "myRole">;
  starred: boolean;
  leadName: string | null;
  members: HeaderMember[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  // Stitch 11 and 11b give an issue's own page no project head: its breadcrumb
  // names the project, and the page needs the height.
  if (ISSUE_PAGE.test(pathname)) return null;
  const subtitle = [project.description, leadName && `Lead: ${leadName}`]
    .filter(Boolean)
    .join(" · ");
  const shown = members.slice(0, STACK);
  const more = members.length - shown.length;

  return (
    <section className="flex shrink-0 flex-col px-4 pt-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 pb-6">
        <div className="flex min-w-0 grow basis-64 items-start gap-4">
          <ProjectKeyChip projectKey={project.key} size="circle" />
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
                {project.name}
              </h1>
              <StarProjectButton projectId={project.id} initialStarred={starred} />
              {project.status === "ARCHIVED" && <Badge variant="outline">Archived</Badge>}
              {project.myRole === "VIEWER" && <ViewOnlyBadge />}
            </div>
            {subtitle && (
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          {shown.length > 0 && (
            <div
              className="flex items-center -space-x-1.5"
              aria-label={`${members.length} members`}
            >
              {shown.map((m) => (
                <span
                  key={m.userId}
                  title={m.name}
                  className={cn(
                    "flex size-7 items-center justify-center overflow-hidden rounded-full font-mono text-[11px] font-semibold ring-2 ring-surface",
                    stableTinted(m.name),
                  )}
                >
                  {m.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- avatars come from the sign-in provider, any host
                    <img src={m.avatarUrl} alt="" className="size-full object-cover" />
                  ) : (
                    initialsOf(m.name)
                  )}
                </span>
              ))}
              {more > 0 && (
                <span className="flex size-7 items-center justify-center rounded-full bg-muted font-mono text-[10px] font-medium text-muted-foreground ring-2 ring-surface">
                  +{more}
                </span>
              )}
            </div>
          )}
          {canWrite && (
            <CreateIssueDialog
              projectId={project.id}
              onCreated={() => router.refresh()}
              trigger={
                <button
                  type="button"
                  className="flex h-8 items-center gap-1.5 rounded-full bg-eagle px-3.5 text-xs font-semibold text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
                >
                  <MaterialSymbol name="add:opsz=24" size={16} />
                  Create issue
                </button>
              }
            />
          )}
        </div>
      </div>
      <ProjectTabs projectId={project.id} />
    </section>
  );
}

const TABS = [
  ["issues", "Issues"],
  ["board", "Board"],
  ["backlog", "Backlog"],
  ["timeline", "Timeline"],
  ["calendar", "Calendar"],
  ["reports", "Reports"],
  ["settings", "Settings"],
] as const;

/** Stitch 06's underline tabs: text only, the active one bold over a blue line. */
function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/projects/${projectId}`;
  return (
    <nav
      aria-label="Project"
      className="flex items-center gap-8 overflow-x-auto border-b border-border text-sm font-medium"
    >
      {TABS.map(([segment, label]) => {
        const href = `${base}/${segment}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={segment}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 whitespace-nowrap border-b-2 pb-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              active
                ? "border-brand font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
