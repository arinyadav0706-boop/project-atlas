import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { LIGHT_WEEKS, OVERLOADED_WEEKS } from "@/features/workload/lib/capacity";
import {
  CARD,
  SECTION_ORDER,
  STATUS_META,
  countByStatus,
} from "@/features/workload/components/status-meta";
import type { WorkloadRowDto, WorkloadStatus } from "@/features/workload/types/workload.types";

// The four bands as four tiles, each stating its own threshold (Stitch 18).
// The bands are the page's vocabulary, so they are written down rather than
// left to a legend — a number with its rule beside it is one a reader can
// check. Each tile opens All people, where that band is a group.

const THRESHOLD: Record<WorkloadStatus, string> = {
  OVERLOADED: `> ${OVERLOADED_WEEKS} weeks`,
  BALANCED: `${LIGHT_WEEKS}–${OVERLOADED_WEEKS} weeks`,
  LIGHT: `< ${LIGHT_WEEKS} week`,
  IDLE: "no open issues",
};

export function PeopleAtAGlanceCard({
  rows,
  viewAllHref,
}: {
  rows: WorkloadRowDto[];
  viewAllHref: string;
}) {
  return (
    <section aria-labelledby="people-glance" className={cn(CARD, "px-5 py-[18px]")}>
      <h2 id="people-glance" className="mb-3.5 text-[15px] font-semibold text-foreground">
        People at a glance
      </h2>
      <ul className="grid grid-cols-2 gap-2.5">
        {SECTION_ORDER.map((status) => {
          const meta = STATUS_META[status];
          return (
            <li key={status}>
              <Link
                href={viewAllHref}
                className="block rounded-[10px] border border-border px-3 py-2.5 transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="mb-1 flex items-center gap-1.5">
                  <span className={cn("size-2 rounded-full", meta.dot)} aria-hidden />
                  <span className="text-[16px] font-bold tabular-nums text-foreground">
                    {countByStatus(rows, status)}
                  </span>
                </span>
                <span className="block text-[12px] font-semibold text-foreground-soft">{meta.label}</span>
                <span className="block text-[11px] text-muted-foreground">{THRESHOLD[status]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
