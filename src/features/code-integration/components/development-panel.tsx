"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import type {
  CodeLinkDto,
  CodeLinkSummaryDto,
} from "@/features/code-integration/types/code-integration.types";
import { mergeIconTone, PipelineInline, StateChip } from "./code-link-chips";
import {
  developmentHref,
  kindNoun,
  mergeRequestRef,
  shortAgo,
  shortSha,
} from "./code-link-format";

// The Development panel (34_code_integration.md §6, BR-16; Stitch 10 and 11).
//
// Jira's equivalent is the model: a compact strip on the issue that answers
// "is there actually code for this" without leaving the page. Deliberately
// read-only — the git host is the source of truth, and a button that pretended
// otherwise would lie the moment somebody pushed. It reads the bounded summary,
// so an issue with 400 commits costs what one with 3 does; everything else is
// on "View all development".

export type DevelopmentPanelVariant = "page" | "drawer";

export interface DevelopmentPanelProps {
  issueId: string;
  projectId: string;
  variant: DevelopmentPanelVariant;
  /** Server-loaded summary; without it the panel fetches its own. */
  initial?: CodeLinkSummaryDto;
  /** Lets the empty state name the key to type; generic without it. */
  issueKey?: string;
}

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

export function DevelopmentPanel({
  issueId,
  projectId,
  variant,
  initial,
  issueKey,
}: DevelopmentPanelProps) {
  const [fetched, setFetched] = useState<{
    issueId: string;
    summary: CodeLinkSummaryDto | null;
  } | null>(null);

  useEffect(() => {
    if (initial) return;
    let live = true;
    apiRequest<CodeLinkSummaryDto>(`/api/issues/${issueId}/code-links/summary`)
      .then((summary) => {
        if (live) setFetched({ issueId, summary });
      })
      .catch(() => {
        // Silent: the panel is supplementary, and a toast about code links on
        // every issue load would be worse than an absent section.
        if (live) setFetched({ issueId, summary: null });
      });
    return () => {
      live = false;
    };
  }, [issueId, initial]);

  // A drawer reused for another issue must not show the last one's code.
  const current = fetched?.issueId === issueId ? fetched : null;
  const summary = initial ?? current?.summary;
  if (summary === null) return null;

  const Shell = variant === "drawer" ? DrawerShell : PageShell;
  if (summary === undefined) {
    return (
      <Shell>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          Loading…
        </p>
      </Shell>
    );
  }

  const total =
    summary.counts.MERGE_REQUEST + summary.counts.BRANCH + summary.counts.COMMIT;
  if (total === 0) {
    return (
      <Shell>
        <EmptyConvention issueKey={issueKey} />
      </Shell>
    );
  }

  return variant === "drawer" ? (
    <DrawerShell>
      <DrawerBody summary={summary} projectId={projectId} issueId={issueId} />
    </DrawerShell>
  ) : (
    <PageShell viewAllHref={developmentHref(projectId, issueId)} summary={summary}>
      <PageBody summary={summary} projectId={projectId} issueId={issueId} />
    </PageShell>
  );
}

// The empty state carries the convention, because the trigger is invisible: a
// feature nobody knows how to start is a feature nobody uses. This sentence is
// most of the module's adoption.
function EmptyConvention({ issueKey }: { issueKey?: string }) {
  const key = issueKey ? (
    <span className="font-mono text-foreground-soft">{issueKey}</span>
  ) : (
    "this issue's key"
  );
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      Nothing linked yet. Put {key} in a branch name, commit message or merge request
      title and it will appear here automatically.
    </p>
  );
}

// ── Issue page (Stitch 11) ──────────────────────────────────────────────────

