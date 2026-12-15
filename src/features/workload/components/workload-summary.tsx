import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import { CARD, hours } from "@/features/workload/components/status-meta";
import type { WorkloadTotalsDto } from "@/features/workload/types/workload.types";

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
  { label: "People", icon: "group", tone: "bg-cat-blue/[0.12] text-cat-blue-ink" },
  { label: "Open issues", icon: "list_alt", tone: "bg-cat-violet/[0.12] text-cat-violet-ink" },
  { label: "Work remaining", icon: "hourglass_empty", tone: "bg-cat-orange/[0.12] text-cat-orange-ink" },
  {
    label: "Overloaded",
    icon: "warning",
    tone: "bg-[color-mix(in_srgb,#E8706E_12%,transparent)] text-danger-ink",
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
                  ? "text-danger-ink"
                  : "text-foreground",
              )}
            >
              {values[i]}
            </p>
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
 * The link carries the team (ADR-0073 §1): the sentence counts this team's
 * open unestimated issues, so the list it opens must too. `openOnly=true` for
 * the same reason — without it the destination disagreed with the number that
 * sent you there.
 */
export function EstimateCoverageBanner({
  totals,
  teamId,
}: {
  totals: WorkloadTotalsDto;
  teamId: string | null;
}) {
  if (totals.unestimated === 0) return null;

  const href = `/issues?${teamId ? `teamId=${encodeURIComponent(teamId)}&` : ""}hasEstimate=false&openOnly=true`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] bg-cat-blue-tint px-4 py-[11px] text-[13px] text-foreground-soft">
      <p className="flex min-w-0 items-center gap-2.5">
        <MaterialSymbol name="info" size={18} className="text-cat-blue-ink" />
        <span>
          {totals.unestimated} of these {totals.openIssues} open issues have no estimate, so the
          figures below understate the real load.
        </span>
      </p>
      <Link
        href={href}
        className="whitespace-nowrap font-semibold text-cat-blue-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        View unestimated →
      </Link>
    </div>
  );
}
