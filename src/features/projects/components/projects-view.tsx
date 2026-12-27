"use client";

import { useRef } from "react";
import Link from "next/link";
import { CircleAlert, X } from "lucide-react";
import { CreateProjectDialog } from "@/features/projects/components/create-project-dialog";
import { ProjectRequestStrip } from "@/features/projects/components/project-request-strip";
import { RequestProjectDialog } from "@/features/projects/components/request-project-dialog";
import type { ProjectCreationContextDto } from "@/features/projects/types/project-request.types";
import { DOTS_BUTTON } from "@/features/projects/components/project-actions";
import { ProjectCard } from "@/features/projects/components/project-card";
import { ProjectsTable } from "@/features/projects/components/projects-table";
import {
  useProjectDirectory,
  type ProjectDirectoryInitial,
} from "@/features/projects/hooks/use-project-directory";
import { PROJECT_PAGE_SIZE } from "@/features/projects/types/project-directory.types";
import { Pagination } from "@/shared/components/data/pagination";
import {
  DotsLine,
  FolderPlusLine,
  GridLine,
  ListLine,
  SearchLine,
} from "@/shared/components/icons/line-icons";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { cn } from "@/shared/lib/utils";

// Screen 05 (03_projects.md, UI), ported from Stitch's code class for class:
// docs/05_UI/stitch/05-projects/code/05.html. The empty page is 05c's block.

const SECTION =
  "rounded-[14px] border border-border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]";
const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4";
const LINK =
  "rounded text-xs font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

