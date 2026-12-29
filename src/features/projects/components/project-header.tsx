"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import { Badge } from "@/shared/components/ui/badge";
import { ViewOnlyBadge } from "@/shared/components/ui/view-only-badge";
import { LazyCreateIssueDialog } from "@/features/issues/components/lazy-create-issue-dialog";
import { StarProjectButton } from "@/features/projects/components/star-project-button";
import { initialsOf, stableColour, stableTint } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { PROJECT_HEADER_FACES, type ProjectDto } from "@/features/projects/types/project.types";

// The head of every project page: the key tile, the name and its star,
// "description · Lead: name", the member stack, the Create issue pill, then
// the underline tabs. Stitch draws it differently on 06 (Issues), 07 (Board),
// 08 (Backlog) and 14 (Timeline), and each tab follows its own screen; the
// other tabs have no screen of their own and take 06's.

const ISSUE_PAGE = /^\/projects\/[^/]+\/issues\/[^/]+/;
const TAB_SEGMENT = /^\/projects\/[^/]+\/([^/]+)/;

type Look = "issues" | "board" | "backlog" | "timeline";

function lookOf(pathname: string): Look {
  const segment = TAB_SEGMENT.exec(pathname)?.[1];
  return segment === "board" || segment === "backlog" || segment === "timeline" ? segment : "issues";
}

const LOOK: Record<
  Look,
  {
    section: string;
    top: string;
    left: string;
    chip: string;
    title: string;
    subtitle: string;
    face: string;
    more: string;
    create: string;
  }
