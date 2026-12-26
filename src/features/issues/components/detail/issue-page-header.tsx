"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Link as LinkIcon } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { SetBreadcrumb, type Crumb } from "@/shared/components/app-shell/breadcrumb";
import { TopBarActions } from "@/shared/components/app-shell/top-bar-slot";
import { BAR_BUTTON, IssueActionsMenu } from "./issue-actions-menu";
import { WatchButton } from "./watch-button";
import { AddToMyDayButton } from "@/features/my-day/components/add-to-my-day-button";
import type {
  IssueDetailDto,
  IssueNeighboursDto,
} from "@/features/issues/types/issue.types";

// Stitch 11's top bar: "Projects / Platform / SSO revamp / PL-142" on the left;
// "3 of 1,248", the arrows, "Watching · 4", copy link and ⋯ on the right. The arrows walk the
// list the issue was opened from, whose query this page's URL carries
// (04_issues BR-14).

export function IssuePageHeader({
  projectId,
  projectName,
  issue,
  members,
  listSearch,
}: {
  projectId: string;
  projectName: string;
  issue: IssueDetailDto;
  members: { userId: string; name: string }[];
  /** The Issues page's query string, `?…` or empty. */
  listSearch: string;
}) {
  const router = useRouter();
  const [neighbours, setNeighbours] = useState<IssueNeighboursDto | null>(null);
  const listHref = `/projects/${projectId}/issues${listSearch}`;

  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams(listSearch.replace(/^\?/, ""));
    q.set("issueId", issue.id);
    apiRequest<IssueNeighboursDto>(`/api/projects/${projectId}/issues/neighbours?${q}`)
      .then((n) => !cancelled && setNeighbours(n))
      // The arrows are a convenience; without them the page still works.
      .catch(() => !cancelled && setNeighbours(null));
    return () => {
      cancelled = true;
    };
    // Re-read after every edit: a status or due-date change can move the issue
    // within the list, or out of it.
  }, [projectId, issue.id, issue.version, listSearch]);

  // A subtask's breadcrumb goes through its parent, any other issue's through
  // its epic, so the page says what it belongs to (26_subtasks §5).
  const via = issue.parent ?? issue.epic;
  const crumbs: Crumb[] = [
    { label: "Projects", href: "/projects" },
    { label: projectName, href: listHref },
    ...(via
      ? [{ label: via.title, href: `/projects/${projectId}/issues/${via.id}` }]
      : []),
    { label: issue.key, issueKey: true },
  ];

  const href = (id: string) => `/projects/${projectId}/issues/${id}${listSearch}`;
  // Which list the arrows walk (I-1): opened from a filtered list they walk
  // that; opened any other way (a link, search, Home) they walk all of the
  // project's issues, which "672 of 1,300" alone never said (BR-14).
  const listName = listSearch ? "the list you opened this from" : `all ${projectName} issues`;
  // BR-14: an issue that no longer matches the list shows no arrows rather
  // than wrong ones.
  const inList =
    neighbours !== null &&
    (neighbours.position !== null ||
      neighbours.previousId !== null ||
      neighbours.nextId !== null);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/projects/${projectId}/issues/${issue.id}`,
      );
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  return (
    <>
      <SetBreadcrumb items={crumbs} />
      <TopBarActions>
        <div className="mr-1 flex items-center gap-3 whitespace-nowrap">
          {inList && (
            <>
              {neighbours.position !== null && (
                <Link
                  href={listHref}
                  title={`Issue ${neighbours.position.toLocaleString("en-US")} of ${neighbours.total.toLocaleString("en-US")} in ${listName}. Open the list.`}
                  className="hidden rounded text-[13px] font-medium tabular-nums text-muted-foreground hover:text-foreground hover:underline lg:inline"
                >
                  {neighbours.position.toLocaleString("en-US")} of{" "}
                  {neighbours.total.toLocaleString("en-US")}
                  <span className="sr-only"> in {listName}</span>
                </Link>
              )}
              <div className="hidden items-center gap-1 sm:flex">
                <ArrowLink
                  label={`Previous issue in ${listName}`}
                  href={neighbours.previousId ? href(neighbours.previousId) : null}
                >
                  <ChevronLeft className="size-3.5" />
                </ArrowLink>
                <ArrowLink
                  label={`Next issue in ${listName}`}
                  href={neighbours.nextId ? href(neighbours.nextId) : null}
                >
                  <ChevronRight className="size-3.5" />
                </ArrowLink>
              </div>
            </>
          )}
          {/* Stitch 11's order: watchers, then copy link, then ⋯. */}
          <WatchButton issueId={issue.id} version={issue.version} />
          <AddToMyDayButton issueId={issue.id} className={BAR_BUTTON} />
          <button
            type="button"
            aria-label="Copy link"
            onClick={copyLink}
            className={BAR_BUTTON}
          >
            <LinkIcon className="size-3.5 text-muted-foreground" />
          </button>
          <IssueActionsMenu
            projectId={projectId}
            issue={issue}
            members={members}
            onDeleted={() => router.push(listHref)}
          />
          <span className="ml-1 h-6 w-px bg-border" aria-hidden />
        </div>
      </TopBarActions>
    </>
  );
}

function ArrowLink({
  label,
  href,
  children,
}: {
  label: string;
  href: string | null;
  children: React.ReactNode;
}) {
  // Disabled at either end (BR-14): a disabled button, not a dead link.
  if (!href) {
    return (
      <button type="button" aria-label={label} disabled className={BAR_BUTTON}>
        {children}
      </button>
    );
  }
  return (
    <Link href={href} aria-label={label} className={BAR_BUTTON}>
      {children}
    </Link>
  );
}