const plural = (n: number, word: string) =>
  `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export function ProjectsView({
  initial,
  creation,
}: {
  initial: ProjectDirectoryInitial;
  /** Create or Request, and the waiting strip (ADR-0090, BR-15, BR-22). */
  creation: ProjectCreationContextDto;
}) {
  const directory = useProjectDirectory(initial);
  const { query, page, starred, layout, loading, failed } = directory;
  const { counts } = page;
  const list = useRef<HTMLElement>(null);

  const handlers = { onStar: directory.toggleStar, onStatus: directory.setStatus };
  const archived = query.status === "ARCHIVED";
  const narrowed = query.q !== "" || query.starredOnly;
  const title = query.starredOnly
    ? "Starred projects"
    : archived
      ? "Archived projects"
      : "All projects";
  const showStarred = layout === "list" && !archived && !narrowed && starred.length > 0;

  function goToPage(number: number) {
    directory.goToPage(number);
    list.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="mx-auto flex w-full max-w-[1376px] flex-col gap-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Projects
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {plural(counts.active, "project")} · {counts.starred.toLocaleString()} starred
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <FilterField
            value={directory.text}
            onChange={directory.type}
            onClear={() => directory.show({ q: "" })}
          />
          <SegmentedControl
            label="Which projects"
            look="stitch"
            value={query.status}
            options={[
              { value: "ACTIVE", label: "Active", count: counts.active },
              { value: "ARCHIVED", label: "Archived", count: counts.archived },
            ]}
            onChange={(status) => directory.show({ status, starredOnly: false })}
          />
          <SegmentedControl
            label="Show as"
            look="stitch"
            value={layout}
            options={[
              { value: "list", label: "List", icon: <ListLine /> },
              { value: "grid", label: "Grid", icon: <GridLine /> },
            ]}
            onChange={directory.setLayout}
          />
          {/* Reviewers' way to the requests, while there are any to answer
              or creation is restricted (BR-17). */}
          {creation.canReview && (creation.policy === "RESTRICTED" || creation.pendingToReview > 0) && (
            <Button asChild variant="outline" size="sm" className="text-xs">
              <Link href="/projects/requests?view=review">
                Requests
                {creation.pendingToReview > 0 && (
                  <span className="rounded-full bg-accent-tint px-1.5 text-[11px] font-semibold tabular-nums text-eagle">
                    {creation.pendingToReview.toLocaleString()}
                  </span>
                )}
              </Link>
            </Button>
          )}
          {creation.canCreate ? <CreateProjectDialog withHotkey /> : <RequestProjectDialog withHotkey />}
        </div>
      </section>

      {creation.mine.length > 0 && <ProjectRequestStrip requests={creation.mine} />}

      {/* Not in the grid, where the same cards come first anyway. */}
      {showStarred && (
        <section
          aria-labelledby="starred-projects"
          className={cn(SECTION, "flex flex-col gap-4 p-5")}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 id="starred-projects" className="text-sm font-semibold text-foreground">
                Starred
              </h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {counts.starred.toLocaleString()}
              </span>
            </div>
            <SectionMenu label="More options for starred projects">
              <DropdownMenuItem onSelect={() => directory.show({ starredOnly: true })}>
                {counts.starred > starred.length
                  ? `View all ${counts.starred.toLocaleString()} starred`
                  : "Only starred projects"}
              </DropdownMenuItem>
            </SectionMenu>
          </div>
          <div className={GRID}>
            {starred.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                menu={false}
                {...handlers}
              />
            ))}
          </div>
        </section>
      )}

      <section
        ref={list}
        aria-labelledby="project-list"
        aria-busy={loading || undefined}
        className={cn(SECTION, "flex scroll-mt-6 flex-col overflow-hidden")}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 id="project-list" className="text-sm font-semibold text-foreground">
              {title}
            </h2>
            {!failed && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                {page.total.toLocaleString()}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {query.starredOnly && (
              <button
                type="button"
                className={LINK}
                onClick={() => directory.show({ starredOnly: false })}
              >
                Show all projects
              </button>
            )}
            <SectionMenu label="Table options">
              <DropdownMenuItem
                onSelect={() => directory.setLayout(layout === "list" ? "grid" : "list")}
              >
                {layout === "list" ? "Show as grid" : "Show as list"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  directory.show({
                    status: archived ? "ACTIVE" : "ARCHIVED",
                    starredOnly: false,
                  })
                }
              >
                {archived ? "Active projects" : "Archived projects"}
              </DropdownMenuItem>
            </SectionMenu>
          </div>
        </div>

        {failed ? (
          <EmptyBlock
            tone="danger"
            icon={<CircleAlert className="size-12" strokeWidth={1.75} aria-hidden />}
            title="Couldn’t load projects"
            description="Check your connection and try again."
            action={
              <Button variant="outline" loading={loading} onClick={directory.reload}>
                Try again
              </Button>
            }
          />
        ) : page.items.length === 0 ? (
          <NothingHere directory={directory} canCreate={creation.canCreate} />
        ) : (
          <div className={cn("transition-opacity duration-150", loading && "opacity-50")}>
            {layout === "list" ? (
              <ProjectsTable projects={page.items} label={title} {...handlers} />
            ) : (
              <div className={cn(GRID, "p-5")}>
                {page.items.map((project) => (
                  <ProjectCard key={project.id} project={project} {...handlers} />
                ))}
              </div>
            )}
            <Footer directory={directory} goToPage={goToPage} />
          </div>
        )}
      </section>
    </div>
  );
}

type Directory = ReturnType<typeof useProjectDirectory>;

function SectionMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={label} title={label} className={DOTS_BUTTON.card}>
        <DotsLine />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterField({
  value,
  onChange,
  onClear,
}: {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="relative w-full sm:w-52">
      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
        <SearchLine className="size-3.5" />
      </div>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) onClear();
        }}
        maxLength={100}
        aria-label="Filter projects"
        placeholder="Filter projects"
        className={cn(
          "h-8 w-full rounded-full border border-border bg-surface-sunken pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:bg-surface focus:outline-none",
          value ? "pr-8" : "pr-3",
        )}
      />
      {value && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear the filter"
          className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <X className="size-3" aria-hidden />
        </button>
      )}
    </div>
  );
}

function Footer({
  directory,
  goToPage,
}: {
  directory: Directory;
  goToPage: (page: number) => void;
}) {
  const { page, pageNumber, pageSize } = directory;
  // Everything fits on the smallest page, so there is nothing to choose.
  if (page.total <= PROJECT_PAGE_SIZE) {
    return (
      <div className="flex items-center justify-between border-t border-border bg-surface px-5 py-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          Showing {page.items.length} of {page.total}
        </span>
        {page.total > 1 && (
          <div className="hidden items-center gap-1 text-[11px] sm:flex">
            <span>Sorted by</span>
            <span className="font-medium text-foreground">
              Starred &amp; recently opened
            </span>
          </div>
        )}
      </div>
    );
  }
  return (
    <Pagination
      page={pageNumber}
      pageSize={pageSize}
      count={page.items.length}
      total={page.total}
      hasPrev={pageNumber > 1}
      hasNext={page.nextCursor !== null}
      reachablePage={page.nextCursor ? pageNumber + 1 : pageNumber}
      onPrev={() => goToPage(pageNumber - 1)}
      onNext={() => goToPage(pageNumber + 1)}
      onPage={goToPage}
      onPageSize={directory.setPageSize}
      busy={directory.loading}
    />
  );
}

/**
 * Stitch 05c's empty block: a 112px tile, a title, a line, one button. 05c
 * draws it in Inter with Stitch's greys, unlike the Google Sans page around it.
 */
function EmptyBlock({
  icon,
  title,
  description,
  action,
  tone = "blue",
  tall = false,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  tone?: "blue" | "danger";
  tall?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex w-full flex-col items-center justify-center px-6 text-center font-sans",
        tall ? "py-24" : "py-16",
      )}
    >
      <div
        aria-hidden
        className={cn(
          "flex size-28 items-center justify-center rounded-3xl shadow-sm",
          tone === "blue"
            ? "bg-accent-tint text-eagle"
            : "bg-danger-tint text-destructive",
        )}
      >
        {icon}
      </div>
      <h3 className="mb-2 mt-5 text-xl font-semibold text-gray-900">{title}</h3>
      <p className={cn("max-w-sm text-sm text-gray-500", action && "mb-6")}>
        {description}
      </p>
      {action}
    </div>
  );
}

function NothingHere({ directory, canCreate }: { directory: Directory; canCreate: boolean }) {
  const { query, page, show } = directory;
  const archived = query.status === "ARCHIVED";
  const folder = <FolderPlusLine className="size-12" />;

  if (query.q) {
    const other = archived ? "active" : "archived";
    return (
      <EmptyBlock
        icon={<SearchLine className="size-12" />}
        title={`No ${archived ? "archived" : "active"} projects match “${query.q}”`}
        description={
          page.otherStatusTotal > 0
            ? `${plural(page.otherStatusTotal, `${other} project`)} ${page.otherStatusTotal === 1 ? "does" : "do"}.`
            : "Try part of the name, the key or the description."
        }
        action={
          page.otherStatusTotal > 0 ? (
            <Button
              variant="outline"
              onClick={() =>
                show({ status: archived ? "ACTIVE" : "ARCHIVED", starredOnly: false })
              }
            >
              Show {other} projects
            </Button>
          ) : (
            <Button variant="outline" onClick={() => show({ q: "" })}>
              Clear the filter
            </Button>
          )
        }
      />
    );
  }
  if (query.starredOnly) {
    return (
      <EmptyBlock
        icon={folder}
        title="No starred projects"
        description="Star a project to keep it at the top of this page."
      />
    );
  }
  if (archived) {
    return (
      <EmptyBlock
        icon={folder}
        title="No archived projects"
        description="Archive a project when its work is finished. It stays readable here."
      />
    );
  }
  return (
    <EmptyBlock
      tall
      icon={folder}
      title={page.counts.archived > 0 ? "No active projects" : "No projects yet"}
      description={
        canCreate
          ? "Create a project to start tracking issues and sprints."
          : "Request a project to start tracking issues and sprints."
      }
      action={canCreate ? <CreateProjectDialog large /> : <RequestProjectDialog large />}
    />
  );
}
