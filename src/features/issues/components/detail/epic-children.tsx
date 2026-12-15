import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { statusLabel } from "@/features/issues/components/issue-meta";
import { statusPillClass, TypeIcon } from "@/features/issues/components/issue-list-parts";
import { SECTION_ACTION, SectionLabel } from "./detail-ui";
import type { IssueChildDto, IssueStatusDto } from "@/features/issues/types/issue.types";

// An epic's child issues (ADR-0026). Not in Stitch 11, whose sample is a bug;
// drawn like its subtasks table so the page reads as one design, and bounded
// the same way (04_issues BR-15).

const SHOWN = 5;

const CATEGORY_PILL: Record<IssueStatusDto, string> = {
  TODO: "slate",
  IN_PROGRESS: "sky",
  IN_REVIEW: "violet",
  DONE: "emerald",
};

export function EpicChildren({
  projectId,
  epicId,
  items,
}: {
  projectId: string;
  epicId: string;
  items: IssueChildDto[];
}) {
  const grid = "grid grid-cols-[44px_72px_minmax(0,1fr)_110px] items-center";
  return (
    <section aria-labelledby="children-heading" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>
          <span id="children-heading">Child issues</span>
          {items.length > 0 && <span className="tabular-nums"> {items.length}</span>}
        </SectionLabel>
        {items.length > SHOWN && (
          <Link
            href={`/projects/${projectId}/issues?epicId=${epicId}&group=none`}
            className={SECTION_ACTION}
          >
            View all {items.length} issues
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          No child issues yet. Set this epic on an issue to add it here.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-border bg-surface">
          {items.slice(0, SHOWN).map((child) => (
            <li
              key={child.id}
              className={cn(
                grid,
                "border-b border-muted px-3.5 py-2.5 text-[13px] last:border-b-0",
              )}
            >
              <TypeIcon type={child.type} />
              <span className="font-mono text-[12px] font-medium text-muted-foreground">
                {child.key}
              </span>
              <Link
                href={`/projects/${projectId}/issues/${child.id}`}
                className={cn(
                  "truncate pr-3 font-medium text-foreground hover:text-accent focus-visible:underline focus-visible:outline-none",
                  child.status === "DONE" && "text-muted-foreground line-through",
                )}
              >
                {child.title}
              </Link>
              <span>
                <span
                  className={cn(
                    "inline-block rounded-[6px] px-2 py-0.5 text-[11px] font-semibold",
                    statusPillClass(CATEGORY_PILL[child.status]),
                  )}
                >
                  {statusLabel(child.status)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
