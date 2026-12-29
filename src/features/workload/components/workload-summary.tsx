import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { CARD, hours } from "@/features/workload/components/status-meta";
import { unassignedHref, unestimatedHref } from "@/features/workload/lib/workload-links";
import type {
  WorkloadTotalsDto,
  WorkloadUnassignedDto,
} from "@/features/workload/types/workload.types";

// The four headline figures (Stitch 18).
//
// No trend deltas and no sparklines. They need a historical series EAGLES does
// not record, and two of these four cannot be reconstructed honestly even from
// the audit log: remaining effort and the overloaded count depend on estimates
// *as they were then*, and `estimateMinutes` is not versioned, so any "last
// month" figure would quietly use today's estimates. Backlog UI-4.

const TILES: {
  label: string;
  icon: MaterialSymbolName;
  /** The icon's colour and its 12% tile. */
  tone: string;
}[] = [
  // Stitch 18's own icon colours on their 12% tints: the icon is a
  // graphic, not text, so 3:1 is the bar and all four clear it.
  { label: "People", icon: ms.group_fill1, tone: "bg-cat-blue/[0.12] text-cat-blue" },
  { label: "Open issues", icon: ms.list_alt_fill1, tone: "bg-cat-violet/[0.12] text-cat-violet" },
  {
    label: "Work remaining",
    icon: ms.hourglass_empty_fill1,
    tone: "bg-cat-orange/[0.12] text-cat-orange",
  },
  {
    label: "Overloaded",
    icon: ms.warning_fill1,
    tone: "bg-[rgba(232,112,110,0.12)] text-[#E8706E]",
  },
];

export function WorkloadSummary({ totals }: { totals: WorkloadTotalsDto }) {
  const values = [
    totals.people,
    totals.openIssues,
    hours(totals.remainingMinutes),
    totals.overloaded,
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {TILES.map((tile, i) => (
        <div
          key={tile.label}
          className={cn(CARD, "flex h-[104px] items-center gap-3.5 px-5 py-4")}
        >
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl",
              tile.tone,
            )}
          >
            <MaterialSymbol name={tile.icon} size={20} />
          </span>
          <div className="min-w-0">
            <p className="mb-1 text-[12px] font-medium text-muted-foreground">{tile.label}</p>
            <p
              className={cn(
                "text-[28px] font-semibold leading-[1.1] tabular-nums",
                // Coral only when it is above zero: a permanently red tile is
                // a red tile nobody reads.
                tile.label === "Overloaded" && totals.overloaded > 0
                  ? "text-[#E8706E]"
                  : "text-foreground",
              )}
            >
              {values[i]}
            </p>
            {/* Points beside the count rather than a fifth tile (BR-20): the
                same work in the other unit, and four tiles already fill the row. */}
            {tile.label === "Open issues" && totals.points > 0 && (
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                {totals.points} {totals.points === 1 ? "point" : "points"}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The single most important caveat on the page.
 *
 * Unestimated work counts as zero effort (BR-4), so a team can look
 * comfortable purely because nobody has estimated anything. Every figure below
 * this line is a floor, not a measurement, and the banner says so.
 *
 * The link carries the scope (ADR-0073 §1): the sentence counts this team's
 * open unestimated issues, so the list it opens must too. `openOnly=true` for
 * the same reason — without it the destination disagreed with the number that
 * sent you there. Under the Active sprints filter the Issues list can only
 * narrow to one sprint; when the work spans several, the link says it opens
 * all of them (BR-18).
 */
export function EstimateCoverageBanner({
  totals,
  teamId,
  projectId,
  sprintFilter,
  sprintId,
}: {
  totals: WorkloadTotalsDto;
  teamId: string | null;
  projectId: string | null;
  sprintFilter: boolean;
  sprintId: string | null;
}) {
  if (totals.unestimated === 0) return null;

  const href = unestimatedHref({ teamId, projectId, sprintId });
  const label = sprintFilter && !sprintId ? "View all unestimated →" : "View unestimated →";

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] bg-cat-blue-tint px-4 py-[11px] text-[13px] text-foreground-soft">
      <p className="flex min-w-0 items-center gap-2.5">
        <MaterialSymbol name={ms.info} size={18} className="text-cat-blue" />
        <span>
          {totals.unestimated} of these {totals.openIssues} open issues have no estimate, so the
          figures below understate the real load.
        </span>
      </p>
      <Link
        href={href}
        className="whitespace-nowrap font-semibold text-cat-blue-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {label}
      </Link>
    </div>
  );
}

/**
 * Open work nobody is assigned is in no row, so it is stated here (BR-19):
 * otherwise a team can look comfortable while a pile of work waits for an
 * owner. Same tint family as the banner above, neutral rather than blue.
 */
export function UnassignedNotice({
  unassigned,
  sprintFilter,
}: {
  unassigned: WorkloadUnassignedDto;
  sprintFilter: boolean;
}) {
  if (unassigned.openIssues === 0) return null;
  const n = unassigned.openIssues;
  const projects = unassigned.projectIds.length;
  const label = sprintFilter && !unassigned.sprintId ? "View all unassigned →" : "View unassigned →";

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] bg-surface-sunken px-4 py-[11px] text-[13px] text-foreground-soft">
      <p className="flex min-w-0 items-center gap-2.5">
        <MaterialSymbol name={ms.person_off} size={18} className="text-muted-foreground" />
        <span>
          {n} open {n === 1 ? "issue" : "issues"} in{" "}
          {projects === 1 ? "this project" : `these ${projects} projects`} {n === 1 ? "has" : "have"}{" "}
          no assignee, so {n === 1 ? "it is" : "they are"} in nobody&rsquo;s load.
        </span>
      </p>
      <Link
        href={unassignedHref(unassigned)}
        className="whitespace-nowrap font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {label}
      </Link>
    </div>
  );
}
