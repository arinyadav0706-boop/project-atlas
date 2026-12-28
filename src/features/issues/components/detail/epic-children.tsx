"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { statusPillClass, TypeIcon } from "@/features/issues/components/issue-list-parts";
import { LazyCreateIssueDialog } from "@/features/issues/components/lazy-create-issue-dialog";
import { SECTION_ACTION, SectionLabel } from "./detail-ui";
import { IssueLink } from "./issue-link";
import { useIssueRefresh } from "./issue-refresh";
import { useIssueSurface } from "./issue-surface";
import { EPIC_CHILDREN_SHOWN, type IssueChildDto } from "@/features/issues/types/issue.types";

// An epic's child issues (ADR-0026). Not in Stitch 11, whose sample is a bug;
// drawn like its subtasks table so the page reads as one design, and bounded
// the same way (04_issues BR-15). Shown on the page and in the drawer, with
// how many are done and a way to add one (audit I-10). `items` is the first
// EPIC_CHILDREN_SHOWN; the counts cover every child (PERF-17).

export function EpicChildren({
  projectId,
  epicId,
  items,
  total,
  done,
  canAdd,
}: {
  projectId: string;
  epicId: string;
  items: IssueChildDto[];
  total: number;
  done: number;
  /** A member who can create issues in this project. */
  canAdd: boolean;
}) {
  const drawer = useIssueSurface() === "drawer";
  const refresh = useIssueRefresh();
  const [creating, setCreating] = useState(false);
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const grid = drawer
    ? "grid grid-cols-[20px_64px_minmax(0,1fr)_auto] items-center gap-x-1"
    : "grid grid-cols-[44px_72px_minmax(0,1fr)_110px] items-center";

  return (
    <section aria-labelledby={`children-heading-${epicId}`} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>
          <span id={`children-heading-${epicId}`}>Child issues</span>
          {total > 0 && (
            <span className="tabular-nums">
              {" "}
              {done}/{total}
            </span>
          )}
        </SectionLabel>
        <div className="flex items-center gap-3">
          {total > EPIC_CHILDREN_SHOWN && (
            <Link
              href={`/projects/${projectId}/issues?epicId=${epicId}&group=none`}
              className={SECTION_ACTION}
            >
              View all {total}
            </Link>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className={cn(SECTION_ACTION, "inline-flex items-center gap-1")}
            >
              <Plus className="size-3.5" aria-hidden />
              Add child issue
            </button>
          )}
        </div>
      </div>

      {total > 0 && (
        <div
          className="h-[5px] w-full overflow-hidden rounded-full bg-border"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${done} of ${total} child issues done`}
        >
          <div
            className="h-full rounded-full bg-success transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      {total === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          No child issues yet.{" "}
          {canAdd
            ? "Add one here, or set this epic on an existing issue."
            : "Issues with this epic set appear here."}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-border bg-surface">
          {items.slice(0, EPIC_CHILDREN_SHOWN).map((child) => (
            <li
              key={child.id}
              className={cn(
                grid,
                "border-b border-muted last:border-b-0",
                drawer ? "px-3 py-2 text-[12px]" : "px-3.5 py-2.5 text-[13px]",
              )}
            >
              <TypeIcon type={child.type} />
              <span
                className={cn(
                  "font-mono font-medium text-muted-foreground",
                  drawer ? "text-[11px]" : "text-[12px]",
                )}
              >
                {child.key}
              </span>
              <IssueLink
                projectId={projectId}
                issueId={child.id}
                issueKey={child.key}
                className={cn(
                  "truncate pr-3 font-medium text-foreground hover:text-accent focus-visible:underline focus-visible:outline-none",
                  child.status === "DONE" && "text-muted-foreground line-through",
                )}
              >
                {child.title}
              </IssueLink>
              <span>
                <span
                  className={cn(
                    "inline-block max-w-full truncate rounded-[6px] px-2 py-0.5 font-semibold",
                    drawer ? "text-[10px]" : "text-[11px]",
                    statusPillClass(child.workflowStatus.color),
                  )}
                >
                  {child.workflowStatus.name}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {canAdd && (
        <LazyCreateIssueDialog
          projectId={projectId}
          lockProject
          epicId={epicId}
          trigger={null}
          open={creating}
          onOpenChange={setCreating}
          onCreated={() => refresh()}
        />
      )}
    </section>
  );
}