function PageShell({
  children,
  viewAllHref,
  summary,
}: {
  children: React.ReactNode;
  viewAllHref?: string;
  summary?: CodeLinkSummaryDto;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <h2
          id={headingId}
          className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
        >
          Development
        </h2>
        {viewAllHref && (
          <Link
            href={viewAllHref}
            className="text-xs font-medium text-accent hover:underline"
          >
            View all development →
          </Link>
        )}
      </div>
      {summary && (
        <div className="flex items-center gap-2">
          <CountPill label="Merge requests" count={summary.counts.MERGE_REQUEST} />
          <CountPill label="Branches" count={summary.counts.BRANCH} />
          <CountPill label="Commits" count={summary.counts.COMMIT} />
        </div>
      )}
      <div className="space-y-4 rounded-xl border border-border bg-background p-4">
        {children}
      </div>
    </section>
  );
}

function CountPill({ label, count }: { label: string; count: number }) {
  return (
    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground-soft">
      {label} {count}
    </span>
  );
}

function GroupHeader({
  title,
  first,
  action,
}: {
  title: string;
  first: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "mb-2 flex items-center justify-between",
        !first && "border-t border-border pt-3",
      )}
    >
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-hint">
        {title}
      </h3>
      {action}
    </div>
  );
}

function PageBody({
  summary,
  projectId,
  issueId,
}: {
  summary: CodeLinkSummaryDto;
  projectId: string;
  issueId: string;
}) {
  const { counts } = summary;
  const groups: React.ReactNode[] = [];

  if (summary.mergeRequests.length > 0) {
    groups.push(
      <div key="mr">
        <GroupHeader
          title="Merge requests"
          first={groups.length === 0}
          action={
            <Link
              href={developmentHref(projectId, issueId, "MERGE_REQUEST")}
              className="text-xs text-accent hover:underline"
            >
              View all ({counts.MERGE_REQUEST}) →
            </Link>
          }
        />
        <ul className="space-y-1.5">
          {summary.mergeRequests.map((mr, index) => (
            <li key={mr.id} className={cn(index > 0 && "border-t border-border-subtle")}>
              <MergeRequestRow link={mr} />
            </li>
          ))}
        </ul>
      </div>,
    );
  }

  const branch = summary.branches[0];
  if (branch) {
    const more = counts.BRANCH - summary.branches.length;
    groups.push(
      <div key="branch">
        <GroupHeader
          title="Branches"
          first={groups.length === 0}
          action={
            more > 0 && (
              <Link
                href={developmentHref(projectId, issueId, "BRANCH")}
                className="text-xs text-accent hover:underline"
              >
                +{more} more
              </Link>
            )
          }
        />
        <a
          href={branch.url}
          {...EXTERNAL}
          className="flex items-center justify-between gap-3 py-1.5 text-xs"
        >
          <span className="flex min-w-0 items-center gap-2">
            <MaterialSymbol name={ms.alt_route_opsz24} size={14} className="text-hint" />
            <span className="truncate rounded bg-accent-tint px-1.5 py-0.5 font-mono text-xs text-accent hover:underline">
              {branch.title}
            </span>
            <span className="truncate text-[11px] text-hint">{branch.repository}</span>
          </span>
          <time
            dateTime={branch.occurredAt}
            suppressHydrationWarning
            className="shrink-0 text-xs text-hint"
          >
            updated {shortAgo(branch.occurredAt)}
          </time>
        </a>
      </div>,
    );
  }

  if (summary.commits.length > 0) {
    groups.push(
      <div key="commits">
        <GroupHeader title="Commits" first={groups.length === 0} />
        <ul className="space-y-1">
          {summary.commits.map((commit) => (
            <li key={commit.id}>
              <CommitRow link={commit} />
            </li>
          ))}
        </ul>
        {counts.COMMIT > summary.commits.length && (
          <Link
            href={developmentHref(projectId, issueId, "COMMIT")}
            className="block pt-2 text-xs font-medium text-accent hover:underline"
          >
            View all {counts.COMMIT} {kindNoun("COMMIT", counts.COMMIT)} →
          </Link>
        )}
      </div>,
    );
  }

  return <>{groups}</>;
}

