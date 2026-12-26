import Link from "next/link";
import { initialsOf } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { CARD, STATUS_META, weeksLabel } from "@/features/workload/components/status-meta";
import type {
  WorkloadRowDto,
  WorkloadStatus,
} from "@/features/workload/types/workload.types";

const PREVIEW_ROWS = 5;

// One band as a short list — Overloaded and Has room, side by side under
// Project balance (Stitch 18). The disc is initials on the band's tint rather
// than a photo: at 26px a face says less than the colour, and the colour is
// what this card is about. Each person takes their OWN band's colours: Has
// room holds idle people as well as light ones (BR-21), and "no open work"
// must not look like "0.3 wk".
export function PersonFocusList({
  status,
  rows,
  emptyText,
  personHref,
  viewAllHref,
}: {
  /** The band that titles the list. */
  status: WorkloadStatus;
  /** Already filtered and ordered for this list. */
  rows: WorkloadRowDto[];
  emptyText: string;
  personHref: (userId: string) => string;
  viewAllHref: string;
}) {
  const meta = STATUS_META[status];
  const shown = rows.slice(0, PREVIEW_ROWS);
  const headingId = `focus-${status.toLowerCase()}`;

  return (
    <section aria-labelledby={headingId} className={cn(CARD, "px-5 py-[18px]")}>
      <h2 id={headingId} className="mb-2.5 text-[13px] font-semibold text-foreground">
        {meta.label}
      </h2>
      {rows.length === 0 ? (
        // Compact on purpose: "nobody is over two weeks" is good news and one
        // line long, not worth a five-row card's height.
        <p className="text-[13px] text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((row) => (
            <li key={row.userId}>
              <Link
                href={personHref(row.userId)}
                className="-mx-1.5 flex items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-[26px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      STATUS_META[row.status].avatar,
                    )}
                  >
                    {initialsOf(row.name)}
                  </span>
                  <span className="truncate text-[13px] font-medium text-foreground">{row.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                      STATUS_META[row.status].chip,
                    )}
                  >
                    {row.openIssues === 0 ? "no open work" : weeksLabel(row)}
                  </span>
                  <span aria-hidden className="text-[14px] text-muted-foreground">
                    ›
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown.length && (
        <Link
          href={viewAllHref}
          className="mt-2.5 inline-block text-[12px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          View all {rows.length} →
        </Link>
      )}
    </section>
  );
}
