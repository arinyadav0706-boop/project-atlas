import { cn } from "@/shared/lib/utils";
import {
  CARD,
  SECTION_ORDER,
  STATUS_META,
  countByStatus,
} from "@/features/workload/components/status-meta";
import type { WorkloadRowDto } from "@/features/workload/types/workload.types";

// Team mix (21_workload §5, Stitch 18): how many people sit in each band, the
// team size in the hole, and a legend of label · count · share. An SVG ring
// rather than a chart library: four arcs need no canvas, and the legend
// beside it is the accessible reading.

const R = 60;
const C = 2 * Math.PI * R;
/** Room between arcs, so the round caps don't run into each other. */
const GAP = 10;

export function TeamMixCard({ rows }: { rows: WorkloadRowDto[] }) {
  const total = rows.length;
  const bands = SECTION_ORDER.map((status) => ({ status, count: countByStatus(rows, status) }));
  const shown = bands.filter((b) => b.count > 0);

  const lengths = shown.map((b) => (b.count / Math.max(total, 1)) * C);
  const arcs = shown.map((b, i) => ({
    status: b.status,
    dash: shown.length > 1 ? Math.max(lengths[i]! - GAP, 1) : C,
    // Each arc starts where the ones before it ended.
    offset: -lengths.slice(0, i).reduce((sum, l) => sum + l, 0),
  }));

  return (
    <section aria-labelledby="team-mix" className={cn(CARD, "px-5 py-[18px]")}>
      <h2 id="team-mix" className="mb-3.5 text-[15px] font-semibold text-foreground">
        Team mix
      </h2>
      <div className="mb-4 flex justify-center">
        <div className="relative size-[148px]">
          <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden>
            {/* Stitch draws no track; only an empty team needs the ring. */}
            {arcs.length === 0 && (
              <circle cx="80" cy="80" r={R} fill="none" strokeWidth="24" className="stroke-surface-sunken" />
            )}
            {arcs.map((a) => (
              <circle
                key={a.status}
                cx="80"
                cy="80"
                r={R}
                fill="none"
                strokeWidth="24"
                strokeLinecap={shown.length > 1 ? "round" : "butt"}
                strokeDasharray={`${a.dash} ${C}`}
                strokeDashoffset={a.offset}
                className={STATUS_META[a.status].stroke}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[26px] font-bold leading-none tabular-nums text-foreground">{total}</span>
            <span className="mt-0.5 text-[12px] text-muted-foreground">{total === 1 ? "person" : "people"}</span>
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-2 text-[13px]">
        {bands.map((b) => (
          <li key={b.status} className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full", STATUS_META[b.status].dot)} aria-hidden />
              <span className="font-medium text-foreground-soft">{STATUS_META[b.status].label}</span>
            </span>
            <span className="tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{b.count}</span> ·{" "}
              {total === 0 ? 0 : Math.round((b.count / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