> = {
  issues: {
    section: "pt-6 md:px-8",
    top: "items-start pb-6",
    left: "items-start gap-4",
    chip: "",
    title: "text-2xl font-semibold tracking-tight",
    subtitle: "text-sm",
    face: "size-7 font-mono text-[11px] font-semibold ring-2 ring-surface",
    more: "size-7 font-mono text-[10px] font-medium ring-2 ring-surface",
    create: "h-8 px-3.5",
  },
  board: {
    section: "pt-8 md:px-8",
    top: "items-start pb-5",
    left: "items-center gap-3.5",
    chip: "size-11 rounded-xl font-sans font-bold text-base",
    title: "text-2xl font-bold tracking-tight",
    subtitle: "text-xs",
    face: "size-7 text-[10px] font-semibold text-white ring-2 ring-surface",
    more: "size-7 text-[10px] font-semibold ring-2 ring-surface",
    create: "h-9 px-4",
  },
  backlog: {
    section: "pt-5 md:px-6",
    top: "items-center pb-4",
    left: "items-center gap-3.5",
    chip: "size-10 rounded-xl font-sans font-bold text-sm tracking-wide",
    title: "text-xl font-bold leading-tight",
    subtitle: "text-xs",
    face: "size-6 border-2 border-surface text-[10px] font-semibold text-white ring-1 ring-border",
    more: "size-6 border-2 border-surface text-[9px] font-bold ring-1 ring-border",
    create: "h-8 px-3.5",
  },
  timeline: {
    section: "pt-6 md:px-8",
    top: "items-start pb-6",
    left: "items-start gap-4",
    chip: "",
    title: "text-[22px] font-semibold tracking-tight",
    subtitle: "text-sm",
    face: "size-7 font-mono text-[11px] font-semibold ring-2 ring-surface",
    more: "size-7 font-mono text-[10px] font-medium ring-2 ring-surface",
    create: "h-8 px-3.5",
  },
};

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
  memberCount,
  canWrite,
}: {
  project: Pick<ProjectDto, "id" | "key" | "name" | "description" | "status" | "myRole">;
  starred: boolean;
  leadName: string | null;
  /** The first PROJECT_HEADER_FACES members; `memberCount` counts them all. */
  members: HeaderMember[];
  memberCount: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const look = lookOf(pathname);
  const css = LOOK[look];
  // 07 and 08 draw people on solid grounds with white letters; 06 on tints.
  const solid = look === "board" || look === "backlog";
  // Stitch 11 and 11b give an issue's own page no project head: its breadcrumb
  // names the project, and the page needs the height.
  if (ISSUE_PAGE.test(pathname)) return null;
  const subtitle = [project.description, leadName && `Lead: ${leadName}`]
    .filter(Boolean)
    .join(" · ");
  const shown = members.slice(0, PROJECT_HEADER_FACES);
  const more = memberCount - shown.length;

  return (
    <section className={cn("flex shrink-0 flex-col px-4", css.section)}>
      <div className={cn("flex flex-wrap justify-between gap-x-6 gap-y-4", css.top)}>
        <div className={cn("flex min-w-0 grow basis-64", css.left)}>
          <ProjectKeyChip
            projectKey={project.key}
            size="circle"
            className={cn(
              stableTint(project.key),
              css.chip,
              // A fourth letter only fits the square tiles a size down.
              css.chip && project.key.length > 3 && (look === "board" ? "text-sm" : "text-xs"),
            )}
          />
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className={cn("truncate text-foreground", css.title)}>
                {project.name}
              </h1>
              <StarProjectButton projectId={project.id} initialStarred={starred} />
              {project.status === "ARCHIVED" && <Badge variant="outline">Archived</Badge>}
              {project.myRole === "VIEWER" && <ViewOnlyBadge />}
            </div>
            {subtitle && (
              <p className={cn("mt-0.5 truncate text-muted-foreground", css.subtitle)}>{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          {shown.length > 0 && (
            // The people are the project's members list (audit P-22); every
            // role can read it, only a lead changes it (ADR-0078).
            <Link
              href={`/projects/${project.id}/settings/members`}
              aria-label={`${memberCount} members — see all`}
              title="See all members"
              className="flex items-center -space-x-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              {shown.map((m) => (
                <span
                  key={m.userId}
                  title={m.name}
                  className={cn(
                    "flex items-center justify-center overflow-hidden rounded-full",
                    css.face,
                    solid ? stableColour(m.name) : stableTint(m.name),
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
                <span
                  className={cn(
                    "flex items-center justify-center rounded-full bg-muted text-muted-foreground",
                    css.more,
                  )}
                >
                  +{more}
                </span>
              )}
            </Link>
          )}
          {canWrite && (
            <LazyCreateIssueDialog
              projectId={project.id}
              onCreated={() => router.refresh()}
              trigger={
                <button
                  type="button"
                  className={cn(
                    "flex items-center gap-1.5 rounded-full bg-eagle text-xs font-semibold text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2",
                    css.create,
                  )}
                >
                  {look === "board" ? (
                    <MaterialSymbol name={ms.add_wght450} size={16} />
                  ) : look === "backlog" ? (
                    <MaterialSymbol name={ms.add_wght600} size={14} />
                  ) : (
                    <MaterialSymbol name={ms.add_opsz24} size={16} />
                  )}
                  Create issue
                </button>
              }
            />
          )}
        </div>
      </div>
      <ProjectTabs projectId={project.id} look={look} />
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

/**
 * Underline tabs: text only, the active one bold over a blue line. 06 and 07
 * write it in ink at 14px; 08 (12px) and 14 (13px) write it in blue.
 */
const TAB_LOOK: Record<Look, { nav: string; tab: string; active: string }> = {
  issues: { nav: "items-center gap-8 text-sm", tab: "pb-3", active: "-mb-px text-foreground" },
  board: { nav: "items-center gap-8 text-sm", tab: "pb-3", active: "text-foreground" },
  backlog: { nav: "gap-6 text-xs", tab: "pb-3", active: "text-accent" },
  timeline: { nav: "items-center gap-6 text-[13px]", tab: "py-2.5", active: "text-accent" },
};

function ProjectTabs({ projectId, look }: { projectId: string; look: Look }) {
  const pathname = usePathname();
  const base = `/projects/${projectId}`;
  const css = TAB_LOOK[look];
  return (
    <nav
      aria-label="Project"
      className={cn("flex overflow-x-auto border-b border-border font-medium", css.nav)}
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
              "shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              css.tab,
              active
                ? cn("border-b-2 border-brand font-semibold", css.active)
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