function MergeRequestRow({ link }: { link: CodeLinkDto }) {
  return (
    <a
      href={link.url}
      {...EXTERNAL}
      className="group flex items-center justify-between gap-3 py-1.5 text-xs"
    >
      <span className="flex min-w-0 items-center gap-2">
        <MaterialSymbol
          name={ms.call_merge_opsz24}
          size={14}
          className={mergeIconTone(link.state)}
        />
        <span className="truncate font-medium text-foreground group-hover:underline">
          {mergeRequestRef(link)} {link.title}
        </span>
        <span className="truncate text-[11px] text-hint">{link.repository}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <StateChip state={link.state} />
        <PipelineInline status={link.pipelineStatus} />
      </span>
    </a>
  );
}

function CommitRow({ link }: { link: CodeLinkDto }) {
  return (
    <a
      href={link.url}
      {...EXTERNAL}
      className="group flex items-center gap-2 py-1 text-xs"
    >
      <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-accent">
        {shortSha(link.externalId)}
      </code>
      <span className="truncate font-medium text-foreground group-hover:underline">
        {link.title}
      </span>
      <span className="shrink-0 whitespace-nowrap text-hint" suppressHydrationWarning>
        {link.authorName && `· ${link.authorName} `}· {shortAgo(link.occurredAt)}
      </span>
    </a>
  );
}

// ── Issue drawer (Stitch 10) ────────────────────────────────────────────────

function DrawerShell({ children }: { children: React.ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <h2
        id={headingId}
        className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground"
      >
        Development
      </h2>
      <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-background px-3 py-2.5">
        {children}
      </div>
    </section>
  );
}

function DrawerBody({
  summary,
  projectId,
  issueId,
}: {
  summary: CodeLinkSummaryDto;
  projectId: string;
  issueId: string;
}) {
  const branch = summary.branches[0];
  const latestCommit = summary.commits[0];
  const mr = summary.mergeRequests[0];
  const commits = summary.counts.COMMIT;
  return (
    <>
      {branch && (
        <a
          href={branch.url}
          {...EXTERNAL}
          className="flex min-w-0 items-center gap-2 text-xs"
        >
          <MaterialSymbol name={ms.alt_route} size={16} className="text-muted-foreground" />
          <span className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-accent hover:underline">
            {branch.title}
          </span>
        </a>
      )}
      {/* The count is the issue's commits, so it opens their list here; only
          "latest" is the one commit, on the host (audit I-14). */}
      {latestCommit && (
        <span className="flex items-center gap-2 pl-0.5 text-xs text-muted-foreground">
          <MaterialSymbol name={ms.commit} size={15} />
          <span suppressHydrationWarning>
            <Link
              href={developmentHref(projectId, issueId, "COMMIT")}
              className="hover:text-foreground hover:underline"
            >
              {commits} {kindNoun("COMMIT", commits)}
            </Link>
            {" · "}
            <a
              href={latestCommit.url}
              {...EXTERNAL}
              title={latestCommit.title}
              className="hover:text-foreground hover:underline"
            >
              latest {shortAgo(latestCommit.occurredAt)}
            </a>
          </span>
        </span>
      )}
      {mr && (
        <a
          href={mr.url}
          {...EXTERNAL}
          className={cn(
            "group flex items-center justify-between gap-2",
            (branch || latestCommit) && "mt-0.5 border-t border-border-subtle pt-2",
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
            <MaterialSymbol name={ms.call_merge} size={16} className={mergeIconTone(mr.state)} />
            <span className="truncate group-hover:underline">
              {mergeRequestRef(mr)} {mr.title}
            </span>
          </span>
          <StateChip state={mr.state} shape="pill" className="text-[10px]" />
        </a>
      )}
      {/* The drawer shows one branch and one merge request; more is a page. */}
      {(summary.counts.BRANCH > 1 || summary.counts.MERGE_REQUEST > 1) && (
        <Link
          href={developmentHref(projectId, issueId)}
          className="mt-0.5 border-t border-border-subtle pt-2 text-xs font-medium text-primary hover:underline"
        >
          View all development
        </Link>
      )}
    </>
  );
}
